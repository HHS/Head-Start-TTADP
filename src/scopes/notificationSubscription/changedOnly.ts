import { Op } from 'sequelize';
import { matchesNoOne, type NotificationSubscriptionScopeOptions, overrideUserIds } from './utils';

/** with "true", only users who changed either of the notification's settings from its default */
export function withChangedOnly(query: string[], options: NotificationSubscriptionScopeOptions) {
  if (!query.includes('true')) {
    return {};
  }
  const settingIds = [options?.emailSetting, options?.inAppSetting]
    .filter(Boolean)
    .map((s) => s.id);
  if (!settingIds.length) {
    return matchesNoOne();
  }
  return { id: { [Op.in]: overrideUserIds(settingIds) } };
}
