import {
  IMMEDIATE_ONLY_EMAIL_SETTING_KEYS,
  IN_APP_NOTIFICATION_SETTING_KEYS,
  USER_SETTINGS,
} from '@ttahub/common';
import { EMAIL_NOTIFICATION_SETTING_KEYS } from '../../constants';
import handleErrors from '../../lib/apiErrorHandler';
import { currentUserId } from '../../services/currentUser';
import {
  saveSettings,
  subscribeAll,
  unsubscribeAll,
  userEmailSettingsById,
  userSettingsById,
} from '../../services/userSettings';

const namespace = 'SERVICE:USER_SETTINGS';

const CANONICAL_KEYS = new Set([
  ...EMAIL_NOTIFICATION_SETTING_KEYS,
  ...IN_APP_NOTIFICATION_SETTING_KEYS,
]);

const { NEVER, IMMEDIATELY } = USER_SETTINGS.EMAIL.VALUES;

/** Time-based reminder emails have no digest, so only "never" and "immediately" are valid. */
const isUnsupportedDigest = ({ key, value }) =>
  IMMEDIATE_ONLY_EMAIL_SETTING_KEYS.includes(key) && ![NEVER, IMMEDIATELY].includes(value);

const getUserSettings = async (req, res) => {
  const userId = await currentUserId(req, res);
  try {
    const settings = await userSettingsById(userId);
    res.json(settings.filter(({ key }) => CANONICAL_KEYS.has(key)));
  } catch (error) {
    await handleErrors(req, res, error, { namespace });
  }
};

const getUserEmailSettings = async (req, res) => {
  const userId = await currentUserId(req, res);
  try {
    const settings = await userEmailSettingsById(userId);
    res.json(settings);
  } catch (error) {
    await handleErrors(req, res, error, { namespace });
  }
};

/**
 * Updates settings for the user. Expects a JSON body that looks like:
 * [
 *   { "key": "emailWhenReportApproval", "value": "never" },
 *   { "key": "emailWhenChangeRequested", "value": "monthlyDigest" },
 * ]
 * @param {express.Request} req
 * @param {express.Response} res
 */
const updateSettings = async (req, res) => {
  const userId = await currentUserId(req, res);
  let pairs = req.body;

  if (!pairs || !Array.isArray(pairs)) {
    try {
      res.sendStatus(400);
    } catch (error) {
      await handleErrors(req, res, error, { namespace });
    }

    return;
  }

  // Filter anything out that's missing a `key` or `value`:
  pairs = pairs.filter(({ key, value }) => key && (value === false || value));

  if (pairs.some(isUnsupportedDigest)) {
    res.sendStatus(400);
    return;
  }

  try {
    await saveSettings(userId, pairs);
    res.sendStatus(204);
  } catch (error) {
    await handleErrors(req, res, error, { namespace });
  }
};

/**
 * Unsubscribes the user from all email notications.
 * @param {express.Request} req
 * @param {express.Response} res
 */
const unsubscribe = async (req, res) => {
  const userId = await currentUserId(req, res);

  try {
    await unsubscribeAll(userId);
    res.sendStatus(204);
  } catch (error) {
    await handleErrors(req, res, error, { namespace });
  }
};

/**
 * Subscribes the user to all email notications (immediately).
 * @param {express.Request} req
 * @param {express.Response} res
 */
const subscribe = async (req, res) => {
  const userId = await currentUserId(req, res);

  try {
    await subscribeAll(userId);
    res.sendStatus(204);
  } catch (error) {
    await handleErrors(req, res, error, { namespace });
  }
};

export { getUserEmailSettings, getUserSettings, subscribe, unsubscribe, updateSettings };
