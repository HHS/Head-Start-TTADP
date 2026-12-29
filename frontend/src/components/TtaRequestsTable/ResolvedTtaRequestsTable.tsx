import { Dropdown, Label } from '@trussworks/react-uswds';
import { TTA_REQUEST_STATUSES } from '@ttahub/common';
import moment from 'moment';
import React, { useCallback, useMemo, useState } from 'react';
import { DATE_DISPLAY_FORMAT } from '../../Constants';
import {
  getResolvedTtaRequests,
  getResolvedTtaRequestsByRecipient,
} from '../../fetchers/ttaRequests';
import useFetch from '../../hooks/useFetch';
import type { WidgetSortConfig } from '../../hooks/useWidgetSorting';
import { ttaRequestViewPath } from '../../pages/TtaRequestForm/constants';
import { RECIPIENT_COLUMN, recipientCell, stateCodes } from './cells';
import TtaRequestsTable, { type TtaRequestsTableRow } from './index';
import { STATUS_LABELS } from './statusLabel';
import type { TtaRequestListItem, TtaRequestListResponse } from './types';

const NO_REQUESTS: TtaRequestListResponse = { count: 0, rows: [] };

// a value a request doesn't have is left blank, which the table shows as a dash
const BLANK = '';

const EXPORT_FILE_NAME = 'resolved-tta-requests.csv';

export const COLUMNS = {
  REQUEST_ID: 'Request ID',
  RECIPIENT: RECIPIENT_COLUMN,
  REGION: 'Region',
  DATE: 'Date',
  CREATOR: 'Creator',
  ASSIGNED_STAFF: 'Assigned staff',
  GOAL: 'Goal',
  STATE: 'State',
  STATUS: 'Status',
};

/** the status filter's choices: every resolved request, or only those with one outcome */
export const STATUS_FILTER_ALL = 'all';

const STATUS_FILTER_OPTIONS = [
  { value: STATUS_FILTER_ALL, label: 'All' },
  { value: TTA_REQUEST_STATUSES.APPROVED, label: STATUS_LABELS.APPROVED },
  { value: TTA_REQUEST_STATUSES.DECLINED, label: STATUS_LABELS.DECLINED },
];

// "Request ID" is rendered by the table as the first column, so it isn't in `headers`. The
// status is last, where the table freezes it as it scrolls, as on the active table.
const HEADERS = [
  COLUMNS.DATE,
  COLUMNS.CREATOR,
  COLUMNS.ASSIGNED_STAFF,
  COLUMNS.GOAL,
  COLUMNS.STATUS,
];

// across recipients the table has to say which recipient, region and state each request is for
const HEADERS_WITH_RECIPIENT = [
  COLUMNS.RECIPIENT,
  COLUMNS.REGION,
  COLUMNS.DATE,
  COLUMNS.CREATOR,
  COLUMNS.ASSIGNED_STAFF,
  COLUMNS.GOAL,
  COLUMNS.STATE,
  COLUMNS.STATUS,
];

const STRING_SORT_COLUMNS = [COLUMNS.CREATOR, COLUMNS.ASSIGNED_STAFF, COLUMNS.GOAL, COLUMNS.STATUS];

// Region is left off every sort list so it sorts numerically rather than as text
const STRING_SORT_COLUMNS_WITH_RECIPIENT = [
  COLUMNS.RECIPIENT,
  COLUMNS.STATE,
  ...STRING_SORT_COLUMNS,
];

const DATE_SORT_COLUMNS = [COLUMNS.DATE];

const DEFAULT_SORT_CONFIG: WidgetSortConfig = {
  sortBy: COLUMNS.DATE,
  direction: 'desc',
  activePage: 1,
  offset: 0,
};

const statusLabel = (status: string) =>
  status === TTA_REQUEST_STATUSES.DECLINED ? STATUS_LABELS.DECLINED : STATUS_LABELS.APPROVED;

// the date the request reached its outcome: when it was approved, or when it was declined
const resolvedDate = (request: TtaRequestListItem) => {
  const date = request.approvedAt ?? request.declinedAt;
  return date ? moment(date).format(DATE_DISPLAY_FORMAT) : BLANK;
};

