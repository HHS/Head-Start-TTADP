import { DECIMAL_BASE } from '@ttahub/common';
import join from 'url-join';
import { destroy, get, post, put } from './index';

export const getUsers = async () => {
  const users = await get(join('/', 'api', 'admin', 'users'));
  return users.json();
};

const feedbackSurveysUrl = join('/', 'api', 'admin', 'feedback-surveys');

// Drops empty filter values so the API only sees the filters that are set
const feedbackSurveysQuery = (params = {}) => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      query.append(key, value);
    }
  });
  const queryString = query.toString();
  return queryString ? `?${queryString}` : '';
};

export const getFeedbackSurveys = async (params = {}) => {
  const response = await get(`${feedbackSurveysUrl}${feedbackSurveysQuery(params)}`);
  return response.json();
};

export const getFeedbackSurveysCsv = async (params = {}) => {
  const response = await get(
    `${feedbackSurveysUrl}${feedbackSurveysQuery({ ...params, format: 'csv' })}`
  );
  return response.blob();
};

export const getFeedbackSurveySummary = async (params = {}) => {
  const response = await get(
    `${join(feedbackSurveysUrl, 'summary')}${feedbackSurveysQuery(params)}`
  );
  return response.json();
};

export const getFeatures = async () => {
  const features = await get(join('/', 'api', 'admin', 'users', 'features'));
  return features.json();
};

export const updateUser = async (userId, data) => {
  const user = await put(join('/', 'api', 'admin', 'users', userId.toString(DECIMAL_BASE)), data);
  return user.json();
};

export const requireEmailVerification = async (userId) => {
  const result = await put(
    join('/', 'api', 'admin', 'users', String(userId), 'require-email-verification')
  );
  return result.json();
};

export const getRecipients = async () => {
  const recipients = await get(join('/', 'api', 'admin', 'recipients'));
  return recipients.json();
};

export const getRoles = async () => {
  const roles = await get(join('/', 'api', 'admin', 'roles'));
  return roles.json();
};

export const saveRoles = async (roles) => {
  const updatedRoles = await put(join('/', 'api', 'admin', 'roles'), { roles });
  return updatedRoles.json();
};

const feedbackSurveyDefinitionsUrl = join('/', 'api', 'admin', 'feedback-survey-definitions');

export const getFeedbackSurveyDefinitions = async () => {
  const surveys = await get(feedbackSurveyDefinitionsUrl);
  return surveys.json();
};

export const createFeedbackSurveyDefinition = async (survey) => {
  const created = await post(feedbackSurveyDefinitionsUrl, survey);
  return created.json();
};

export const closeFeedbackSurveyDefinition = async (surveyId) => {
  const closed = await put(join(feedbackSurveyDefinitionsUrl, String(surveyId), 'close'), {});
  return closed.json();
};

export const reopenFeedbackSurveyDefinition = async (surveyId, dates) => {
  const reopened = await put(join(feedbackSurveyDefinitionsUrl, String(surveyId), 'reopen'), dates);
  return reopened.json();
};

export const getSiteAlerts = async () => {
  const alerts = await get(join('/', 'api', 'admin', 'alerts'));
  return alerts.json();
};

export const saveSiteAlert = async (alert) => {
  const updatedAlert = await put(join('/', 'api', 'admin', 'alerts', String(alert.id)), alert);
  return updatedAlert.json();
};

export const deleteSiteAlert = async (alertId) => {
  const success = await destroy(join('/', 'api', 'admin', 'alerts', String(alertId)));
  return !!success.ok;
};

export const createSiteAlert = async (alert) => {
  const createdAlert = await post(join('/', 'api', 'admin', 'alerts'), alert);
  return createdAlert.json();
};

export const setFeatureFlag = async (data) => {
  const result = await post(join('/', 'api', 'users', 'feature-flags'), data);
  return result;
};

export const getRedisInfo = async () => {
  const info = await get(join('/', 'api', 'admin', 'redis', 'info'));
  return info.json();
};

export const flushRedis = async () => {
  const result = await post(join('/', 'api', 'admin', 'redis', 'flush'));
  return result.json();
};

export const runEmailDigests = async (frequency) => {
  const result = await post(join('/', 'api', 'admin', 'email-testing', 'digests', frequency));
  return result.json();
};

export const runMonitoringDeliveries = async () => {
  const result = await post(join('/', 'api', 'admin', 'email-testing', 'monitoring-deliveries'));
  return result.json();
};

export const simulateMonitoringReview = async (regionId) => {
  const result = await post(
    join('/', 'api', 'admin', 'email-testing', 'simulate-monitoring-review', String(regionId))
  );
  return result.json();
};

export const deleteNationalCenter = async (id) => {
  const result = await destroy(join('/', 'api', 'admin', 'national-center', String(id)));
  return result.json();
};

export const createNationalCenter = async (data) => {
  const result = await post(join('/', 'api', 'admin', 'national-center'), data);
  return result.json();
};

export const updateNationalCenter = async (id, data) => {
  const result = await put(join('/', 'api', 'admin', 'national-center', String(id)), data);
  return result.json();
};

export const getGroupsByRegion = async (regionId) => {
  const groups = await get(join('/', 'api', 'admin', 'groups', 'region', String(regionId)));
  return groups.json();
};

export const getCuratedTemplates = async () => {
  const templates = await get(join('/', 'api', 'admin', 'goals', 'curated-templates'));
  return templates.json();
};

export const getCreatorsByRegion = async (regionId) => {
  const creators = await get(
    join('/', 'api', 'admin', 'users', 'creators', 'region', String(regionId))
  );
  return creators.json();
};

export const createMultiRecipientGoalsFromAdmin = async (data) => {
  const result = await post(join('/', 'api', 'admin', 'goals'), data);
  return result.json();
};

export const closeMultiRecipientGoalsFromAdmin = async (data) => {
  const result = await put(join('/', 'api', 'admin', 'goals', 'close'), data);
  return result.json();
};

export const importCsv = async (importType, data) => {
  const adminImportUrl = join('/', 'api', 'admin', importType);
  const res = await fetch(adminImportUrl, {
    method: 'POST',
    credentials: 'same-origin',
    body: data,
  });
  if (!res.ok) {
    throw new Error(res.statusText);
  }
  return res.json();
};

export const updateLegacyUsers = async (id, data) => {
  const result = await put(join('/', 'api', 'admin', 'legacy-reports', String(id), 'users'), data);
  return result.json();
};

export const getNotificationSubscriptions = async (
  notification,
  {
    regions = [],
    roles = [],
    name = '',
    changedOnly = false,
    emailFrequencies = [],
    inApp = '',
    offset = 0,
    limit = 10,
    all = false,
  } = {}
) => {
  const params = new URLSearchParams({ notification });
  regions.forEach((region) => {
    params.append('region.in', String(region));
  });
  roles.forEach((role) => {
    params.append('role.in', String(role));
  });
  emailFrequencies.forEach((frequency) => {
    params.append('email.in', frequency);
  });
  if (inApp) {
    params.set('inApp.in', inApp);
  }
  if (name) {
    params.set('name.ctn', name);
  }
  params.set('changedOnly.in', String(changedOnly));
  params.set('offset', String(offset));
  params.set('limit', String(limit));
  if (all) {
    params.set('all', 'true');
  }
  const response = await get(
    `${join('/', 'api', 'admin', 'notification-subscriptions')}?${params.toString()}`
  );
  return response.json();
};
