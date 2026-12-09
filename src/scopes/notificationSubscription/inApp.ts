import { Op } from 'sequelize';
import { channelIs, matchesNoOne, type NotificationSubscriptionScopeOptions } from './utils';

/** users whose effective in-app value is on ("true") or off ("false") */
export function withInApp(query: string[], options: NotificationSubscriptionScopeOptions) {
  const values = Array.from(new Set(query.filter((v) => v === 'true' || v === 'false')));
  // filtering on a channel the notification doesn't have, or on no valid value, matches no one
  if (!options?.inAppSetting || !values.length) {
    return matchesNoOne();
  }
  return { [Op.or]: values.map((v) => channelIs(options.inAppSetting, 'inApp', v === 'true')) };
}
