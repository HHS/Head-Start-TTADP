import express from 'express';
import { Transaction } from 'sequelize';
import { checkRegionIdParam } from '../../middleware/checkIdParamMiddleware';
import transactionWrapper from '../transactionWrapper';
import { getCitationsByGrants, getTextByCitation } from './handlers';

const router = express.Router();

router.get(
  '/region/:regionId',
  checkRegionIdParam,
  // Authorize grants and read their citations from the same snapshot.
  transactionWrapper(getCitationsByGrants, '', false, {
    isolationLevel: Transaction.ISOLATION_LEVELS.REPEATABLE_READ,
  })
);

router.get('/text', transactionWrapper(getTextByCitation));

export default router;
