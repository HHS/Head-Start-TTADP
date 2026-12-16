import { Op } from 'sequelize';
import { USER_SETTINGS } from '../../constants';
import { sequelize } from '../../models';

const NEVER = USER_SETTINGS.EMAIL.VALUES.NEVER;

export const EMAIL_FREQUENCIES: string[] = Object.values(USER_SETTINGS.EMAIL.VALUES);

export interface NotificationSetting {
  id: number;
  default: unknown;
}

/** the notification's settings, passed to these scopes as options */
export interface NotificationSubscriptionScopeOptions {
  emailSetting?: NotificationSetting;
  inAppSetting?: NotificationSetting;
}

// In-app delivery is off only for false or "false" (see services/notifications)
const IN_APP_OFF_SQL = `('false'::jsonb, '"false"'::jsonb)`;

// SQL conditions on UserSettingOverrides."value" for a channel being on or off.
// These are constants, never user input.
const CHANNEL_SQL = {
  email: { on: `"value" <> '"${NEVER}"'::jsonb`, off: `"value" = '"${NEVER}"'::jsonb` },
  inApp: { on: `"value" NOT IN ${IN_APP_OFF_SQL}`, off: `"value" IN ${IN_APP_OFF_SQL}` },
};

export const isOn = {
  email: (value: unknown) => value !== NEVER,
  inApp: (value: unknown) => value !== false && value !== 'false',
};

/** where clause that matches no one */
export const matchesNoOne = () => sequelize.literal('FALSE');

/**
 * Subquery of user ids that have an override for the given settings, optionally limited to
 * overrides matching a value condition.
 */
export const overrideUserIds = (settingIds: number[], valueSql?: string) => {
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
export const channelIs = (setting: NotificationSetting, channel: 'email' | 'inApp', on = true) => {
  const { on: onSql, off: offSql } = CHANNEL_SQL[channel];
  const defaultOn = isOn[channel](setting.default);
  return on
    ? effectiveValueMatches(setting.id, defaultOn, onSql, offSql)
    : effectiveValueMatches(setting.id, !defaultOn, offSql, onSql);
};

/**
 * Where clause for users whose effective email frequency is one of the given values.
 */
export const emailFrequencyIn = (setting: NotificationSetting, frequencies: string[]) => {
  const list = frequencies.map((f) => `${sequelize.escape(JSON.stringify(f))}::jsonb`).join(', ');
  return effectiveValueMatches(
    setting.id,
    frequencies.includes(setting.default as string),
    `"value" IN (${list})`,
    `"value" NOT IN (${list})`
  );
};
