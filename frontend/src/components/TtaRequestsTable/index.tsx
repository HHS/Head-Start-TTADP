import { faTimesCircle } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Button, Checkbox } from '@trussworks/react-uswds';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import colors from '../../colors';
import useWidgetPaging from '../../hooks/useWidgetPaging';
import type { WidgetSortConfig } from '../../hooks/useWidgetSorting';
import HorizontalTableWidget from '../../widgets/HorizontalTableWidget';
import WidgetContainer from '../WidgetContainer';
import './TtaRequestsTable.css';

export const PER_PAGE = 10;

/** which rows are selected, by row id */
export type TtaRequestsTableCheckboxes = Record<string | number, boolean>;

export interface TtaRequestsTableMenuItem {
  label: string;
  onClick: () => void;
}

// without row checkboxes there is never a subset to export
const NO_CHECKBOXES: TtaRequestsTableCheckboxes = {};
const NO_MENU_ITEMS: TtaRequestsTableMenuItem[] = [];
const noop = () => {};

export interface TtaRequestsTableCell {
  title: string;
  value: string;
  className?: string;
  isUrl?: boolean;
  isInternalLink?: boolean;
  link?: string;
}

export interface TtaRequestsTableRow {
  id: number;
  heading: string;
  /** the first column is the row heading rather than a cell, so it sorts on this */
  sortKey: string;
  isUrl: boolean;
  isInternalLink: boolean;
  link: string;
  data: TtaRequestsTableCell[];
}

interface TtaRequestsTableProps {
  title: string;
  /** where this table's sort is stashed in session storage */
  sortStorageKey: string;
  exportFileName: string;
  firstHeading: string;
  headers: string[];
  stringSortColumns: string[];
  dateSortColumns: string[];
  defaultSortConfig: WidgetSortConfig;
  rows: TtaRequestsTableRow[];
  /** while the rows are still being fetched */
  loading?: boolean;
  /** shown in place of the table when there is nothing to list */
  emptyState: React.ReactElement;
  /** shown in place of the table when the rows couldn't be fetched */
  error?: string;
  /** freezes the final column against the right edge as the table scrolls */
  stickyLastDataColumn?: boolean;
  /** adds a checkbox to each row, whose selection the table's owner keeps */
  enableCheckboxes?: boolean;
  checkboxes?: TtaRequestsTableCheckboxes;
  setCheckboxes?: React.Dispatch<React.SetStateAction<TtaRequestsTableCheckboxes>>;
  /** the owner's own actions, listed ahead of the export actions */
  extraMenuItems?: TtaRequestsTableMenuItem[];
  /** shown between the title and the table, such as an alert about the selection */
  aboveTable?: React.ReactNode;
  /**
   * controls that change which rows are listed, such as a filter; shown below the title even
   * when no rows are left to list, so the user can change them back
   */
  headerControls?: React.ReactNode;
  paginationResetKey?: string;
}

/**
 * The shell shared by the TTA requests tables: sorting, pagination, the per page
 * select and the actions menu. Each table supplies its own columns and cells.
 */
