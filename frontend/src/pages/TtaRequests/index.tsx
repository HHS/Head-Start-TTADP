import { Grid } from '@trussworks/react-uswds';
import React, { useCallback, useContext, useState } from 'react';
import { Helmet } from 'react-helmet';
import AddTtaRequestButton from '../../components/AddTtaRequestButton';
import FeedbackSurvey from '../../components/FeedbackSurvey';
import FilterPanel from '../../components/filter/FilterPanel';
import RegionPermissionModal from '../../components/RegionPermissionModal';
import TtaRequestSubmittedAlert from '../../components/TtaRequestSubmittedAlert';
import ActiveTtaRequestsTable from '../../components/TtaRequestsTable/ActiveTtaRequestsTable';
import ApprovedTtaRequestsTable from '../../components/TtaRequestsTable/ApprovedTtaRequestsTable';
import { submitSurveyFeedback } from '../../fetchers/feedback';
import useFilters from '../../hooks/useFilters';
import { allRegionsUserHasTtaRequestPermissionTo, hasTtaRequestReadWrite } from '../../permissions';
import UserContext from '../../UserContext';
import { showFilterWithMyRegions } from '../regionHelpers';

const FILTER_KEY = 'tta-requests-filters';
const ADMIN_REGION = 14;

// No filters have been defined for this page yet. Declared at module scope so the
// memoized config inside useFilters keeps a stable reference between renders.
const TTA_REQUESTS_FILTER_CONFIG = [];

export default function TtaRequests(): React.ReactElement {
  const { user } = useContext(UserContext);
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
    TTA_REQUESTS_FILTER_CONFIG,
    undefined,
    undefined,
    allRegionsUserHasTtaRequestPermissionTo
  );

  // like the activity reports landing page, a request can be started by anyone who can
  // write one in some region
  const canCreate = hasTtaRequestReadWrite(user);

  // a COR's batch approval moves requests from the active table to the approved one
  const [refreshKey, setRefreshKey] = useState(0);
  const onBatchApproved = useCallback(() => setRefreshKey((key) => key + 1), []);

  const regionLabel = () => {
    if (defaultRegion === ADMIN_REGION || hasMultipleRegions) {
      return 'your regions';
    }
    return 'your region';
  };

  return (
    <div className="ttahub-tta-requests">
      <Helmet>
        <title>TTA Requests</title>
      </Helmet>
      <RegionPermissionModal
        filters={filters}
        user={user}
        accessibleRegions={regions}
        showFilterWithMyRegions={
          // istanbul ignore next = not easily tested
          () => showFilterWithMyRegions(allRegionsFilters, filters, setFilters)
        }
      />
      <TtaRequestSubmittedAlert />
      <Grid>
        <Grid row>
          <div className="display-flex flex-align-center flex-gap-2 margin-bottom-3">
            <h1 className="landing margin-top-0 margin-bottom-0">
              {`TTA requests - ${regionLabel()}`}
            </h1>
            {canCreate && <AddTtaRequestButton label="Add request" to="/tta-requests/new" />}
          </div>
        </Grid>
        <Grid col={12}>
          <div className="maxw-widescreen">
            <div
              className="display-flex flex-wrap flex-align-center flex-gap-1 margin-bottom-2"
              data-testid="tta-requests-filter-panel"
            >
              <FilterPanel
                applyButtonAria="apply filters for TTA requests"
                filters={filters}
                onApplyFilters={onApplyFilters}
                onRemoveFilter={onRemoveFilter}
                filterConfig={filterConfig}
                allUserRegions={regions}
              />
            </div>
            {/* these tables span every recipient the user can see, so they name each one */}
            <ActiveTtaRequestsTable
              showRecipientColumns
              filters={filters}
              canCreate={canCreate}
              refreshKey={refreshKey}
              onBatchApproved={onBatchApproved}
            />
            <div className="margin-top-3">
              <ApprovedTtaRequestsTable
                showRecipientColumns
                filters={filters}
                refreshKey={refreshKey}
              />
            </div>
          </div>
        </Grid>
      </Grid>
      <FeedbackSurvey pageId="tta-requests" onSubmit={submitSurveyFeedback} />
    </div>
  );
}
