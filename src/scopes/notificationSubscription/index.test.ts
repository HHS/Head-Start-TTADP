import { USER_SETTINGS } from '../../constants';
import SCOPES from '../../middleware/scopeConstants';
import db from '../../models';
import {
  notificationSettings,
  notificationSubscriptions,
} from '../../services/notificationSubscriptions';
import filtersToScopes from '../index';

const { Permission, Role, User, UserRole, UserSettingOverrides, UserSettings } = db;

const NAME = 'zzNotificationSubscriptionScopesTest';
const DEFAULTS_ID = 98771; // no overrides: email "never" (default), in-app on (default)
const EMAIL_ONLY_ID = 98772; // email immediately, in-app turned off
const OPTED_OUT_ID = 98773; // email "never" (default), in-app turned off
const INACTIVE_ID = 98774; // no SITE_ACCESS
const IDS = [DEFAULTS_ID, EMAIL_ONLY_ID, OPTED_OUT_ID, INACTIVE_ID];

// users subscribed to a notification, matching the given filters, the way the route queries them
const query = async (notification: string, filters: Record<string, string[]>) => {
  const settings = await notificationSettings(notification);
  const { notificationSubscription: scopes } = await filtersToScopes(filters, {
    notificationSubscription: settings,
  });
  return notificationSubscriptions({ notification, ...settings, scopes, limit: null });
};

const ids = (result: { users: { id: number }[] }) => result.users.map((u) => u.id);

// two existing roles, assigned in beforeAll
let roleA: number;
let roleB: number;

const cleanup = async () => {
  await UserRole.destroy({ where: { userId: IDS } });
  await UserSettingOverrides.destroy({ where: { userId: IDS } });
  await Permission.destroy({ where: { userId: IDS } });
  await User.destroy({ where: { id: IDS } });
};

describe('notificationSubscription scopes', () => {
  beforeAll(async () => {
    await cleanup();

    const regionFor = (id: number) => (id === EMAIL_ONLY_ID ? 2 : 1);

    await Promise.all(
      IDS.map((id) =>
        User.create({
          id,
          name: `${NAME} ${id}`,
          email: `notif.scope.${id}@test.gov`,
          hsesUsername: `notif.scope.${id}`,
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

    const roles = await Role.findAll({ attributes: ['id'], order: [['id', 'ASC']], limit: 2 });
    [roleA, roleB] = roles.map((r) => r.id);
    await UserRole.bulkCreate([
      { userId: DEFAULTS_ID, roleId: roleA },
      { userId: EMAIL_ONLY_ID, roleId: roleB },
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

  it('only returns users who changed the setting when changedOnly.in is true', async () => {
    const result = await query('WhenReportApproval', {
      'name.ctn': [NAME],
      'changedOnly.in': ['true'],
    });
    // OPTED_OUT_ID turned every channel off, but changed a setting
    expect(ids(result)).toEqual([EMAIL_ONLY_ID, OPTED_OUT_ID]);

    const unchanged = await query('WhenReportApproval', {
      'name.ctn': [NAME],
      'changedOnly.in': ['false'],
    });
    expect(ids(unchanged)).toEqual([DEFAULTS_ID, EMAIL_ONLY_ID, OPTED_OUT_ID]);
  });

  it('treats LIKE wildcards in name.ctn literally', async () => {
    const result = await query('WhenReportApproval', {
      'name.ctn': ['zzNotification%ScopesTest'],
    });
    expect(result.count).toBe(0);
  });

  it('matches name.ctn against email and HSES username, case-insensitively', async () => {
    const byEmail = await query('WhenReportApproval', {
      'name.ctn': [`NOTIF.SCOPE.${DEFAULTS_ID}@`],
    });
    expect(ids(byEmail)).toEqual([DEFAULTS_ID]);

    const byUsername = await query('WhenReportApproval', {
      'name.ctn': [`  notif.scope.${EMAIL_ONLY_ID} `],
    });
    expect(ids(byUsername)).toEqual([EMAIL_ONLY_ID]);
  });

  it('filters by home region with region.in', async () => {
    const one = await query('WhenReportApproval', { 'name.ctn': [NAME], 'region.in': ['2'] });
    expect(ids(one)).toEqual([EMAIL_ONLY_ID]);

    const both = await query('WhenReportApproval', {
      'name.ctn': [NAME],
      'region.in': ['1', '2'],
    });
    expect(ids(both)).toEqual([DEFAULTS_ID, EMAIL_ONLY_ID, OPTED_OUT_ID]);
  });

  it('filters by role with role.in, matching any of the given roles', async () => {
    const byRole = (roleIds: number[]) =>
      query('WhenReportApproval', { 'name.ctn': [NAME], 'role.in': roleIds.map(String) });

    expect(ids(await byRole([roleA]))).toEqual([DEFAULTS_ID]);
    expect(ids(await byRole([roleB]))).toEqual([EMAIL_ONLY_ID]);
    expect(ids(await byRole([roleA, roleB]))).toEqual([DEFAULTS_ID, EMAIL_ONLY_ID]);

    // invalid ids match no one instead of being ignored
    const invalid = await query('WhenReportApproval', { 'name.ctn': [NAME], 'role.in': ['x'] });
    expect(invalid.count).toBe(0);
  });

  it('filters by effective email frequency with email.in, counting defaults', async () => {
    const byEmail = (frequencies: string[]) =>
      query('WhenReportApproval', { 'name.ctn': [NAME], 'email.in': frequencies });

    const changed = await byEmail([USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY]);
    expect(ids(changed)).toEqual([EMAIL_ONLY_ID]);

    // DEFAULTS_ID and OPTED_OUT_ID are both "never" by default
    const byDefault = await byEmail([USER_SETTINGS.EMAIL.VALUES.NEVER]);
    expect(ids(byDefault)).toEqual([DEFAULTS_ID, OPTED_OUT_ID]);

    const either = await byEmail([
      USER_SETTINGS.EMAIL.VALUES.NEVER,
      USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY,
    ]);
    expect(ids(either)).toEqual([DEFAULTS_ID, EMAIL_ONLY_ID, OPTED_OUT_ID]);

    // unknown frequencies match no one
    const unknown = await byEmail(["never' OR 1=1"]);
    expect(unknown.count).toBe(0);
  });

  it('finds users at an "off" default for an email-only notification', async () => {
    const byEmail = (frequencies: string[]) =>
      query('WhenUnplannedOutage', { 'name.ctn': [NAME], 'email.in': frequencies });

    // the outage alert defaults to "never" and nobody in the test set changed it
    const off = await byEmail([USER_SETTINGS.EMAIL.VALUES.NEVER]);
    expect(ids(off)).toEqual([DEFAULTS_ID, EMAIL_ONLY_ID, OPTED_OUT_ID]);

    const on = await byEmail([USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY]);
    expect(on.count).toBe(0);
  });

  it('filters by effective in-app value with inApp.in, counting defaults', async () => {
    const on = await query('WhenReportApproval', { 'name.ctn': [NAME], 'inApp.in': ['true'] });
    expect(ids(on)).toEqual([DEFAULTS_ID]);

    const off = await query('WhenReportApproval', { 'name.ctn': [NAME], 'inApp.in': ['false'] });
    expect(ids(off)).toEqual([EMAIL_ONLY_ID, OPTED_OUT_ID]);
  });

  it('matches no one when filtering on a channel the notification lacks', async () => {
    const result = await query('WhenUnplannedOutage', { 'inApp.in': ['true'] });
    expect(result).toMatchObject({ hasInApp: false, count: 0, users: [] });
  });
});
