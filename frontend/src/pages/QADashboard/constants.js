import {
  activityReportGoalResponseFilter,
  domainClassroomOrganizationFilter,
  domainEmotionalSupportFilter,
  domainInstructionalSupportFilter,
  groupsFilter,
  programTypeFilter,
  regionFilter,
  stateCodeFilter,
  topicsFilter,
  ttaTypeFilter,
} from '../../components/filter/activityReportFilters';
import { goalCategoryFilter } from '../../components/filter/goalFilters';

const QA_DASHBOARD_FILTER_KEY = 'qa-dashboard';

const QA_DASHBOARD_FILTER_CONFIG = [
  activityReportGoalResponseFilter,
  goalCategoryFilter,
  groupsFilter,
  programTypeFilter,
  regionFilter,
  stateCodeFilter,
  topicsFilter,
  ttaTypeFilter,
  domainClassroomOrganizationFilter,
  domainEmotionalSupportFilter,
  domainInstructionalSupportFilter,
];

QA_DASHBOARD_FILTER_CONFIG.sort((a, b) => a.display.localeCompare(b.display));

export { QA_DASHBOARD_FILTER_CONFIG, QA_DASHBOARD_FILTER_KEY };
