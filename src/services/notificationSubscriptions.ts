import { Op, type WhereOptions } from 'sequelize';
import { EMAIL_NOTIFICATION_SETTING_KEYS, IN_APP_NOTIFICATION_SETTING_KEYS } from '../constants';
import SCOPES from '../middleware/scopeConstants';
import db, { sequelize } from '../models';
import {
  channelIs,
  isOn,
  type NotificationSubscriptionScopeOptions,
  overrideUserIds,
} from '../scopes/notificationSubscription/utils';

const { Role, User, UserRole, UserSettingOverrides, UserSettings } = db;
const { SITE_ACCESS } = SCOPES;

const EMAIL_PREFIX = 'email';
const IN_APP_PREFIX = 'inApp';

/**
 * Notification ids are the setting key without its channel prefix, e.g.
 * 'emailWhenReportApproval' and 'inAppWhenReportApproval' are both 'WhenReportApproval'.
 */
export const NOTIFICATION_IDS: string[] = Array.from(
  new Set([
    ...EMAIL_NOTIFICATION_SETTING_KEYS.map((key: string) => key.slice(EMAIL_PREFIX.length)),
    ...IN_APP_NOTIFICATION_SETTING_KEYS.map((key: string) => key.slice(IN_APP_PREFIX.length)),
  ])
);

export const DEFAULT_LIMIT = 10;
export const MAX_LIMIT = 100;

export interface NotificationSubscriptionOptions extends NotificationSubscriptionScopeOptions {
  notification: string;
  // scopes from filtersToScopes(...).notificationSubscription
  scopes?: WhereOptions[];
  offset?: number;
  // null returns every match, e.g. for export
  limit?: number | null;
}

export interface NotificationSubscriber {
  id: number;
  name: string;
  email: string;
  homeRegionId: number | null;
  // role abbreviations, e.g. ['ECS', 'GS']
  roles: string[];
  // email frequency, or null when the notification has no email channel
  emailFrequency: string | null;
  emailIsDefault: boolean;
  // in-app on/off, or null when the notification has no in-app channel
  inApp: boolean | null;
  inAppIsDefault: boolean;
}

export interface NotificationSubscriptionsResponse {
  notification: string;
  hasEmail: boolean;
  hasInApp: boolean;
  count: number;
  users: NotificationSubscriber[];
}

/**
 * The notification's email and in-app settings; either is undefined when the notification has
 * no such channel.
 */
export async function notificationSettings(
  notification: string
): Promise<NotificationSubscriptionScopeOptions> {
  const emailKey = `${EMAIL_PREFIX}${notification}`;
  const inAppKey = `${IN_APP_PREFIX}${notification}`;

  const settings = await UserSettings.findAll({
    attributes: ['id', 'key', 'default'],
    where: { key: [emailKey, inAppKey] },
  });

  return {
    emailSetting: settings.find((s) => s.key === emailKey),
    inAppSetting: settings.find((s) => s.key === inAppKey),
  };
}

/**
 * Returns a page of active users (those with SITE_ACCESS) who are signed up for a
 * notification on at least one channel or who changed either of its settings, plus the total
 * count. A user's value is their override if they have one, otherwise the setting's default,
 * so users who never changed their preferences are included when the default is "on".
 * Overrides that match the default are deleted when saved, so having an override means the
 * user changed the setting; users who turned every channel off are included that way.
 */
export async function notificationSubscriptions({
  notification,
  emailSetting,
  inAppSetting,
  scopes = [],
  offset = 0,
  limit = DEFAULT_LIMIT,
}: NotificationSubscriptionOptions): Promise<NotificationSubscriptionsResponse> {
  const settingIds = [emailSetting, inAppSetting].filter(Boolean).map((s) => s.id);

  const empty = {
    notification,
    hasEmail: !!emailSetting,
    hasInApp: !!inAppSetting,
    count: 0,
    users: [],
  };

  if (!settingIds.length) {
    return empty;
  }

  const conditions: WhereOptions[] = [
    {
      id: {
        [Op.in]: sequelize.literal(
          `(SELECT "userId" FROM "Permissions" WHERE "scopeId" = ${Number(SITE_ACCESS)})`
        ),
      },
    },
    {
      [Op.or]: [
        ...(emailSetting ? [channelIs(emailSetting, 'email')] : []),
        ...(inAppSetting ? [channelIs(inAppSetting, 'inApp')] : []),
        // users who changed a setting, including those who turned every channel off
        { id: { [Op.in]: overrideUserIds(settingIds) } },
      ],
    },
    ...scopes,
  ];

  const { count, rows } = await User.findAndCountAll({
    attributes: ['id', 'name', 'email', 'homeRegionId'],
    where: { [Op.and]: conditions },
    order: [
      ['name', 'ASC'],
      ['id', 'ASC'],
    ],
    offset,
    limit: limit ?? undefined,
  });

  if (!rows.length) {
    return { ...empty, count };
  }

  const userIds = rows.map((u) => u.id);

  const [overrides, userRoles] = await Promise.all([
    UserSettingOverrides.findAll({
      attributes: ['userId', 'userSettingId', 'value'],
      where: { userId: userIds, userSettingId: settingIds },
    }),
    UserRole.findAll({
      attributes: ['userId'],
      where: { userId: userIds },
      include: [{ model: Role, as: 'role', attributes: ['name'] }],
    }),
  ]);

  const rolesByUser = new Map<number, string[]>();
  for (const userRole of userRoles) {
    const names = rolesByUser.get(userRole.userId) ?? [];
    names.push(userRole.role.name);
    rolesByUser.set(userRole.userId, names);
  }

  // index once so full exports (no limit) stay linear in the number of users
  const overrideKey = (userId: number, settingId: number) => `${userId}:${settingId}`;
  const overridesByKey = new Map<string, (typeof overrides)[number]>(
    overrides.map((o) => [overrideKey(o.userId, o.userSettingId), o])
  );

  const overrideFor = (userId: number, setting?: { id: number }) =>
    setting ? overridesByKey.get(overrideKey(userId, setting.id)) : null;

  const users = rows.map((user) => {
    const emailOverride = overrideFor(user.id, emailSetting);
    const inAppOverride = overrideFor(user.id, inAppSetting);

    let emailFrequency: string | null = null;
    if (emailSetting) {
      emailFrequency = emailOverride ? emailOverride.value : emailSetting.default;
    }

    let inApp: boolean | null = null;
    if (inAppSetting) {
      inApp = isOn.inApp(inAppOverride ? inAppOverride.value : inAppSetting.default);
    }

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      homeRegionId: user.homeRegionId,
      roles: (rolesByUser.get(user.id) ?? []).sort(),
      emailFrequency,
      emailIsDefault: !emailOverride,
      inApp,
      inAppIsDefault: !inAppOverride,
    };
  });

  return { ...empty, count, users };
}
