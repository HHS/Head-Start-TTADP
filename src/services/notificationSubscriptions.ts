import { Op, type WhereOptions } from 'sequelize';
import { EMAIL_NOTIFICATION_SETTING_KEYS, IN_APP_NOTIFICATION_SETTING_KEYS } from '../constants';
import SCOPES from '../middleware/scopeConstants';
import { sequelize, User, UserSettingOverrides, UserSettings } from '../models';

const { SITE_ACCESS } = SCOPES;

const EMAIL_PREFIX = 'email';
const IN_APP_PREFIX = 'inApp';
const NEVER = 'never';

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

export interface NotificationSubscriptionFilters {
  notification: string;
  regions?: number[];
  name?: string;
  changedOnly?: boolean;
  offset?: number;
  // null returns every match, e.g. for export
  limit?: number | null;
}

export interface NotificationSubscriber {
  id: number;
  name: string;
  email: string;
  homeRegionId: number | null;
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

// In-app delivery is off only for false or "false" (see services/notifications)
const IN_APP_OFF_SQL = `('false'::jsonb, '"false"'::jsonb)`;

// SQL conditions on UserSettingOverrides."value" for a channel being on or off.
// These are constants, never user input.
const CHANNEL_SQL = {
  email: { on: `"value" <> '"${NEVER}"'::jsonb`, off: `"value" = '"${NEVER}"'::jsonb` },
  inApp: { on: `"value" NOT IN ${IN_APP_OFF_SQL}`, off: `"value" IN ${IN_APP_OFF_SQL}` },
};

const isOn = {
  email: (value: unknown) => value !== NEVER,
  inApp: (value: unknown) => value !== false && value !== 'false',
};

/**
 * Subquery of user ids that have an override for the given settings, optionally limited to
 * overrides matching a value condition.
 */
const overrideUserIds = (settingIds: number[], valueSql?: string) => {
  const ids = settingIds.map((id) => Number(id)).filter(Number.isInteger);
  return sequelize.literal(
    `(SELECT "userId" FROM "UserSettingOverrides" WHERE "userSettingId" IN (${ids.join(', ')})${
      valueSql ? ` AND ${valueSql}` : ''
    })`
  );
};

/**
 * Where clause for users whose effective value (override, else default) turns the channel on.
 */
const channelOn = (setting: { id: number; default: unknown }, channel: 'email' | 'inApp') => {
  if (isOn[channel](setting.default)) {
    // on by default: everyone except those who turned it off
    return { id: { [Op.notIn]: overrideUserIds([setting.id], CHANNEL_SQL[channel].off) } };
  }
  // off by default: only those who turned it on
  return { id: { [Op.in]: overrideUserIds([setting.id], CHANNEL_SQL[channel].on) } };
};

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * Returns a page of active users (those with SITE_ACCESS) who are signed up for a
 * notification on at least one channel, plus the total count. A user's value is their
 * override if they have one, otherwise the setting's default, so users who never changed
 * their preferences are included when the default is "on". Overrides that match the default
 * are deleted when saved, so having an override means the user changed the setting.
 */
export async function notificationSubscriptions({
  notification,
  regions,
  name,
  changedOnly = false,
  offset = 0,
  limit = DEFAULT_LIMIT,
}: NotificationSubscriptionFilters): Promise<NotificationSubscriptionsResponse> {
  const emailKey = `${EMAIL_PREFIX}${notification}`;
  const inAppKey = `${IN_APP_PREFIX}${notification}`;

  const settings = await UserSettings.findAll({
    attributes: ['id', 'key', 'default'],
    where: { key: [emailKey, inAppKey] },
  });

  const emailSetting = settings.find((s) => s.key === emailKey);
  const inAppSetting = settings.find((s) => s.key === inAppKey);
  const settingIds = settings.map((s) => s.id);

  const empty = {
    notification,
    hasEmail: !!emailSetting,
    hasInApp: !!inAppSetting,
    count: 0,
    users: [],
  };

  if (!settings.length) {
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
        ...(emailSetting ? [channelOn(emailSetting, 'email')] : []),
        ...(inAppSetting ? [channelOn(inAppSetting, 'inApp')] : []),
      ],
    },
  ];

  if (changedOnly) {
    conditions.push({ id: { [Op.in]: overrideUserIds(settingIds) } });
  }
  if (regions?.length) {
    conditions.push({ homeRegionId: regions });
  }
  if (name) {
    const pattern = `%${escapeLike(name)}%`;
    conditions.push({
      [Op.or]: [
        { name: { [Op.iLike]: pattern } },
        { email: { [Op.iLike]: pattern } },
        { hsesUsername: { [Op.iLike]: pattern } },
      ],
    });
  }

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

  const overrides = await UserSettingOverrides.findAll({
    attributes: ['userId', 'userSettingId', 'value'],
    where: { userId: rows.map((u) => u.id), userSettingId: settingIds },
  });

  const overrideFor = (userId: number, setting?: { id: number }) =>
    setting ? overrides.find((o) => o.userId === userId && o.userSettingId === setting.id) : null;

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
      emailFrequency,
      emailIsDefault: !emailOverride,
      inApp,
      inAppIsDefault: !inAppOverride,
    };
  });

  return { ...empty, count, users };
}
