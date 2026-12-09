import { createFiltersToScopes } from '../utils';
import { withChangedOnly } from './changedOnly';
import { withEmailFrequency } from './email';
import { withInApp } from './inApp';
import { withName } from './name';
import { withHomeRegion } from './region';
import { withRoles } from './role';
import type { NotificationSubscriptionScopeOptions } from './utils';

export const topicToQuery = {
  region: {
    in: (query: string[]) => withHomeRegion(query),
  },
  role: {
    in: (query: string[]) => withRoles(query),
  },
  name: {
    ctn: (query: string[]) => withName(query),
  },
  changedOnly: {
    in: (query: string[], options: NotificationSubscriptionScopeOptions) =>
      withChangedOnly(query, options),
  },
  email: {
    in: (query: string[], options: NotificationSubscriptionScopeOptions) =>
      withEmailFrequency(query, options),
  },
  inApp: {
    in: (query: string[], options: NotificationSubscriptionScopeOptions) =>
      withInApp(query, options),
  },
};

/**
 * Scopes on User for the admin notification subscriptions list. Options carry the
 * notification's email and in-app settings, since effective values depend on their defaults.
 */
export function notificationSubscriptionFiltersToScopes(
  filters,
  options: NotificationSubscriptionScopeOptions,
  userId,
  validTopics
) {
  return createFiltersToScopes(filters, topicToQuery, options, userId, validTopics);
}
