import { Alert, Button, ModalToggleButton } from '@trussworks/react-uswds';
import type { ModalRef } from '@trussworks/react-uswds/lib/components/Modal/Modal';
import { TTA_REQUEST_STATUSES } from '@ttahub/common';
import moment from 'moment';
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AppLoadingContext from '../../AppLoadingContext';
import { DATE_DISPLAY_FORMAT } from '../../Constants';
import {
  batchApproveTtaRequests,
  getTtaRequests,
  getTtaRequestsByRecipient,
} from '../../fetchers/ttaRequests';
import useFetch from '../../hooks/useFetch';
import type { WidgetSortConfig } from '../../hooks/useWidgetSorting';
import { ttaRequestViewPath } from '../../pages/TtaRequestForm/constants';
import isAdmin, { canApproveTtaRequest, hasTtaRequestApprove } from '../../permissions';
import UserContext from '../../UserContext';
import AddTtaRequestButton from '../AddTtaRequestButton';
import VanillaModal from '../VanillaModal';
import TtaRequestsTable, {
  recipientRecordUrl,
  type TtaRequestsTableCheckboxes,
  type TtaRequestsTableRow,
} from './index';
import ttaRequestStatusLabel from './statusLabel';

/** a request as the TTA request list endpoints return it */
export interface ActiveTtaRequest {
  id: number;
  displayId: string;
  regionId: number;
  recipientId: number | null;
  status: string;
  createdAt: string;
  creator: { id: number; name: string };
  reviewer: { id: number; name: string } | null;
  recipient: { id: number; name: string } | null;
  goalTemplate: { id: number; templateName: string; standard: string | null } | null;
  grants: { id: number; stateCode: string | null }[];
  /** the COR the reviewer sent the request to, once they have */
  approvers?: {
    id: number;
    userId: number;
    status: string | null;
    user: { id: number; name: string } | null;
  }[];
}

interface ActiveTtaRequestsResponse {
  count: number;
  rows: ActiveTtaRequest[];
}

const NO_REQUESTS: ActiveTtaRequestsResponse = { count: 0, rows: [] };

// a value a request doesn't have (yet) is left blank, which the table shows as a dash
const BLANK = '';

const EXPORT_FILE_NAME = 'active-tta-requests.csv';

export const APPROVE_SELECTED_LABEL = 'Approve selected requests';
export const NOT_APPROVER_MESSAGE =
  'If you would like to approve multiple requests, select only those you are the approver on and use the actions menu to approve.';
export const BATCH_APPROVE_ERROR = 'Unable to approve the selected TTA requests.';

// the widget title is an h2, so the empty state picks up at h3. Only those who can create
// a request are offered one, as the activity report alerts do.
const emptyState = (newRequestUrl: string, canCreate: boolean) => (
  <div className="text-center padding-10">
    <h3 className="font-serif-md text-bold margin-top-0 margin-bottom-1">
      You&apos;re all caught up!
    </h3>
    {canCreate && (
      <>
        <p className="usa-prose text-center margin-top-0 margin-bottom-2">
          Would you like to begin a new TTA request?
        </p>
        <AddTtaRequestButton label="New TTA request" to={newRequestUrl} />
      </>
    )}
  </div>
);

export const COLUMNS = {
  REQUEST_ID: 'Request ID',
  RECIPIENT: 'Recipient',
  REGION: 'Region',
  CREATED_DATE: 'Created date',
  CREATOR: 'Creator',
  GOAL: 'Goal',
  STATE: 'State',
  REVIEWER: 'Reviewer',
  APPROVER: 'Approver',
  ASSIGNED_STAFF: 'Assigned staff',
  STATUS: 'Status',
};

// "Request ID" is rendered by the table as the first column, so it isn't in `headers`.
const HEADERS = [
  COLUMNS.CREATED_DATE,
  COLUMNS.GOAL,
  COLUMNS.REVIEWER,
  COLUMNS.APPROVER,
  COLUMNS.ASSIGNED_STAFF,
  COLUMNS.STATUS,
];

