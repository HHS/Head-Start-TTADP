import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Helmet } from 'react-helmet';
import FeedbackSurvey from '../../components/FeedbackSurvey';
import FilterPanel from '../../components/filter/FilterPanel';
import FilterPanelContainer from '../../components/filter/FilterPanelContainer';
import LandingMessage from '../../components/LandingMessage';
import NewReportButton from '../../components/NewReportButton';
import RegionPermissionModal from '../../components/RegionPermissionModal';
import SurveyDebugControls from '../../components/SurveyDebugControls';
import { submitSurveyFeedback } from '../../fetchers/feedback';
import FilterContext from '../../FilterContext';
import useFilters from '../../hooks/useFilters';
import UserContext from '../../UserContext';
import { expandFilters, filtersToQueryString } from '../../utils';
import { showFilterWithMyRegions } from '../regionHelpers';
import CollabReports from './components/CollabReports';
import { COLLAB_REPORT_FILTER_CONFIG } from './constants';
import './index.scss';

const FILTER_KEY = 'collab-landing-filters';
const FILTER_QUERY_KEYS = ['collabReportAlerts', 'collabReportsTable'].map(
  (tableKey) => `${FILTER_KEY}-${tableKey}-filter-query`
);

const CollabReportsContent = () => {
  const { user } = useContext(UserContext);
  const [surveyRefreshKey, setSurveyRefreshKey] = useState(0);

  const [resetPagination, setResetPagination] = useState(false);
  const onFiltersChange = useCallback(() => setResetPagination(true), []);
  const {
    regions,
    defaultRegion,
    allRegionsFilters,
    hasMultipleRegions,
    filters,
    setFilters,
    onApplyFilters,
    onRemoveFilter,
    filterConfig,
  } = useFilters(
    user,
    FILTER_KEY,
    true, // manage regions
    [],
    COLLAB_REPORT_FILTER_CONFIG,
    onFiltersChange
  );
  const filtersToApply = useMemo(() => expandFilters(filters), [filters]);

  useEffect(() => {
    const currentFilterQuery = filtersToQueryString(filtersToApply);
    const filtersChanged = FILTER_QUERY_KEYS.some((key) => {
      const previousFilterQuery = window.sessionStorage.getItem(key);
      return previousFilterQuery !== null && previousFilterQuery !== currentFilterQuery;
    });
    if (filtersChanged) {
      setResetPagination(true);
    }
    FILTER_QUERY_KEYS.forEach((key) => {
      window.sessionStorage.setItem(key, currentFilterQuery);
    });
  }, [filtersToApply]);

  const regionLabel = `your region${defaultRegion === 14 || hasMultipleRegions ? 's' : ''}`;
  const inProgressCollabEmptyMsg = 'You have no Collaboration Reports in progress.';
  const approvedCollabEmptyMsg = 'You have no approved Collaboration Reports.';
  const handleShowSurvey = useCallback(() => {
    setSurveyRefreshKey((previous) => previous + 1);
  }, []);

  return (
    <div className="ttahub-dashboard">
      <Helmet>
        <title>Collaboration Reports</title>
      </Helmet>
      <RegionPermissionModal
        filters={filters}
        user={user}
        showFilterWithMyRegions={
          // istanbul ignore next = not easily tested
          () => showFilterWithMyRegions(allRegionsFilters, filters, setFilters)
        }
      />
      <LandingMessage linkBase="/collaboration-reports/" />
      <SurveyDebugControls onShowSurvey={handleShowSurvey} />
      <div className="collab-report-header margin-top-0 margin-bottom-3 flex-column flex-align-start display-flex">
        <h1 className="landing tablet:margin-right-2 margin-bottom-0">
          {`Collaboration reports - ${regionLabel}`}
        </h1>
        <div className="margin-top-1">
          <NewReportButton to="/collaboration-reports/new/activity-summary">
            New Collaboration Report
          </NewReportButton>
        </div>
      </div>
      <FilterPanelContainer>
        <FilterPanel
          applyButtonAria="apply filters for collaboration reports"
          filters={filters}
          onApplyFilters={onApplyFilters}
          onRemoveFilter={onRemoveFilter}
          filterConfig={filterConfig}
          allUserRegions={regions}
        />
      </FilterPanelContainer>
      <CollabReports
        title="My Collaboration Reports"
        showCreateMsgOnEmpty
        emptyMsg={inProgressCollabEmptyMsg}
        filters={filtersToApply}
        isAlerts
        resetPagination={resetPagination}
        setResetPagination={setResetPagination}
      />
      <CollabReports
        title="Approved Collaboration Reports"
        emptyMsg={approvedCollabEmptyMsg}
        filters={filtersToApply}
        resetPagination={resetPagination}
        setResetPagination={setResetPagination}
      />
      <FeedbackSurvey
        key={`collaboration-reports-landing-${surveyRefreshKey}`}
        pageId="collaboration-reports-landing"
        onSubmit={submitSurveyFeedback}
      />
    </div>
  );
};

export const CollabReportsLanding = () => (
  <FilterContext.Provider value={{ filterKey: FILTER_KEY }}>
    <CollabReportsContent />
  </FilterContext.Provider>
);

export default CollabReportsLanding;
