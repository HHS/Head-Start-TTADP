import { Op, type WhereOptions } from 'sequelize';
import { EMAIL_NOTIFICATION_SETTING_KEYS, IN_APP_NOTIFICATION_SETTING_KEYS } from '../constants';
import escapeLike from '../lib/escapeLike';
import SCOPES from '../middleware/scopeConstants';
import db, { sequelize } from '../models';

const { User, UserSettingOverrides, UserSettings } = db;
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
  // effective email frequencies to match (any of)
  emailFrequencies?: string[];
  // effective in-app value to match
  inApp?: boolean;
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
 * Where clause for users whose effective value (override, else default) matches, given whether
 * the default matches and SQL conditions for an override that matches and one that doesn't.
 */
const effectiveValueMatches = (
  settingId: number,
  defaultMatches: boolean,
  matchSql: string,
  nonMatchSql: string
) =>
  defaultMatches
    ? // the default matches: everyone except those whose override doesn't
      { id: { [Op.notIn]: overrideUserIds([settingId], nonMatchSql) } }
    : // the default doesn't match: only those whose override does
      { id: { [Op.in]: overrideUserIds([settingId], matchSql) } };

/**
 * Where clause for users whose effective value turns the channel on (on = true) or off.
 */
const channelIs = (
  setting: { id: number; default: unknown },
  channel: 'email' | 'inApp',
  on = true
) => {
  const { on: onSql, off: offSql } = CHANNEL_SQL[channel];
  const defaultOn = isOn[channel](setting.default);
  return on
    ? effectiveValueMatches(setting.id, defaultOn, onSql, offSql)
    : effectiveValueMatches(setting.id, !defaultOn, offSql, onSql);
};

/**
 * Where clause for users whose effective email frequency is one of the given values.
 */
const emailFrequencyIn = (setting: { id: number; default: unknown }, frequencies: string[]) => {
  const list = frequencies.map((f) => `${sequelize.escape(JSON.stringify(f))}::jsonb`).join(', ');
  return effectiveValueMatches(
    setting.id,
    frequencies.includes(setting.default as string),
    `"value" IN (${list})`,
    `"value" NOT IN (${list})`
  );
};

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
  emailFrequencies,
  inApp,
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

  // filtering on a channel the notification doesn't have matches no one
  const missingFilteredChannel =
    (emailFrequencies?.length && !emailSetting) || (inApp !== undefined && !inAppSetting);

  if (!settings.length || missingFilteredChannel) {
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
      ],
    },
  ];

  if (changedOnly) {
    conditions.push({ id: { [Op.in]: overrideUserIds(settingIds) } });
  }
  if (regions?.length) {
    conditions.push({ homeRegionId: regions });
  }
  if (emailFrequencies?.length) {
    conditions.push(emailFrequencyIn(emailSetting, emailFrequencies));
  }
  if (inApp !== undefined) {
    conditions.push(channelIs(inAppSetting, 'inApp', inApp));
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
      emailFrequency,
      emailIsDefault: !emailOverride,
      inApp,
      inAppIsDefault: !inAppOverride,
    };
  });

  return { ...empty, count, users };
}