/*
  Across recipients the table has to say which recipient, region and state each request
  belongs to, and who raised it - none of which the recipient record tab needs, since it
  is already scoped to one recipient.
*/
const HEADERS_WITH_RECIPIENT = [
  COLUMNS.RECIPIENT,
  COLUMNS.REGION,
  COLUMNS.CREATED_DATE,
  COLUMNS.CREATOR,
  COLUMNS.GOAL,
  COLUMNS.STATE,
  COLUMNS.REVIEWER,
  COLUMNS.APPROVER,
  COLUMNS.ASSIGNED_STAFF,
  COLUMNS.STATUS,
];

const STRING_SORT_COLUMNS = [
  COLUMNS.GOAL,
  COLUMNS.REVIEWER,
  COLUMNS.APPROVER,
  COLUMNS.ASSIGNED_STAFF,
  COLUMNS.STATUS,
];

// Region is left off every sort list so it sorts numerically rather than as text
const STRING_SORT_COLUMNS_WITH_RECIPIENT = [
  COLUMNS.RECIPIENT,
  COLUMNS.CREATOR,
  COLUMNS.STATE,
  ...STRING_SORT_COLUMNS,
];

const DATE_SORT_COLUMNS = [COLUMNS.CREATED_DATE];

const DEFAULT_SORT_CONFIG: WidgetSortConfig = {
  sortBy: COLUMNS.CREATED_DATE,
  direction: 'desc',
  activePage: 1,
  offset: 0,
};

// a draft may not have a recipient yet, so it has nothing to link to
const recipientCell = (request: ActiveTtaRequest) =>
  request.recipient
    ? {
        title: COLUMNS.RECIPIENT,
        value: request.recipient.name,
        isUrl: true,
        isInternalLink: true,
        link: recipientRecordUrl(request.recipient.id, request.regionId),
      }
    : { title: COLUMNS.RECIPIENT, value: BLANK };

// the states the request's grants are in
const stateCodes = (request: ActiveTtaRequest) =>
  [...new Set(request.grants.map((grant) => grant.stateCode).filter(Boolean))].join(', ');

/*
  The request id and the status open a request the user can edit - their draft, or one sent
  back for changes to them as its creator, or to any admin - in its form; any other request's
  id opens it read only, which is where its reviewer reviews it. The status reads as the status
  matrix has it for the viewing user (see statusLabel). The recipient name opens that
  recipient's record. Assigned staff only exist once a request has been approved, so until
  then they are blank.
*/
const toTableRow = (
  request: ActiveTtaRequest,
  requestUrl: (requestId: number) => string,
  viewUrl: (requestId: number) => string,
  showRecipientColumns: boolean,
  userId: number | null,
  userIsAdmin: boolean
): TtaRequestsTableRow => {
  const { label: status, needsAction } = ttaRequestStatusLabel(request, userId);
  const isEditable =
    request.status === TTA_REQUEST_STATUSES.DRAFT ||
    (request.status === TTA_REQUEST_STATUSES.NEEDS_ACTION &&
      (request.creator.id === userId || userIsAdmin));

  return {
    id: request.id,
    heading: request.displayId,
    sortKey: request.displayId,
    isUrl: true,
    isInternalLink: true,
    link: isEditable ? requestUrl(request.id) : viewUrl(request.id),
    data: [
      ...(showRecipientColumns
        ? [recipientCell(request), { title: COLUMNS.REGION, value: String(request.regionId) }]
        : []),
      {
        title: COLUMNS.CREATED_DATE,
        value: moment(request.createdAt).format(DATE_DISPLAY_FORMAT),
      },
      ...(showRecipientColumns ? [{ title: COLUMNS.CREATOR, value: request.creator.name }] : []),
      // the goal's category, since a goal template's full name is too long for the table
      { title: COLUMNS.GOAL, value: request.goalTemplate?.standard ?? BLANK },
      ...(showRecipientColumns ? [{ title: COLUMNS.STATE, value: stateCodes(request) }] : []),
      { title: COLUMNS.REVIEWER, value: request.reviewer?.name ?? BLANK },
      { title: COLUMNS.APPROVER, value: request.approvers?.[0]?.user?.name ?? BLANK },
      { title: COLUMNS.ASSIGNED_STAFF, value: BLANK },
      /*
        only what the user can act on is clickable: what they can edit takes them back into
        the request's form, and what awaits their action takes them to where they review it
      */
      isEditable || needsAction
        ? {
            title: COLUMNS.STATUS,
            value: status,
            isUrl: true,
            isInternalLink: true,
            link: isEditable ? requestUrl(request.id) : viewUrl(request.id),
          }
        : { title: COLUMNS.STATUS, value: status },
    ],
  };
};

