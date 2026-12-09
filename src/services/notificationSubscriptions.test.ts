import { USER_SETTINGS } from '../constants';
import SCOPES from '../middleware/scopeConstants';
import db from '../models';
import { NOTIFICATION_IDS, notificationSubscriptions } from './notificationSubscriptions';

const { Permission, User, UserSettingOverrides, UserSettings } = db;

const NAME = 'zzNotificationSubscriptionsTest';
const DEFAULTS_ID = 98761; // no overrides: email "never" (default), in-app on (default)
const EMAIL_ONLY_ID = 98762; // email immediately, in-app turned off
const OPTED_OUT_ID = 98763; // email "never" (default), in-app turned off
const INACTIVE_ID = 98764; // no SITE_ACCESS
const IDS = [DEFAULTS_ID, EMAIL_ONLY_ID, OPTED_OUT_ID, INACTIVE_ID];

const cleanup = async () => {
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

  it('returns active users signed up on either channel, counting defaults', async () => {
    const result = await notificationSubscriptions({
      notification: 'WhenReportApproval',
      name: NAME,
    });

    expect(result.hasEmail).toBe(true);
    expect(result.hasInApp).toBe(true);
    expect(result.count).toBe(2);
    expect(result.users.map((u) => u.id)).toEqual([DEFAULTS_ID, EMAIL_ONLY_ID]);

    const [defaults, emailOnly] = result.users;
    expect(defaults).toMatchObject({
      emailFrequency: USER_SETTINGS.EMAIL.VALUES.NEVER,
      emailIsDefault: true,
      inApp: true,
      inAppIsDefault: true,
      homeRegionId: 1,
    });
    expect(emailOnly).toMatchObject({
      emailFrequency: USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY,
      emailIsDefault: false,
      inApp: false,
      inAppIsDefault: false,
      homeRegionId: 2,
    });
  });

  it('treats string in-app values the way delivery does', async () => {
    const inAppSetting = await UserSettings.findOne({ where: { key: 'inAppWhenReportApproval' } });
    const setInApp = (userId: number, value: unknown) =>
      UserSettingOverrides.update({ value }, { where: { userId, userSettingId: inAppSetting.id } });

    await Promise.all([setInApp(EMAIL_ONLY_ID, 'false'), setInApp(OPTED_OUT_ID, 'true')]);
    try {
      const result = await notificationSubscriptions({
        notification: 'WhenReportApproval',
        name: NAME,
      });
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
    const first = await notificationSubscriptions({
      notification: 'WhenReportApproval',
      name: NAME,
      limit: 1,
    });
    expect(first.count).toBe(2);
    expect(first.users.map((u) => u.id)).toEqual([DEFAULTS_ID]);

    const second = await notificationSubscriptions({
      notification: 'WhenReportApproval',
      name: NAME,
      limit: 1,
      offset: 1,
    });
    expect(second.count).toBe(2);
    expect(second.users.map((u) => u.id)).toEqual([EMAIL_ONLY_ID]);

    const all = await notificationSubscriptions({
      notification: 'WhenReportApproval',
      name: NAME,
      limit: null,
    });
    expect(all.users.map((u) => u.id)).toEqual([DEFAULTS_ID, EMAIL_ONLY_ID]);
  });

  it('only returns users who changed the setting when changedOnly is set', async () => {
    const result = await notificationSubscriptions({
      notification: 'WhenReportApproval',
      name: NAME,
      changedOnly: true,
    });
    // OPTED_OUT_ID changed in-app but isn't signed up on either channel
    expect(result.count).toBe(1);
    expect(result.users.map((u) => u.id)).toEqual([EMAIL_ONLY_ID]);
  });

  it('treats LIKE wildcards in the name filter literally', async () => {
    const result = await notificationSubscriptions({
      notification: 'WhenReportApproval',
      name: 'zzNotification%Test',
    });
    expect(result.count).toBe(0);
  });

  it('filters by home regions', async () => {
    const result = await notificationSubscriptions({
      notification: 'WhenReportApproval',
      name: NAME,
      regions: [2],
    });
    expect(result.users.map((u) => u.id)).toEqual([EMAIL_ONLY_ID]);

    const both = await notificationSubscriptions({
      notification: 'WhenReportApproval',
      name: NAME,
      regions: [1, 2],
    });
    expect(both.users.map((u) => u.id)).toEqual([DEFAULTS_ID, EMAIL_ONLY_ID]);
  });

  it('matches name filter against email and HSES username, case-insensitively', async () => {
    const byEmail = await notificationSubscriptions({
      notification: 'WhenReportApproval',
      name: `NOTIF.SUB.${DEFAULTS_ID}@`,
    });
    expect(byEmail.users.map((u) => u.id)).toEqual([DEFAULTS_ID]);

    const byUsername = await notificationSubscriptions({
      notification: 'WhenReportApproval',
      name: `notif.sub.${EMAIL_ONLY_ID}`,
    });
    expect(byUsername.users.map((u) => u.id)).toEqual([EMAIL_ONLY_ID]);
  });

  it('filters by effective email frequency, counting defaults', async () => {
    const query = (emailFrequencies: string[]) =>
      notificationSubscriptions({
        notification: 'WhenReportApproval',
        name: NAME,
        emailFrequencies,
      });

    const changed = await query([USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY]);
    expect(changed.users.map((u) => u.id)).toEqual([EMAIL_ONLY_ID]);

    // DEFAULTS_ID is "never" by default; OPTED_OUT_ID is too, but isn't signed up for anything
    const byDefault = await query([USER_SETTINGS.EMAIL.VALUES.NEVER]);
    expect(byDefault.users.map((u) => u.id)).toEqual([DEFAULTS_ID]);

    const either = await query([
      USER_SETTINGS.EMAIL.VALUES.NEVER,
      USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY,
    ]);
    expect(either.users.map((u) => u.id)).toEqual([DEFAULTS_ID, EMAIL_ONLY_ID]);
  });

  it('filters by effective in-app value, counting defaults', async () => {
    const on = await notificationSubscriptions({
      notification: 'WhenReportApproval',
      name: NAME,
      inApp: true,
    });
    expect(on.users.map((u) => u.id)).toEqual([DEFAULTS_ID]);

    const off = await notificationSubscriptions({
      notification: 'WhenReportApproval',
      name: NAME,
      inApp: false,
    });
    expect(off.users.map((u) => u.id)).toEqual([EMAIL_ONLY_ID]);
  });

  it('matches no one when filtering on a channel the notification lacks', async () => {
    const result = await notificationSubscriptions({
      notification: 'WhenUnplannedOutage',
      inApp: true,
    });
    expect(result).toMatchObject({ hasInApp: false, count: 0, users: [] });
  });

  it('reports a missing channel as null', async () => {
    const result = await notificationSubscriptions({
      notification: 'WhenUnplannedOutage',
      name: NAME,
    });
    expect(result.hasEmail).toBe(true);
    expect(result.hasInApp).toBe(false);
    // email defaults to "never", so nobody in the test set is signed up
    expect(result.users).toEqual([]);
  });

  it('returns no users for an unknown notification', async () => {
    const result = await notificationSubscriptions({ notification: 'WhenNothing', name: NAME });
    expect(result).toEqual({
      notification: 'WhenNothing',
      hasEmail: false,
      hasInApp: false,
      count: 0,
      users: [],
    });
  });
});
