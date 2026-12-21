import { Grid } from '@trussworks/react-uswds';
import { DECIMAL_BASE } from '@ttahub/common';
import moment from 'moment';
import React, { useContext, useMemo, useState } from 'react';
import { Helmet } from 'react-helmet';
import { v4 as uuidv4 } from 'uuid';
import CommunicationLogUsersProvider from '../../components/CommunicationLogUsersProvider';
import { regionFilter } from '../../components/filter/communicationLogFilters';
import FilterPanel from '../../components/filter/FilterPanel';
import FilterPanelContainer from '../../components/filter/FilterPanelContainer';
import NewReportButton from '../../components/NewReportButton';
import RegionPermissionModal from '../../components/RegionPermissionModal';
import FilterContext from '../../FilterContext';
import useSessionFiltersAndReflectInUrl from '../../hooks/useSessionFiltersAndReflectInUrl';
import { canCreateCommunicationLog, getUserRegions } from '../../permissions';
import UserContext from '../../UserContext';
import { formatDateRange } from '../../utils';
import { buildDefaultRegionFilters, showFilterWithMyRegions } from '../regionHelpers';
import RegionalCommLogTable from './components/RegionalCommLogTable';
import { DASHBOARD_FILTER_CONFIG } from './constants';
import './index.scss';
import FeedbackSurvey from '../../components/FeedbackSurvey';
import { submitSurveyFeedback } from '../../fetchers/feedback';

const defaultDate = formatDateRange({
  forDateTime: true,
  string: `2022/07/01-${moment().format('YYYY/MM/DD')}`,
  withSpaces: false,
});

const FILTER_KEY = 'regional-communication-log-filters';

const createDefaultFilters = (
  hasCentralOffice,
  userHasOnlyOneRegion,
  defaultRegion,
  allRegionsFilters
) => {
  const dateFilter = {
    id: uuidv4(),
    topic: 'communicationDate',
    condition: 'is within',
    query: defaultDate,
  };

  if (hasCentralOffice) {
    return [...allRegionsFilters, dateFilter];
  }

  if (userHasOnlyOneRegion) {
    return [dateFilter];
  }

  return [
    {
      id: uuidv4(),
      topic: 'region',
      condition: 'is',
      query: defaultRegion,
    },
    dateFilter,
  ];
};

function RegionalCommunicationLogContent() {
  const { user } = useContext(UserContext);
  const hasCentralOffice = useMemo(() => user?.homeRegionId && user.homeRegionId === 14, [user]);
  const regions = useMemo(() => getUserRegions(user), [user]);
  const userHasOnlyOneRegion = useMemo(() => regions.length === 1, [regions]);
  const defaultRegion = useMemo(
    () => String(user?.homeRegionId ?? regions[0]?.id ?? 0),
    [user?.homeRegionId, regions]
  );

  const canCreateCommLog = useMemo(
    () => canCreateCommunicationLog(user, parseInt(defaultRegion, DECIMAL_BASE)),
    [user, defaultRegion]
  );

  // eslint-disable-next-line max-len
  const allRegionsFilters = useMemo(
    () => (userHasOnlyOneRegion ? [] : buildDefaultRegionFilters(regions)),
    [regions, userHasOnlyOneRegion]
  );

  const filterConfig = useMemo(
    () =>
      [
        // This is just the communicationDate filter for now.
        ...DASHBOARD_FILTER_CONFIG,
        // When they have multiple regions, we want to show the region filter.
        ...(userHasOnlyOneRegion ? [] : [regionFilter]),
      ].sort((first, second) => first.display.localeCompare(second.display)),
    [userHasOnlyOneRegion]
  );

  const defaultFilters = useMemo(
    () =>
      createDefaultFilters(
        hasCentralOffice,
        userHasOnlyOneRegion,
        defaultRegion,
        allRegionsFilters
      ),
    [hasCentralOffice, userHasOnlyOneRegion, defaultRegion, allRegionsFilters]
  );

  const [filtersToApply, setFiltersInHook] = useSessionFiltersAndReflectInUrl(
    FILTER_KEY,
    defaultFilters
  );

  // When filters change, reset pagination back to the first page.
  const [resetPagination, setResetPagination] = useState(false);

  const onApplyFilters = (newFilters, addBackDefaultRegions) => {
    if (addBackDefaultRegions) {
      // We always want the regions to appear in the URL.
      setFiltersInHook([...allRegionsFilters, ...newFilters]);
    } else {
      setFiltersInHook(newFilters);
    }
    setResetPagination(true);
  };

  // Remove Filters.
  const onRemoveFilter = (id, addBackDefaultRegions) => {
    const newFilters = [...filtersToApply];
    const index = newFilters.findIndex((item) => item.id === id);
    if (index !== -1) {
      newFilters.splice(index, 1);
      if (addBackDefaultRegions) {
        // We always want the regions to appear in the URL.
        setFiltersInHook([...allRegionsFilters, ...newFilters]);
      } else {
        setFiltersInHook(newFilters);
      }
      setResetPagination(true);
    }
  };

  return (
    <div className="ttahub-dashboard">
      <Helmet>
        <title>Regional Communication Log</title>
      </Helmet>
      <RegionPermissionModal
        filters={filtersToApply}
        user={user}
        showFilterWithMyRegions={() => {
          showFilterWithMyRegions(allRegionsFilters, filtersToApply, setFiltersInHook);
          setResetPagination(true);
        }}
      />
      <div className="comm-log-header flex-align-center margin-top-0 margin-bottom-3">
        <h1 className="landing">
          Communication logs - {userHasOnlyOneRegion ? 'your region' : 'your regions'}
        </h1>
        {canCreateCommLog && (
          <div>
            <NewReportButton to={`/communication-log/region/${defaultRegion}/log/new`}>
              Add communication
            </NewReportButton>
          </div>
        )}
      </div>

      <CommunicationLogUsersProvider regionId={defaultRegion}>
        <FilterPanelContainer>
          <FilterPanel
            applyButtonAria="apply filters for regional communication log dashboard"
            filters={filtersToApply}
            onApplyFilters={onApplyFilters}
            onRemoveFilter={onRemoveFilter}
            filterConfig={filterConfig}
            allUserRegions={regions}
          />
        </FilterPanelContainer>
      </CommunicationLogUsersProvider>
      <Grid row gap="lg">
        <Grid desktop={{ col: 12 }} tabletLg={{ col: 12 }} className="flex-align-self-start">
          <RegionalCommLogTable
            filters={filtersToApply}
            resetPagination={resetPagination}
            setResetPagination={setResetPagination}
          />
        </Grid>
      </Grid>
      <FeedbackSurvey pageId="communication-log" onSubmit={submitSurveyFeedback} />
    </div>
  );
}

export default function RegionalCommunicationLog() {
  return (
    <FilterContext.Provider value={{ filterKey: FILTER_KEY }}>
      <RegionalCommunicationLogContent />
    </FilterContext.Provider>
  );
}
