import join from 'url-join';
import { filtersToQueryString } from '../utils';
import { get } from './index';

const ssdiUrl = join('/', 'api', 'ssdi');

const urlsForQuery = {
  'recipients-with-no-tta': join(ssdiUrl, 'api', 'dashboards', 'qa', 'no-tta.sql'),
  'recipients-with-ohs-standard-fei-goal': join(ssdiUrl, 'api', 'dashboards', 'qa', 'fei.sql'),
  'recipients-with-class-scores-and-goals': join(ssdiUrl, 'api', 'dashboards', 'qa', 'class.sql'),
  'qa-dashboard': join(ssdiUrl, 'api', 'dashboards', 'qa', 'dashboard.sql'),
};

const allowedTopicsForQuery = {
  'recipients-with-no-tta': ['programType', 'stateCode', 'region'],
  'recipients-with-ohs-standard-fei-goal': [
    'programType',
    'stateCode',
    'region',
    'group',
    'activityReportGoalResponse',
  ],
  'recipients-with-class-scores-and-goals': [
    'programType',
    'stateCode',
    'region',
    'group',
    'domainEmotionalSupport',
    'domainClassroomOrganization',
    'domainInstructionalSupport',
  ],
  'qa-dashboard': [
    'activityReportGoalResponse',
    'group',
    'programType',
    'region',
    'standard',
    'stateCode',
    'topic',
    'ttaType',
  ],
};

export const containsFiltersThatAreNotApplicable = (filterName, filters) => {
  if (!allowedTopicsForQuery[filterName]) {
    throw new Error('Invalid filter name');
  }

  const config = allowedTopicsForQuery[filterName];

  return filters.some((filter) => !config.includes(filter.topic));
};

export const getSelfServiceDataQueryString = (filterName, filters) => {
  if (!allowedTopicsForQuery[filterName]) {
    throw new Error('Invalid filter name');
  }

  const config = allowedTopicsForQuery[filterName];
  const allowedFilters = filters.filter((filter) => config.includes(filter.topic));
  return filtersToQueryString(allowedFilters);
};

const getSelfServiceUrl = (filterName, filters) => {
  const queryString = getSelfServiceDataQueryString(filterName, filters);
  const baseUrl = join(urlsForQuery[filterName]);
  return `${baseUrl}?${queryString}`;
};

export const getSelfServiceData = async (filterName, filters, dataSetSelection = []) => {
  const url = getSelfServiceUrl(filterName, filters);

  const urlToUse = url + dataSetSelection.map((s) => `&dataSetSelection[]=${s}`).join('');

  return get(urlToUse).then((response) => {
    if (!response.ok) {
      throw new Error('Error fetching self service data');
    }
    return response.json();
  });
};
