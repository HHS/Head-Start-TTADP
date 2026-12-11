import {
  EMAIL_FREQUENCIES,
  emailFrequencyIn,
  matchesNoOne,
  type NotificationSubscriptionScopeOptions,
} from './utils';

/** users whose effective email frequency is any of the given ones */
export function withEmailFrequency(query: string[], options: NotificationSubscriptionScopeOptions) {
  const frequencies = query.filter((f) => EMAIL_FREQUENCIES.includes(f));
  // filtering on a channel the notification doesn't have, or on no valid value, matches no one
  if (!options?.emailSetting || !frequencies.length) {
    return matchesNoOne();
  }
  return emailFrequencyIn(options.emailSetting, frequencies);
}
