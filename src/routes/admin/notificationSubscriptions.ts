import express, { type Request, type Response } from 'express';
import httpCodes from 'http-codes';
import { handleError } from '../../lib/apiErrorHandler';
import filtersToScopes from '../../scopes';
import { EMAIL_FREQUENCIES } from '../../scopes/notificationSubscription/utils';
import {
  DEFAULT_LIMIT,
  MAX_LIMIT,
  NOTIFICATION_IDS,
  notificationSettings,
  notificationSubscriptions,
} from '../../services/notificationSubscriptions';
import transactionWrapper from '../transactionWrapper';

const namespace = 'ADMIN:NOTIFICATION-SUBSCRIPTIONS';

// the filters this endpoint accepts, as topic.condition keys for filtersToScopes
const FILTER_KEYS = ['region.in', 'role.in', 'name.ctn', 'changedOnly.in', 'email.in', 'inApp.in'];

/** a query param's values as a list of non-empty strings, or null if any isn't a string */
const queryValues = (value: unknown): string[] | null => {
  const values = [value ?? []].flat();
  if (values.some((v) => typeof v !== 'string')) {
    return null;
  }
  return (values as string[]).filter((v) => v !== '');
};

/**
 * Parses an optional non-negative integer query param. Returns null when invalid.
 */
const parseInteger = (value: unknown, fallback: number, min: number, max = Infinity) => {
  if (value === undefined || value === '') {
    return fallback;
  }
  const parsed = Number(value);
  if (typeof value !== 'string' || !Number.isInteger(parsed) || parsed < min || parsed > max) {
    return null;
  }
  return parsed;
};

/**
 * Lists active users with their settings for one notification (email and/or in-app).
 * Query params: notification (required, e.g. "WhenReportApproval"), the filters
 * region.in (repeatable home region id), role.in (repeatable role id), name.ctn (search on name, email or HSES username),
 * changedOnly.in ("true" to only include users who changed the setting from its default),
 * email.in (repeatable email frequency, e.g. "immediately"), inApp.in ("true" or "false"),
 * offset and limit (paging; limit defaults to 10, max 100), all ("true" to return every match,
 * ignoring offset and limit, for export).
 */
export async function getNotificationSubscriptions(req: Request, res: Response) {
  // admin access is already checked in the middleware
  try {
    const { notification, all } = req.query;

    if (typeof notification !== 'string' || !NOTIFICATION_IDS.includes(notification)) {
      res.status(httpCodes.BAD_REQUEST).json({ error: 'Invalid notification' });
      return;
    }

    const filters: Record<string, string[]> = {};
    for (const key of FILTER_KEYS) {
      const values = queryValues(req.query[key]);
      if (values === null) {
        res.status(httpCodes.BAD_REQUEST).json({ error: `Invalid ${key}` });
        return;
      }
      if (values.length) {
        filters[key] = values;
      }
    }

    const isValid = {
      'region.in': (v: string) => Number.isInteger(Number(v)) && Number(v) >= 1,
      'role.in': (v: string) => Number.isInteger(Number(v)) && Number(v) >= 1,
      'changedOnly.in': (v: string) => v === 'true' || v === 'false',
      'email.in': (v: string) => EMAIL_FREQUENCIES.includes(v),
      'inApp.in': (v: string) => v === 'true' || v === 'false',
    };
    const invalidKey = Object.keys(isValid).find((key) =>
      filters[key]?.some((v) => !isValid[key](v))
    );
    if (invalidKey) {
      res.status(httpCodes.BAD_REQUEST).json({ error: `Invalid ${invalidKey}` });
      return;
    }

    if (all !== undefined && all !== 'true' && all !== 'false') {
      res.status(httpCodes.BAD_REQUEST).json({ error: 'Invalid all' });
      return;
    }

    const offset = parseInteger(req.query.offset, 0, 0);
    const limit = parseInteger(req.query.limit, DEFAULT_LIMIT, 1, MAX_LIMIT);
    if (offset === null || limit === null) {
      res.status(httpCodes.BAD_REQUEST).json({ error: 'Invalid offset or limit' });
      return;
    }

    const settings = await notificationSettings(notification);
    const { notificationSubscription: scopes } = await filtersToScopes(filters, {
      notificationSubscription: settings,
    });

    const result = await notificationSubscriptions({
      notification,
      ...settings,
      scopes,
      ...(all === 'true' ? { offset: 0, limit: null } : { offset, limit }),
    });

    res.status(httpCodes.OK).json(result);
  } catch (err) {
    await handleError(req, res, err, { namespace });
  }
}

const router = express.Router();

router.get('/', transactionWrapper(getNotificationSubscriptions));

export default router;
