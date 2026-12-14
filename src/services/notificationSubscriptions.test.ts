import { USER_SETTINGS } from '../constants';
import SCOPES from '../middleware/scopeConstants';
import db from '../models';
import {
  NOTIFICATION_IDS,
  notificationSettings,
  notificationSubscriptions,
} from './notificationSubscriptions';

const { Permission, Role, User, UserRole, UserSettingOverrides, UserSettings } = db;

const NAME = 'zzNotificationSubscriptionsTest';
const DEFAULTS_ID = 98761; // no overrides: email "never" (default), in-app on (default)
const EMAIL_ONLY_ID = 98762; // email immediately, in-app turned off
const OPTED_OUT_ID = 98763; // email "never" (default), in-app turned off
const INACTIVE_ID = 98764; // no SITE_ACCESS
const IDS = [DEFAULTS_ID, EMAIL_ONLY_ID, OPTED_OUT_ID, INACTIVE_ID];

// limit results to this test's users
const TEST_USERS = [{ id: IDS }];

const subscriptions = async (
  notification: string,
  options: { offset?: number; limit?: number | null } = {}
) =>
  notificationSubscriptions({
    notification,
    ...(await notificationSettings(notification)),
    scopes: TEST_USERS,
    ...options,
  });

// names of two existing roles, given to DEFAULTS_ID in beforeAll
let roleNames: string[];

const cleanup = async () => {
  await UserRole.destroy({ where: { userId: IDS } });
  await UserSettingOverrides.destroy({ where: { userId: IDS } });
  await Permission.destroy({ where: { userId: IDS } });
  await User.destroy({ where: { id: IDS } });
};

