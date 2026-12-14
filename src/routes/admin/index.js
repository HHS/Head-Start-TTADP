import express from 'express';
import userAdminAccessMiddleware from '../../middleware/userAdminAccessMiddleware';
import { MONITORING_DIAGNOSTIC_RESOURCES } from '../../services/monitoringDiagnostics';
import transactionWrapper from '../transactionWrapper';
import buildInfo from './buildInfo';
import courseRouter from './course';
import emailTestingRouter from './emailTesting';
import feedbackSurveyRouter from './feedbackSurvey';
import feedbackSurveyDefinitionRouter from './feedbackSurveyDefinitions';
import goalRouter from './goal';
import groupRouter from './group';
import getRequestErrors, { getRequestError } from './handlers';
import legacyReportRouter from './legacyReports';
import {
  exportMonitoringDiagnostics,
  getMonitoringDiagnostic,
  getMonitoringDiagnostics,
} from './monitoringHandlers';
import nationalCenterRouter from './nationalCenter';
import notificationSubscriptionsRouter from './notificationSubscriptions';
import recipientRouter from './recipient';
import redisRouter from './redis';
import roleRouter from './role';
import siteAlertRouter from './siteAlert';
import ssRouter from './ss';
import trainingReportRouter from './trainingReport';
import userRouter from './user';

const router = express.Router();

router.use(userAdminAccessMiddleware);
router.get('/requestErrors', transactionWrapper(getRequestErrors));
router.get('/requestErrors/:id', transactionWrapper(getRequestError));
Object.keys(MONITORING_DIAGNOSTIC_RESOURCES).forEach((resource) => {
  router.get(`/${resource}`, transactionWrapper(getMonitoringDiagnostics(resource)));
  router.get(`/${resource}/export`, transactionWrapper(exportMonitoringDiagnostics(resource)));
  router.get(`/${resource}/:id`, transactionWrapper(getMonitoringDiagnostic(resource)));
});
router.use('/users', userRouter);
router.use('/recipients', recipientRouter);
router.use('/groups', groupRouter);
router.use('/goals', goalRouter);
router.use('/roles', roleRouter);
router.use('/alerts', siteAlertRouter);
router.use('/redis', redisRouter);
router.use('/email-testing', emailTestingRouter);
router.use('/national-center', nationalCenterRouter);
router.use('/notification-subscriptions', notificationSubscriptionsRouter);
router.use('/training-reports', trainingReportRouter);
router.use('/legacy-reports', legacyReportRouter);
router.use('/courses', courseRouter);
router.use('/feedback-surveys', feedbackSurveyRouter);
router.use('/feedback-survey-definitions', feedbackSurveyDefinitionRouter);
router.use('/ss', ssRouter);
router.use('/buildInfo', buildInfo);

export default router;
