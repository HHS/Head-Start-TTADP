import { IMMEDIATE_ONLY_EMAIL_SETTING_KEYS, USER_SETTINGS } from '@ttahub/common';
import type { EmailFrequencyValue } from '@ttahub/common/src/notifications';

export const frequencyValues: { key: EmailFrequencyValue; label: string }[] = [
  { key: USER_SETTINGS.EMAIL.VALUES.NEVER, label: 'Do not notify me' },
  { key: USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY, label: 'Immediately' },
  { key: USER_SETTINGS.EMAIL.VALUES.DAILY_DIGEST, label: 'Daily digest' },
  { key: USER_SETTINGS.EMAIL.VALUES.WEEKLY_DIGEST, label: 'Weekly digest' },
  { key: USER_SETTINGS.EMAIL.VALUES.MONTHLY_DIGEST, label: 'Monthly digest' },
];

const immediateOnlyKeys: readonly string[] = IMMEDIATE_ONLY_EMAIL_SETTING_KEYS;

/**
 * The email frequencies a notification offers. Time-based reminders have no digest.
 * @param id The notification id without its channel prefix, e.g. WhenReportApproval
 */
export const frequencyValuesFor = (id: string) =>
  immediateOnlyKeys.includes(`email${id}`)
    ? frequencyValues.filter(
        ({ key }) =>
          key === USER_SETTINGS.EMAIL.VALUES.NEVER || key === USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY
      )
    : frequencyValues;

// Monitoring report notifications only go to TTACs and managers (TTAHUB-6003)
export const MONITORING_NOTIFICATION_ROLES = ['TTAC', 'ECM', 'GSM'];
