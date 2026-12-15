/* eslint-disable import/prefer-default-export */
import {
  activityReportGoalResponseFilter,
  endDateFilter,
  grantNumberFilter,
  grantStatusFilter,
  otherEntitiesFilter,
  participantsFilter,
  programTypeFilter,
  recipientFilter,
  regionFilter,
  reportIdFilter,
  reportTextFilter,
  resourceAttachmentFilter,
  resourceLinkFilter,
  singleOrMultiRecipientsFilter,
  specialistRoleFilter,
  startDateFilter,
  stateCodeFilter,
  targetPopulationsFilter,
  topicsFilter,
  ttaTypeFilter,
} from '../../components/filter/activityReportFilters';
import { goalNameFilter } from '../../components/filter/goalFilters';

const RESOURCES_DASHBOARD_FILTER_CONFIG = [
  startDateFilter,
  endDateFilter,
  activityReportGoalResponseFilter,
  grantNumberFilter,
  goalNameFilter,
  otherEntitiesFilter,
  participantsFilter,
  programTypeFilter,
  recipientFilter,
  regionFilter,
  reportIdFilter,
  reportTextFilter,
  resourceAttachmentFilter,
  resourceLinkFilter,
  singleOrMultiRecipientsFilter,
  specialistRoleFilter,
  stateCodeFilter,
  targetPopulationsFilter,
  topicsFilter,
  ttaTypeFilter,
  grantStatusFilter,
];

RESOURCES_DASHBOARD_FILTER_CONFIG.sort((a, b) => a.display.localeCompare(b.display));

const RESOURCES_DASHBOARD_VALID_TOPICS = new Set(
  RESOURCES_DASHBOARD_FILTER_CONFIG.map((f) => f.id)
);

export { RESOURCES_DASHBOARD_FILTER_CONFIG, RESOURCES_DASHBOARD_VALID_TOPICS };