/** a resolved request can't be changed, so its id always opens it read only */
const toTableRow = (
  request: TtaRequestListItem,
  viewUrl: (requestId: number) => string,
  showRecipientColumns: boolean
): TtaRequestsTableRow => ({
  id: request.id,
  heading: request.displayId,
  sortKey: request.displayId,
  isUrl: true,
  isInternalLink: true,
  link: viewUrl(request.id),
  data: [
    ...(showRecipientColumns
      ? [recipientCell(request), { title: COLUMNS.REGION, value: String(request.regionId) }]
      : []),
    { title: COLUMNS.DATE, value: resolvedDate(request) },
    { title: COLUMNS.CREATOR, value: request.creator.name },
    {
      title: COLUMNS.ASSIGNED_STAFF,
      value: (request.assignedStaff ?? []).map(({ name }) => name).join(', '),
    },
    // the goal's category, since a goal template's full name is too long for the table
    { title: COLUMNS.GOAL, value: request.goalTemplate?.standard ?? BLANK },
    ...(showRecipientColumns ? [{ title: COLUMNS.STATE, value: stateCodes(request) }] : []),
    { title: COLUMNS.STATUS, value: statusLabel(request.status) },
  ],
});

interface ResolvedTtaRequestsTableProps {
  /** the recipient record this table is being viewed from, if any */
  recipientId?: string | number;
  regionId?: string | number;
  /** adds the recipient and region columns for the all regions page */
  showRecipientColumns?: boolean;
  /** the all regions page's filters, which pick the regions to list */
  filters?: { topic: string; condition: string; query: string | string[] }[];
  /** changing it fetches the requests again, such as once some have been approved */
  refreshKey?: number;
}

const NO_FILTERS = [];

/** the requests that have reached an outcome: approved by their COR, or declined */
export default function ResolvedTtaRequestsTable({
  recipientId,
  regionId,
  showRecipientColumns = false,
  filters = NO_FILTERS,
  refreshKey = 0,
}: ResolvedTtaRequestsTableProps): React.ReactElement {
  const [statusFilter, setStatusFilter] = useState(STATUS_FILTER_ALL);

  // where a request lives depends on whether this table spans regions or one recipient
  const requestRoot = showRecipientColumns
    ? '/tta-requests'
    : `/recipient-tta-records/${recipientId}/region/${regionId}/tta-request`;
  const viewUrl = useCallback(
    (requestId: number) => ttaRequestViewPath(requestId, requestRoot),
    [requestRoot]
  );

  // across recipients the page's filters pick the regions; a recipient's tab is its own
  const fetcher = useCallback(
    (): Promise<TtaRequestListResponse> =>
      showRecipientColumns
        ? getResolvedTtaRequests(filters)
        : getResolvedTtaRequestsByRecipient(regionId, recipientId),
    [filters, recipientId, regionId, showRecipientColumns]
  );

  const { data, loading, error } = useFetch(
    NO_REQUESTS,
    fetcher,
    [filters, recipientId, regionId, showRecipientColumns, refreshKey],
    'Unable to load resolved TTA requests.'
  );

  // every resolved request is already fetched, so the status filter is applied here
  const rows = useMemo(
    () =>
      (data || NO_REQUESTS).rows
        .filter(({ status }) => statusFilter === STATUS_FILTER_ALL || status === statusFilter)
        .map((request) => toTableRow(request, viewUrl, showRecipientColumns)),
    [data, statusFilter, viewUrl, showRecipientColumns]
  );

  const filterId = showRecipientColumns
    ? 'all-resolved-tta-requests-status-filter'
    : 'resolved-tta-requests-status-filter';

  const statusFilterControl = (
    <div className="display-flex flex-align-center flex-gap-1 padding-x-3 padding-bottom-2">
      <Label htmlFor={filterId} className="margin-top-0">
        Status
      </Label>
      <Dropdown
        id={filterId}
        name={filterId}
        className="margin-top-0 width-card"
        value={statusFilter}
        onChange={(event: React.ChangeEvent<HTMLSelectElement>) =>
          setStatusFilter(event.target.value)
        }
      >
        {STATUS_FILTER_OPTIONS.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </Dropdown>
    </div>
  );

  const filteredLabel = STATUS_FILTER_OPTIONS.find(({ value }) => value === statusFilter)?.label;
  const emptyState = (
    <p className="font-serif-md margin-0 padding-10 text-bold text-center">
      {statusFilter === STATUS_FILTER_ALL
        ? 'You have no resolved TTA requests.'
        : `You have no ${filteredLabel?.toLowerCase()} TTA requests.`}
    </p>
  );

  return (
    <TtaRequestsTable
      title="Resolved TTA requests"
      // see the note on the active table about why these keys differ per page
      sortStorageKey={
        showRecipientColumns ? 'all-resolved-tta-requests-table' : 'resolved-tta-requests-table'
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
      emptyState={emptyState}
      stickyLastDataColumn
      headerControls={statusFilterControl}
      paginationResetKey={statusFilter}
    />
  );
}
