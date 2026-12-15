import { Table } from '@trussworks/react-uswds';
import React from 'react';
import ColumnHeader from '../../../../components/ActivityReportsTable/ColumnHeader';
import PaginationCard from '../../../../components/PaginationCard';
import type { FeedbackResponseRow, FeedbackResponseSort, FeedbackResponseSortBy } from '../types';
import { formatRegion, formatResponse, formatSubmittedDate } from '../utils';

interface ResponsesTableProps {
  rows: FeedbackResponseRow[];
  total: number;
  sort: FeedbackResponseSort;
  onSort: (sortBy: FeedbackResponseSortBy) => void;
  currentPage: number;
  perPage: number;
  onPageChange: (page: number) => void;
}

const SORTABLE_COLUMNS: { name: FeedbackResponseSortBy; displayName: string }[] = [
  { name: 'submittedAt', displayName: 'Submitted' },
  { name: 'regionId', displayName: 'Region' },
];

export default function ResponsesTable({
  rows,
  total,
  sort,
  onSort,
  currentPage,
  perPage,
  onPageChange,
}: ResponsesTableProps) {
  const header = (name: FeedbackResponseSortBy, displayName: string) => (
    <ColumnHeader
      key={name}
      name={name}
      displayName={displayName}
      sortBy={sort.sortBy}
      sortDirection={sort.sortDir}
      onUpdateSort={onSort}
    />
  );

  return (
    <section aria-label="Feedback survey responses" className="feedback-surveys__page-break">
      <h2 className="margin-top-0">Responses</h2>
      <div className="margin-bottom-2 no-print">
        <PaginationCard
          currentPage={currentPage}
          totalCount={total}
          offset={(currentPage - 1) * perPage}
          perPage={perPage}
          handlePageChange={onPageChange}
          accessibleLandmarkName="Feedback survey responses pagination"
        />
      </div>
      <Table
        fullWidth
        striped
        stackedStyle="default"
        className="usa-table--borderless feedback-surveys__responses-table"
      >
        <thead>
          <tr>
            {SORTABLE_COLUMNS.map(({ name, displayName }) => header(name, displayName))}
            <th scope="col">User roles</th>
            {header('pageId', 'Page')}
            <th scope="col">Question</th>
            {header('response', 'Response')}
            <th scope="col">Comment</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td data-label="Submitted">{formatSubmittedDate(row.submittedAt)}</td>
              <td data-label="Region">{formatRegion(row.regionId)}</td>
              <td data-label="User roles">{row.userRoles?.length ? row.userRoles.join(', ') : '--'}</td>
              <td data-label="Page">{row.pageId}</td>
              <td data-label="Question">{row.question?.questionText || '--'}</td>
              <td data-label="Response">{formatResponse(row.response)}</td>
              <td data-label="Comment">{row.comment || '--'}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </section>
  );
}