describe('notificationSubscriptions', () => {
  beforeAll(async () => {
    await cleanup();

    const regionFor = (id: number) => (id === EMAIL_ONLY_ID ? 2 : 1);

    await Promise.all(
      IDS.map((id) =>
        User.create({
          id,
          name: `${NAME} ${id}`,
          email: `notif.sub.${id}@test.gov`,
          hsesUsername: `notif.sub.${id}`,
          hsesUserId: String(id),
          homeRegionId: regionFor(id),
          lastLogin: new Date(),
        })
      )
    );

    await Permission.bulkCreate(
      IDS.filter((id) => id !== INACTIVE_ID).map((userId) => ({
        userId,
        regionId: regionFor(userId),
        scopeId: SCOPES.SITE_ACCESS,
      }))
    );
    // the inactive user can read reports but has no site access
    await Permission.create({ userId: INACTIVE_ID, regionId: 1, scopeId: SCOPES.READ_REPORTS });

    const [emailSetting, inAppSetting] = await Promise.all([
      UserSettings.findOne({ where: { key: 'emailWhenReportApproval' } }),
      UserSettings.findOne({ where: { key: 'inAppWhenReportApproval' } }),
    ]);

    const roles = await Role.findAll({
      attributes: ['id', 'name'],
      order: [['id', 'ASC']],
      limit: 2,
    });
    roleNames = roles.map((r) => r.name).sort();
    await UserRole.bulkCreate(roles.map((r) => ({ userId: DEFAULTS_ID, roleId: r.id })));

    await UserSettingOverrides.bulkCreate([
      {
        userId: EMAIL_ONLY_ID,
        userSettingId: emailSetting.id,
        value: USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY,
      },
      { userId: EMAIL_ONLY_ID, userSettingId: inAppSetting.id, value: false },
      { userId: OPTED_OUT_ID, userSettingId: inAppSetting.id, value: false },
    ]);
  });

  afterAll(async () => {
    await cleanup();
    await db.sequelize.close();
  });

  it('derives notification ids from both channels', () => {
    expect(NOTIFICATION_IDS).toContain('WhenReportApproval');
    // email only
    expect(NOTIFICATION_IDS).toContain('WhenUnplannedOutage');
    expect(new Set(NOTIFICATION_IDS).size).toBe(NOTIFICATION_IDS.length);
  });

  it('loads the notification settings for each channel', async () => {
    const both = await notificationSettings('WhenReportApproval');
    expect(both.emailSetting).toMatchObject({ key: 'emailWhenReportApproval' });
    expect(both.inAppSetting).toMatchObject({ key: 'inAppWhenReportApproval' });

    const emailOnly = await notificationSettings('WhenUnplannedOutage');
    expect(emailOnly.emailSetting).toBeDefined();
    expect(emailOnly.inAppSetting).toBeUndefined();
  });

  it('returns every active user, whether their settings are on or off', async () => {
    const result = await subscriptions('WhenReportApproval');

    expect(result.hasEmail).toBe(true);
    expect(result.hasInApp).toBe(true);
    expect(result.count).toBe(3);
    expect(result.users.map((u) => u.id)).toEqual([DEFAULTS_ID, EMAIL_ONLY_ID, OPTED_OUT_ID]);

    const [defaults, emailOnly, optedOut] = result.users;
    expect(defaults).toMatchObject({
      emailFrequency: USER_SETTINGS.EMAIL.VALUES.NEVER,
      emailIsDefault: true,
      inApp: true,
      inAppIsDefault: true,
      homeRegionId: 1,
      roles: roleNames,
    });
    expect(emailOnly).toMatchObject({
      emailFrequency: USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY,
      emailIsDefault: false,
      inApp: false,
      inAppIsDefault: false,
      homeRegionId: 2,
      roles: [],
    });
    // turned off every channel, but still listed
    expect(optedOut).toMatchObject({
      emailFrequency: USER_SETTINGS.EMAIL.VALUES.NEVER,
      emailIsDefault: true,
      inApp: false,
      inAppIsDefault: false,
    });
  });

  it('treats string in-app values the way delivery does', async () => {
    const inAppSetting = await UserSettings.findOne({ where: { key: 'inAppWhenReportApproval' } });
    const setInApp = (userId: number, value: unknown) =>
      UserSettingOverrides.update({ value }, { where: { userId, userSettingId: inAppSetting.id } });

    await Promise.all([setInApp(EMAIL_ONLY_ID, 'false'), setInApp(OPTED_OUT_ID, 'true')]);
    try {
      const result = await subscriptions('WhenReportApproval');
      expect(result.count).toBe(3);
      expect(result.users.map((u) => [u.id, u.inApp])).toEqual([
        [DEFAULTS_ID, true],
        [EMAIL_ONLY_ID, false],
        [OPTED_OUT_ID, true],
      ]);
    } finally {
      await Promise.all([setInApp(EMAIL_ONLY_ID, false), setInApp(OPTED_OUT_ID, false)]);
    }
  });

  it('pages results while counting every match', async () => {
    const first = await subscriptions('WhenReportApproval', { limit: 1 });
    expect(first.count).toBe(3);
    expect(first.users.map((u) => u.id)).toEqual([DEFAULTS_ID]);

    const second = await subscriptions('WhenReportApproval', { limit: 1, offset: 1 });
    expect(second.count).toBe(3);
    expect(second.users.map((u) => u.id)).toEqual([EMAIL_ONLY_ID]);

    const all = await subscriptions('WhenReportApproval', { limit: null });
    expect(all.users.map((u) => u.id)).toEqual([DEFAULTS_ID, EMAIL_ONLY_ID, OPTED_OUT_ID]);
  });

  it('lists users at an "off" default and reports a missing channel as null', async () => {
    const result = await subscriptions('WhenUnplannedOutage');
    expect(result.hasEmail).toBe(true);
    expect(result.hasInApp).toBe(false);
    // email defaults to "never" and nobody changed it, but every active user is listed
    expect(result.count).toBe(3);
    expect(result.users.map((u) => u.id)).toEqual([DEFAULTS_ID, EMAIL_ONLY_ID, OPTED_OUT_ID]);
    for (const user of result.users) {
      expect(user).toMatchObject({
        emailFrequency: USER_SETTINGS.EMAIL.VALUES.NEVER,
        emailIsDefault: true,
        inApp: null,
      });
    }
  });

  it('returns no users for an unknown notification', async () => {
    const result = await subscriptions('WhenNothing');
    expect(result).toEqual({
      notification: 'WhenNothing',
      hasEmail: false,
      hasInApp: false,
      count: 0,
      users: [],
    });
  });
});