export default function TtaRequestsTable({
  title,
  sortStorageKey,
  exportFileName,
  firstHeading,
  headers,
  stringSortColumns,
  dateSortColumns,
  defaultSortConfig,
  rows,
  loading = false,
  emptyState,
  error = '',
  stickyLastDataColumn = false,
  enableCheckboxes = false,
  checkboxes = NO_CHECKBOXES,
  setCheckboxes = noop,
  extraMenuItems = NO_MENU_ITEMS,
  aboveTable = null,
  headerControls = null,
  paginationResetKey,
}: TtaRequestsTableProps): React.ReactElement {
  const [tableData, setTableData] = useState<TtaRequestsTableRow[]>(rows);
  const [rowsToDisplay, setRowsToDisplay] = useState<TtaRequestsTableRow[]>([]);
  const [pageSize, setPageSize] = useState<number | 'all'>(PER_PAGE);
  const [resetPagination, setResetPagination] = useState(false);
  const [sortNeeded, setSortNeeded] = useState(true);
  const previousPaginationResetKey = useRef(paginationResetKey);

  const isEmpty = tableData.length === 0;
  // "all" shows everything on a single page, so the page is as long as the table
  const perPage = pageSize === 'all' ? Math.max(tableData.length, 1) : pageSize;

  const { offset, activePage, handlePageChange, requestSort, exportRows, sortConfig } =
    useWidgetPaging(
      headers,
      sortStorageKey,
      defaultSortConfig,
      perPage,
      tableData, // dataToUse
      setTableData,
      resetPagination,
      setResetPagination,
      loading,
      checkboxes,
      firstHeading, // export heading
      setRowsToDisplay,
      stringSortColumns,
      dateSortColumns,
      exportFileName,
      null, // exportDataName
      [firstHeading] // the first column sorts on the row's sortKey, not a cell
    );

  useEffect(() => {
    setTableData(rows);
    setSortNeeded(true);
  }, [rows]);

  useEffect(() => {
    if (previousPaginationResetKey.current !== paginationResetKey) {
      previousPaginationResetKey.current = paginationResetKey;
      setResetPagination(true);
    }
  }, [paginationResetKey]);

  // rows only get sorted on request, so the active sort is applied to new rows here
  useEffect(() => {
    if (!sortNeeded || !tableData.length) {
      return;
    }

    setSortNeeded(false);
    requestSort(sortConfig.sortBy, sortConfig.direction);
  }, [requestSort, sortConfig, sortNeeded, tableData]);

  const handlePerPageChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const nextPageSize =
      event.target.value === 'all' ? 'all' : Number.parseInt(event.target.value, 10);

    if (nextPageSize !== 'all' && (!Number.isInteger(nextPageSize) || nextPageSize < 1)) {
      return;
    }

    setPageSize(nextPageSize);
    setResetPagination(true);
  };

  /*
    The per page select sits below the title, so when it goes away with the table
    the title group needs to supply that bottom padding itself.
  */
  const titleGroupClassNames = `padding-x-3 padding-top-3 position-relative ${isEmpty ? 'padding-bottom-3' : ''}`;

  // the selection can span pages, so the count is of every selected row
  const selectedCount = enableCheckboxes ? Object.values(checkboxes).filter(Boolean).length : 0;
  const anyRowSelected = selectedCount > 0;
  // select all reflects the page being displayed, as the table's own checkbox did
  const pageSelected = rowsToDisplay.length > 0 && rowsToDisplay.every((row) => checkboxes[row.id]);

  const selectPage = (checked: boolean) =>
    setCheckboxes((previous) => ({
      ...previous,
      ...Object.fromEntries(rowsToDisplay.map((row) => [row.id, checked])),
    }));

  const clearSelection = () =>
    setCheckboxes((previous) => Object.fromEntries(Object.keys(previous).map((id) => [id, false])));

  const menuItems = useMemo(
    () =>
      isEmpty
        ? []
        : [
            ...extraMenuItems,
            ...(anyRowSelected
              ? [{ label: 'Export selected rows', onClick: () => exportRows('selected') }]
              : []),
            { label: 'Export table', onClick: () => exportRows('all') },
          ],
    [anyRowSelected, exportRows, extraMenuItems, isEmpty]
  );

  return (
    <WidgetContainer
      title={title}
      className={`ttahub-tta-requests-table maxw-widescreen ${enableCheckboxes ? 'ttahub-tta-requests-table--selectable' : ''}`}
      loading={loading}
      error={error || null}
      showPagingTop={!isEmpty}
      showPagingBottom={!isEmpty}
      currentPage={activePage}
      totalCount={tableData.length}
      offset={offset}
      perPage={perPage}
      handlePageChange={handlePageChange}
      paginationCardTopProps={{
        perPageChange: handlePerPageChange,
        noXofX: true,
        perPageSelectValue: pageSize,
        allOptionValue: 'all',
        hidePagination: true,
        className: 'margin-bottom-2',
      }}
      menuItems={menuItems}
      titleMargin={{ bottom: 1 }}
      titleGroupClassNames={titleGroupClassNames}
    >
      {/* a failed fetch isn't an empty list, so it doesn't claim there's nothing to do */}
      {error ? null : isEmpty ? (
        <>
          {headerControls}
          {emptyState}
        </>
      ) : (
        <>
          {headerControls}
          {enableCheckboxes && (
            <div className="ttahub-tta-requests-table__selection display-flex flex-align-center padding-left-2 padding-right-3 padding-y-2">
              <Checkbox
                id={`${sortStorageKey}-select-all`}
                name={`${sortStorageKey}-select-all`}
                label="Select all"
                checked={pageSelected}
                onChange={(event) => selectPage(event.target.checked)}
              />
              {anyRowSelected && (
                <span className="filter-pill-container smart-hub-border-blue-primary border-2px margin-left-2 radius-pill padding-right-1 padding-left-2 padding-y-05">
                  <span>{selectedCount} selected </span>
                  <Button
                    type="button"
                    className="smart-hub--select-tag__button"
                    unstyled
                    aria-label="deselect all requests"
                    onClick={clearSelection}
                  >
                    <FontAwesomeIcon
                      className="margin-left-1 margin-top-2px filter-pills-cursor"
                      color={colors.ttahubMediumBlue}
                      icon={faTimesCircle}
                    />
                  </Button>
                </span>
              )}
            </div>
          )}
          {aboveTable}
          <HorizontalTableWidget
            headers={headers}
            data={rowsToDisplay}
            firstHeading={firstHeading}
            caption={title}
            enableSorting
            sortConfig={sortConfig}
            requestSort={requestSort}
            showTotalColumn={false}
            stickyLastColumn={false}
            stickyLastDataColumn={stickyLastDataColumn}
            showDashForNullValue
            enableCheckboxes={enableCheckboxes}
            hideHeaderCheckbox={enableCheckboxes}
            checkboxes={checkboxes}
            setCheckboxes={setCheckboxes}
            selectAllIdPrefix={`${sortStorageKey}-`}
          />
        </>
      )}
    </WidgetContainer>
  );
}