interface ActiveTtaRequestsTableProps {
  /** the recipient record this table is being viewed from, if any */
  recipientId?: string | number;
  regionId?: string | number;
  /** adds the recipient, region and creator columns for the all regions page */
  showRecipientColumns?: boolean;
  /** the all regions page's filters, which pick the regions to list */
  filters?: { topic: string; condition: string; query: string | string[] }[];
  /** whether the empty state offers to start a new request */
  canCreate: boolean;
  /** changing it fetches the requests again */
  refreshKey?: number;
  /** once the COR has approved the requests they selected, which moves them to approved */
  onBatchApproved?: () => void;
}

const NO_FILTERS = [];

export default function ActiveTtaRequestsTable({
  recipientId,
  regionId,
  showRecipientColumns = false,
  filters = NO_FILTERS,
  canCreate,
  refreshKey = 0,
  onBatchApproved = () => {},
}: ActiveTtaRequestsTableProps): React.ReactElement {
  // the table is also shown outside of a signed-in user's pages, so there may be no user
  const { user } = (useContext(UserContext) || {}) as {
    user?: { id: number; permissions?: { scopeId: number; regionId: number }[] };
  };
  const userId: number | null = user?.id ?? null;
  const userIsAdmin = !!isAdmin(user);
  const { setIsAppLoading } = (useContext(AppLoadingContext) || {}) as {
    setIsAppLoading?: (isLoading: boolean) => void;
  };
  // where a request lives depends on whether this table spans regions or one recipient
  const requestRoot = showRecipientColumns
    ? '/tta-requests'
    : `/recipient-tta-records/${recipientId}/region/${regionId}/tta-request`;
  const requestUrl = useCallback(
    (requestId: number) => `${requestRoot}/${requestId}`,
    [requestRoot]
  );
  const viewUrl = useCallback(
    (requestId: number) => ttaRequestViewPath(requestId, requestRoot),
    [requestRoot]
  );

  // across recipients the page's filters pick the regions; a recipient's tab is its own
  const fetcher = useCallback(
    (): Promise<ActiveTtaRequestsResponse> =>
      showRecipientColumns
        ? getTtaRequests(filters)
        : getTtaRequestsByRecipient(regionId, recipientId),
    [filters, recipientId, regionId, showRecipientColumns]
  );

  const { data, loading, error } = useFetch(
    NO_REQUESTS,
    fetcher,
    [filters, recipientId, regionId, showRecipientColumns, refreshKey],
    'Unable to load TTA requests.'
  );

  const rows = useMemo(
    () =>
      (data || NO_REQUESTS).rows.map((request) =>
        toTableRow(request, requestUrl, viewUrl, showRecipientColumns, userId, userIsAdmin)
      ),
    [data, requestUrl, viewUrl, showRecipientColumns, userId, userIsAdmin]
  );

  /*
    Rows can be selected across recipients on the all regions page, to export them or, for a
    COR, to approve the ones awaiting their approval all at once.
  */
  const enableCheckboxes = showRecipientColumns;
  const [checkboxes, setCheckboxes] = useState<TtaRequestsTableCheckboxes>({});
  const [approveError, setApproveError] = useState('');
  const modalRef = useRef<ModalRef>(null);

  // a selection only lasts while its request is in the table, so a filter that removes it
  // also unselects it; paging doesn't refetch, so a selection on another page is kept
  useEffect(() => {
    const availableIds = new Set((data || NO_REQUESTS).rows.map((request) => String(request.id)));
    setCheckboxes((previous) => {
      const kept = Object.fromEntries(
        Object.entries(previous).filter(([id]) => availableIds.has(id))
      );
      return Object.keys(kept).length === Object.keys(previous).length ? previous : kept;
    });
  }, [data]);

  const selectedRequests = useMemo(
    () => (data || NO_REQUESTS).rows.filter((request) => checkboxes[request.id]),
    [checkboxes, data]
  );
  const canApproveRequest = useCallback(
    (request: ActiveTtaRequest) => canApproveTtaRequest(user, request),
    [user]
  );
  const canApproveSelected =
    selectedRequests.length > 0 && selectedRequests.every(canApproveRequest);
  // only a COR is told to narrow their selection; anyone else is only selecting to export
  const showNotApproverAlert =
    hasTtaRequestApprove(user) && selectedRequests.some((request) => !canApproveRequest(request));

  const extraMenuItems = useMemo(
    () =>
      canApproveSelected
        ? [
            {
              label: APPROVE_SELECTED_LABEL,
              onClick: () => modalRef.current?.toggleModal(undefined, true),
            },
          ]
        : [],
    [canApproveSelected]
  );

  const approveSelected = async () => {
    setApproveError('');
    setIsAppLoading?.(true);
    try {
      await batchApproveTtaRequests(selectedRequests.map((request) => request.id));
      setCheckboxes({});
      onBatchApproved();
    } catch {
      setApproveError(BATCH_APPROVE_ERROR);
    } finally {
      modalRef.current?.toggleModal(undefined, false);
      setIsAppLoading?.(false);
    }
  };

  const alerts =
    showNotApproverAlert || approveError ? (
      <div className="padding-x-3 padding-bottom-2">
        {showNotApproverAlert && (
          <Alert type="error" headingLevel="h3" slim>
            {NOT_APPROVER_MESSAGE}
          </Alert>
        )}
        {approveError && (
          <Alert type="error" headingLevel="h3" slim>
            {approveError}
          </Alert>
        )}
      </div>
    ) : null;

  return (
    <>
      <TtaRequestsTable
        title="Active TTA requests"
        /*
        the two pages don't share a FilterContext, so their sort keys would collide
        if they used the same name
      */
        sortStorageKey={
          showRecipientColumns ? 'all-active-tta-requests-table' : 'active-tta-requests-table'
        }
        exportFileName={EXPORT_FILE_NAME}
        firstHeading={COLUMNS.REQUEST_ID}
        headers={showRecipientColumns ? HEADERS_WITH_RECIPIENT : HEADERS}
        stringSortColumns={
          showRecipientColumns ? STRING_SORT_COLUMNS_WITH_RECIPIENT : STRING_SORT_COLUMNS
        }
        dateSortColumns={DATE_SORT_COLUMNS}
        defaultSortConfig={DEFAULT_SORT_CONFIG}
        rows={rows}
        loading={loading}
        error={error}
        emptyState={emptyState(`${requestRoot}/new`, canCreate)}
        // Status stays frozen to the right as the table scrolls horizontally
        stickyLastDataColumn
        enableCheckboxes={enableCheckboxes}
        checkboxes={checkboxes}
        setCheckboxes={setCheckboxes}
        extraMenuItems={extraMenuItems}
        aboveTable={alerts}
      />
      {enableCheckboxes && (
        <VanillaModal
          modalRef={modalRef}
          id="batch-approve-tta-requests"
          heading="Are you sure you want to continue?"
        >
          <div>
            <p className="usa-prose">All selected TTA requests will be approved.</p>
            <ModalToggleButton
              closer
              modalRef={modalRef}
              data-focus="true"
              className="margin-right-1"
            >
              Cancel
            </ModalToggleButton>
            <Button type="button" className="usa-button--subtle" onClick={approveSelected}>
              Continue
            </Button>
          </div>
        </VanillaModal>
      )}
    </>
  );
}
