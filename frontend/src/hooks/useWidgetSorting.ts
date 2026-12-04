import { DECIMAL_BASE } from '@ttahub/common';
import { type Dispatch, type SetStateAction, useCallback } from 'react';
import useSessionSort, { type SessionSortConfig, type SortDirection } from './useSessionSort';

export type { SessionSortConfig, SortDirection };

/** The sort state these widgets keep, in session storage and in the table headers. */
export type WidgetSortConfig = SessionSortConfig;

/** A cell in a row shaped the way `HorizontalTableWidget` expects. */
export interface WidgetSortableCell {
  title: string;
  sortKey?: string;
  value: string | number;
}

/**
 * Rows come in two shapes: flat objects keyed by column name, or rows carrying a
 * `data` array of cells. Both are sorted by the column display name.
 */
export interface WidgetSortableRow {
  data?: WidgetSortableCell[];
  sortKey?: string | number;
  // rows are keyed by whatever their columns are called
  [key: string]: any;
}

export interface UseWidgetSorting<R extends WidgetSortableRow = WidgetSortableRow> {
  requestSort: (sortBy: string, passedDirection?: SortDirection | null) => void;
  sortRows: (rows: R[], sortBy: string, direction: SortDirection) => R[];
  sortConfig: WidgetSortConfig;
  setSortConfig: Dispatch<SetStateAction<WidgetSortConfig>>;
}

/**
 * Canonical sort key for a column: whitespace (including the non-breaking space some
 * headings use) becomes "_". `HorizontalTableWidget` sends keys in this form, and the
 * comparisons here run both sides through it so columns declared either way still match.
 */
export const toSortKey = (value: string | number | null | undefined): string =>
  String(value ?? '').replace(/\s+/g, '_');

const sortKeysMatch = (
  a: string | number | null | undefined,
  b: string | number | null | undefined
) => toSortKey(a) === toSortKey(b);

const findCell = (row: WidgetSortableRow, sortBy: string) =>
  row.data?.find((tp) => sortKeysMatch(tp.sortKey || tp.title, sortBy));

const getRowValue = (row: WidgetSortableRow, sortBy: string) => {
  if (sortBy in row) {
    return row[sortBy];
  }
  const key = Object.keys(row).find((k) => sortKeysMatch(k, sortBy));
  return key === undefined ? undefined : row[key];
};

/**
 * Value to sort a row by. Rows with a `data` array are read from the matching cell, and
 * fall back to a row level field (such as `name`, which backs the first column) when no
 * cell matches.
 */
const getSortValue = (row: WidgetSortableRow, sortBy: string) => {
  const cell = findCell(row, sortBy);
  if (cell) {
    return cell.value;
  }
  return getRowValue(row, sortBy);
};

export const parseValue = <T>(value: T): T | number => {
  const noCommasValue = String(value).replaceAll(',', '');
  const parsedValue = parseInt(noCommasValue, DECIMAL_BASE);
  if (Number.isNaN(parsedValue)) {
    return value;
  }
  return parsedValue;
};

export default function useWidgetSorting<R extends WidgetSortableRow>(
  localStorageKey: string,
  defaultSortConfig: WidgetSortConfig,
  dataToUse: R[],
  setDataToUse: (data: R[]) => void,
  stringColumns: string[] = [],
  dateColumns: string[] = [],
  keyColumns: string[] = []
): UseWidgetSorting<R> {
  const [sortConfig, setSortConfig] = useSessionSort<WidgetSortConfig>(
    defaultSortConfig,
    localStorageKey
  );

  /**
   * Sorts rows by a column without touching state. Widgets use it to keep rows that
   * arrive later (after a filter change or on page load) in the current sort order.
   */
  const sortRows = useCallback(
    (rows: R[], sortBy: string, direction: SortDirection): R[] => {
      // make a lookup object with our columns and their types.
      const sorts: Record<string, 'string' | 'date' | 'key'> = {
        ...stringColumns.reduce((acc, sc) => ({ ...acc, [toSortKey(sc)]: 'string' }), {}),
        ...dateColumns.reduce((acc, dc) => ({ ...acc, [toSortKey(dc)]: 'date' }), {}),
        ...keyColumns.reduce((acc, kc) => ({ ...acc, [toSortKey(kc)]: 'key' }), {}),
      };

      // default is "value", otherwise use the key from the lookup
      const sortingBy = sorts[toSortKey(sortBy)] || 'value';
      let valuesToSort: (R & { sortBy: string | number | Date })[];
      switch (sortingBy) {
        case 'string':
          valuesToSort = rows.map((t) => ({
            ...t,
            sortBy: String(getSortValue(t, sortBy) ?? '').toLowerCase(),
          }));
          break;
        case 'date':
          valuesToSort = rows.map((t) => ({
            ...t,
            sortBy: new Date(getSortValue(t, sortBy)),
          }));
          break;
        case 'key':
          valuesToSort = rows.map((t) => ({
            ...t,
            sortBy: t.sortKey,
          }));
          break;
        default:
          valuesToSort = rows.map((t) => ({
            ...t,
            sortBy: parseValue(getSortValue(t, sortBy)),
          }));
          break;
      }

      // Value sort.
      const sortValueA = direction === 'asc' ? 1 : -1;
      const sortValueB = direction === 'asc' ? -1 : 1;
      valuesToSort.sort((a, b) => {
        const valueA = sortingBy === 'string' ? a.sortBy.toString().toLowerCase() : a.sortBy;
        const valueB = sortingBy === 'string' ? b.sortBy.toString().toLowerCase() : b.sortBy;

        if (valueA > valueB) {
          return sortValueA;
        }
        if (valueB > valueA) {
          return sortValueB;
        }

        return 0;
      });
      return valuesToSort;
    },
    [dateColumns, keyColumns, stringColumns]
  );

  const requestSort = useCallback(
    (sortBy: string, passedDirection: SortDirection | null = null) => {
      // Get sort direction.
      let direction: SortDirection = 'asc';
      // If we have a passed direction this means that we are sorting via a dropdown and not arrow.
      if (passedDirection) {
        // If the direction is passed, use it.
        direction = passedDirection;
      } else if (
        sortConfig &&
        sortKeysMatch(sortConfig.sortBy, sortBy) &&
        sortConfig.direction === 'asc'
      ) {
        direction = 'desc';
      }

      setDataToUse(sortRows(dataToUse, sortBy, direction));
      setSortConfig({ sortBy, direction, activePage: 1 });
    },
    [dataToUse, setDataToUse, setSortConfig, sortConfig, sortRows]
  );

  return {
    requestSort,
    sortRows,
    sortConfig,
    setSortConfig,
  };
}
