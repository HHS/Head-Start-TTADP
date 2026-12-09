import express, { type Request, type Response } from 'express';
import httpCodes from 'http-codes';
import { handleError } from '../../lib/apiErrorHandler';
import {
  DEFAULT_LIMIT,
  MAX_LIMIT,
  NOTIFICATION_IDS,
  notificationSubscriptions,
} from '../../services/notificationSubscriptions';
import transactionWrapper from '../transactionWrapper';

const namespace = 'ADMIN:NOTIFICATION-SUBSCRIPTIONS';

const MAX_NAME_LENGTH = 100;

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
 * Lists active users signed up for one notification (email and/or in-app).
 * Query params: notification (required, e.g. "WhenReportApproval"),
 * region (optional, repeatable home region id), name (optional search on name, email or HSES
 * username), changedOnly ("true" to only include users who changed the setting from its default),
 * offset and limit (paging; limit defaults to 10, max 100), all ("true" to return every match,
 * ignoring offset and limit, for export).
 */
export async function getNotificationSubscriptions(req: Request, res: Response) {
  // admin access is already checked in the middleware
  try {
    const { notification, region, name, changedOnly, all } = req.query;

    if (typeof notification !== 'string' || !NOTIFICATION_IDS.includes(notification)) {
      res.status(httpCodes.BAD_REQUEST).json({ error: 'Invalid notification' });
      return;
    }

    const regionValues = [region ?? []].flat().filter((r) => r !== '');
    const regions = regionValues.map(Number);
    if (regions.some((r) => !Number.isInteger(r) || r < 1)) {
      res.status(httpCodes.BAD_REQUEST).json({ error: 'Invalid region' });
      return;
    }

    if (name !== undefined && typeof name !== 'string') {
      res.status(httpCodes.BAD_REQUEST).json({ error: 'Invalid name' });
      return;
    }

    if (changedOnly !== undefined && changedOnly !== 'true' && changedOnly !== 'false') {
      res.status(httpCodes.BAD_REQUEST).json({ error: 'Invalid changedOnly' });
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

    const result = await notificationSubscriptions({
      notification,
      regions: regions.length ? regions : undefined,
      name: name ? name.trim().slice(0, MAX_NAME_LENGTH) : undefined,
      changedOnly: changedOnly === 'true',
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
