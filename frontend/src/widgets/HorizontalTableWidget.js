/* eslint-disable react/no-array-index-key */

import { Checkbox, Table } from '@trussworks/react-uswds';
import { uniqueId } from 'lodash';
import PropTypes from 'prop-types';
import React, { useEffect, useLayoutEffect, useState } from 'react';
import { parseCheckboxEvent } from '../Constants';
import { toSortKey } from '../hooks/useWidgetSorting';
import './HorizontalTableWidget.scss';
import ContextMenu from '../components/ContextMenu';
import HorizontalTableWidgetCell from './HorizontalTableWidgetCell';

export default function HorizontalTableWidget({
  headers,
  data,
  firstHeading,
  firstHeadingSortKey,
  enableSorting,
  lastHeading,
  sortConfig,
  requestSort,
  enableCheckboxes,
  checkboxes,
  setCheckboxes,
  hideHeaderCheckbox,
  showTotalColumn,
  hideFirstColumnBorder,
  caption,
  footerData,
  selectAllIdPrefix,
  showDashForNullValue,
  stickyFirstColumn,
  stickyLastColumn,
  stickyLastDataColumn,
  firstColumnMaxWidth,
  fullWidth,
  showSpacerColumn,
  anchorColumns,
}) {
  const [menuWidthOffset, setMenuWidthOffset] = useState(110);

  const toCssLength = (value) => {
    if (typeof value === 'number') {
      return `${value}px`;
    }

    return value;
  };

  useLayoutEffect(() => {
    // get first menuContainer
    const menuContainer = document.querySelector('.smart-hub-menu-container');

    if (menuContainer) {
      const { width } = menuContainer.getBoundingClientRect();
      // 12 is an eyeball, since we want it aligned to part of the svg chevron
      const newOffset = width + 12;
      if (newOffset !== menuWidthOffset) {
        setMenuWidthOffset(newOffset);
      }
    }
  }, [menuWidthOffset]);

  // Select all reflects only the rows on the current page, so it stays accurate as the
  // user pages through a selection that spans more than one page.
  const allCheckBoxesChecked = data.length > 0 && data.every((d) => checkboxes[d.id]);

  const getClassNamesFor = (name) =>
    toSortKey(sortConfig.sortBy) === toSortKey(name) ? sortConfig.direction : '';
  const { hiddenSortIndicators } = sortConfig;

  const makeCheckboxes = (itemsArr, checked) =>
    itemsArr.reduce((obj, d) => ({ ...obj, [d.id]: checked }), {});

  const renderSortableColumnHeader = (displayName, key, name, classValues) => {
    const sortKey = name || key;
    const sortClassName = getClassNamesFor(sortKey);
    let fullAriaSort;
    switch (sortClassName) {
      case 'asc':
        fullAriaSort = 'ascending';
        break;
      case 'desc':
        fullAriaSort = 'descending';
        break;
      default:
        fullAriaSort = 'none';
        break;
    }

    return (
      <th
        key={key}
        className={classValues || 'bg-white text-left data-header'}
        scope="col"
        aria-sort={fullAriaSort}
      >
        <button
          type="button"
          tabIndex={0}
          onClick={() => {
            requestSort(sortKey);
          }}
          className={`usa-button usa-button--unstyled sortable ${sortClassName}`}
          aria-label={`${displayName}. Activate to sort ${
            sortClassName === 'asc' ? 'descending' : 'ascending'
          }`}
        >
          {displayName}
        </button>
      </th>
    );
  };

  // Seed rows we haven't seen yet as unchecked, but keep selections made on other pages.
  // Replacing the map here dropped them the moment the page changed, which broke exporting
  // a selection that spans pages. Same cross-page semantics as useCheckboxSelection.
  useEffect(() => {
    setCheckboxes((previous) => {
      const unseen = data.filter((d) => previous[d.id] === undefined);
      if (!unseen.length) {
        return previous;
      }
      return { ...previous, ...makeCheckboxes(unseen, false) };
    });
  }, [data, setCheckboxes]);

  const toggleSelectAll = (event) => {
    const { checked } = parseCheckboxEvent(event);
    // Only touch the current page's rows so selections on other pages survive.
    setCheckboxes({ ...checkboxes, ...makeCheckboxes(data, checked === true) });
  };

  const handleReportSelect = (event) => {
    const { checked, value } = parseCheckboxEvent(event);
    setCheckboxes({ ...checkboxes, [value]: checked === true });
  };

  const hasActionsColumn = data.some((r) => r.actions);
  const canStickyLastDataColumn = stickyLastDataColumn && !hasActionsColumn && !showTotalColumn;
  const horizontalTableStyle = {
    '--smarthub-horizontal-table-footer-first-column-left': enableCheckboxes ? '44px' : '0px',
    ...(anchorColumns && firstColumnMaxWidth
      ? {
          '--smarthub-horizontal-table-first-column-max-width': toCssLength(firstColumnMaxWidth),
          '--smarthub-horizontal-table-first-column-width': toCssLength(firstColumnMaxWidth),
        }
      : {}),
  };
  const firstFooterDataIndex = enableCheckboxes ? 1 : 0;

  const Header = ({ header, sortingEnabled, className }) => {
    let displayName = header;
    // only an explicit name overrides the sort key; otherwise it comes from the display name
    let name = null;

    if (header.displayName) {
      displayName = header.displayName;
    }

    if (header.name) {
      name = header.name;
    }

    const key = toSortKey(displayName);

    if (sortingEnabled) {
      return renderSortableColumnHeader(displayName, key, name, className);
    }

    return (
      <th key={key} scope="col" className={`text-left data-header ${className}`.trim()}>
        <span className="usa-sr-only">{name || displayName}</span>
        <span aria-hidden="true">{displayName}</span>
      </th>
    );
  };

  Header.propTypes = {
    sortingEnabled: PropTypes.bool.isRequired,
    header: PropTypes.oneOfType([
      PropTypes.string,
      PropTypes.shape({
        displayName: PropTypes.string,
        name: PropTypes.string,
      }),
    ]).isRequired,
    className: PropTypes.string,
  };

  Header.defaultProps = {
    className: '',
  };

  const getStickyLastDataColumnClass = (isLastDataColumn) =>
    canStickyLastDataColumn && isLastDataColumn
      ? 'smarthub-horizontal-table-sticky-last-data-column'
      : '';

  const firstHeadingClasses = () => {
    const classes = [
      'smarthub-horizontal-table-first-column',
      'smarthub-horizontal-table-first-column-border',
    ];

    if (!enableSorting) {
      classes.push('data-header');
    }

    if (enableCheckboxes) {
      classes.push('left-with-checkbox');
    } else {
      classes.push('left-0');
    }

    if (stickyFirstColumn) {
      classes.push('smarthub-horizontal-table--sticky-first-column');
    }

    if (stickyFirstColumn && enableCheckboxes) {
      classes.push('smarthub-horizontal-table--sticky-first-column-checkboxes-enabled');
    }

    return classes.join(' ');
  };

  const containerClassNames = [
    'smarthub-horizontal-table-widget',
    'usa-table-container--scrollable',
    'margin-top-0',
    'margin-bottom-0',
  ];

  if (anchorColumns) {
    containerClassNames.push('smarthub-horizontal-table-widget--anchored-columns');
  }

  return (
    <div className={containerClassNames.join(' ')} style={horizontalTableStyle}>
      <Table stackedStyle="default" fullWidth={fullWidth} striped bordered={false}>
        <caption className="usa-sr-only">{caption}</caption>
        <thead>
          <tr className="bg-white border-bottom-0 text-bold">
            {enableCheckboxes && (
              <th className="width-8 checkbox-column">
                {/* a table with its own select all control above it leaves this cell empty */}
                {!hideHeaderCheckbox && (
                  <Checkbox
                    id={`${selectAllIdPrefix}check-all-checkboxes`}
                    name="check-all-checkboxes"
                    label=""
                    onChange={toggleSelectAll}
                    checked={allCheckBoxesChecked}
                    aria-label="Select or de-select all"
                  />
                )}
              </th>
            )}
            {enableSorting ? (
              renderSortableColumnHeader(
                firstHeading,
                toSortKey(firstHeading),
                firstHeadingSortKey,
                firstHeadingClasses()
              )
            ) : (
              <th className={firstHeadingClasses()}>{firstHeading}</th>
            )}
            {headers.map((h, index) => (
              <Header
                header={h}
                key={`header-${uniqueId()}`}
                sortingEnabled={
                  enableSorting && !hiddenSortIndicators?.includes(h.displayName || h)
                }
                className={getStickyLastDataColumnClass(index === headers.length - 1)}
              />
            ))}
            {hasActionsColumn && (
              <th
                scope="col"
                aria-label="context menu"
                className={`${stickyLastColumn ? 'smarthub-horizontal-table-last-column' : ''} fixed-th`}
              >
                Actions
              </th>
            )}
            {showTotalColumn &&
              (() => {
                const totalColumnStickyClass =
                  stickyLastColumn && !hasActionsColumn
                    ? 'smarthub-horizontal-table-last-column'
                    : '';
                return enableSorting ? (
                  renderSortableColumnHeader(
                    lastHeading,
                    toSortKey(lastHeading),
                    'total',
                    `${totalColumnStickyClass} border-bottom-0 bg-white position-0`.trim()
                  )
                ) : (
                  <th
                    className={`${totalColumnStickyClass} border-bottom-0 bg-white position-0 data-header`.trim()}
                  >
                    {lastHeading}
                  </th>
                );
              })()}
            {showSpacerColumn && (
              <th scope="col" className="smarthub-horizontal-table-spacer-column fixed-th" />
            )}
          </tr>
        </thead>
        <tbody>
          {data.map((r, index) => {
            const visibleData = (r.data || []).filter((d) => !d.hidden);
            return (
              <tr
                className="bg-white border-bottom-0 text-bold"
                key={`horizontal_table_row_${index}`}
              >
                {enableCheckboxes && (
                  <td className="width-8 checkbox-column" data-label="Select report">
                    <Checkbox
                      id={r.id}
                      label=""
                      value={r.id}
                      checked={checkboxes[r.id] || false}
                      onChange={handleReportSelect}
                      aria-label={(() => `Select ${r.title || r.heading}`)()}
                    />
                  </td>
                )}
                <HorizontalTableWidgetCell
                  data={r}
                  showDashForNullValue={showDashForNullValue}
                  isFirstColumn
                  enableCheckboxes={enableCheckboxes}
                  hideFirstColumnBorder={hideFirstColumnBorder}
                  stickyFirstColumn={stickyFirstColumn}
                />
                {visibleData.map((d, cellIndex) => {
                  const isLastDataCell = cellIndex === visibleData.length - 1;
                  // eslint-disable-next-line max-len
                  const isStickyTotal =
                    stickyLastColumn && showTotalColumn && isLastDataCell && !hasActionsColumn;
                  return (
                    <HorizontalTableWidgetCell
                      key={`horizontal_table_cell_${cellIndex}`}
                      data={{ ...d, title: d.title }}
                      showDashForNullValue={showDashForNullValue}
                      isSticky={isStickyTotal}
                      className={[
                        isStickyTotal
                          ? 'smarthub-horizontal-table-last-column'
                          : getStickyLastDataColumnClass(isLastDataCell),
                        d.className,
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    />
                  );
                })}
                {r.actions && r.actions.length ? (
                  <td
                    data-label={`Row actions for ${r.title || r.heading}`}
                    key={`horizontal_table_row_actions_${index}`}
                    className={`
                        ${stickyLastColumn ? 'smarthub-horizontal-table-last-column' : ''}
                        text-overflow-ellipsis
                        ${enableCheckboxes ? 'left-with-checkbox' : 'left-0'}
                      `.trim()}
                  >
                    <ContextMenu
                      fixed
                      left
                      label={`Actions for ${r.title || r.heading}`}
                      menuItems={r.actions}
                      menuWidthOffset={menuWidthOffset}
                    />
                  </td>
                ) : hasActionsColumn ? (
                  // a row without actions still fills the column, so the row lines up with it
                  <td
                    aria-hidden="true"
                    key={`horizontal_table_row_actions_${index}`}
                    className={stickyLastColumn ? 'smarthub-horizontal-table-last-column' : ''}
                  />
                ) : null}
                {showSpacerColumn && (
                  <td aria-hidden="true" className="smarthub-horizontal-table-spacer-column" />
                )}
              </tr>
            );
          })}
        </tbody>
        {footerData && (
          <tfoot>
            <tr>
              {footerData.map((f, index) => {
                const isLastFooterCell = index === footerData.length - 1;
                const isStickyTotal =
                  stickyLastColumn && showTotalColumn && isLastFooterCell && !hasActionsColumn;
                const footerCellClassNames = [];

                if (isStickyTotal) {
                  footerCellClassNames.push('smarthub-horizontal-table-last-column');
                } else {
                  const stickyClass = getStickyLastDataColumnClass(isLastFooterCell);
                  if (stickyClass) {
                    footerCellClassNames.push(stickyClass);
                  }
                }

                if (enableCheckboxes && index === 0) {
                  footerCellClassNames.push('smarthub-horizontal-table-footer-checkbox-column');
                }

                if (stickyFirstColumn && index === firstFooterDataIndex) {
                  footerCellClassNames.push('smarthub-horizontal-table-footer-first-column');
                }

                return (
                  <td
                    key={`horizontal_table_footer_${index}`}
                    className={footerCellClassNames.join(' ').trim()}
                  >
                    {f}
                  </td>
                );
              })}
              {showSpacerColumn && (
                <td aria-hidden="true" className="smarthub-horizontal-table-spacer-column" />
              )}
            </tr>
          </tfoot>
        )}
      </Table>
    </div>
  );
}

HorizontalTableWidget.propTypes = {
  headers: PropTypes.arrayOf(
    PropTypes.oneOfType([
      PropTypes.string,
      PropTypes.shape({
        displayName: PropTypes.string,
        name: PropTypes.string,
      }),
    ])
  ).isRequired,
  data: PropTypes.oneOfType([
    PropTypes.arrayOf(
      PropTypes.shape({
        name: PropTypes.string,
        count: PropTypes.number,
        label: PropTypes.string,
        actions: PropTypes.arrayOf(
          PropTypes.shape({
            label: PropTypes.string,
            onClick: PropTypes.func,
          })
        ),
      })
    ),
    PropTypes.shape({}),
  ]),
  firstHeading: PropTypes.string.isRequired,
  firstHeadingSortKey: PropTypes.string,
  selectAllIdPrefix: PropTypes.string,
  lastHeading: PropTypes.string,
  sortConfig: PropTypes.shape({
    sortBy: PropTypes.string,
    direction: PropTypes.string,
    activePage: PropTypes.number,
    offset: PropTypes.number,
    hiddenSortIndicators: PropTypes.arrayOf(PropTypes.string),
  }),
  requestSort: PropTypes.func,
  enableSorting: PropTypes.bool,
  enableCheckboxes: PropTypes.bool,
  checkboxes: PropTypes.shape({}),
  setCheckboxes: PropTypes.func,
  hideHeaderCheckbox: PropTypes.bool,
  showTotalColumn: PropTypes.bool,
  hideFirstColumnBorder: PropTypes.bool,
  caption: PropTypes.string,
  footerData: PropTypes.oneOfType([PropTypes.bool, PropTypes.arrayOf(PropTypes.string)]),
  showDashForNullValue: PropTypes.bool,
  stickyFirstColumn: PropTypes.bool,
  stickyLastColumn: PropTypes.bool,
  stickyLastDataColumn: PropTypes.bool,
  firstColumnMaxWidth: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  fullWidth: PropTypes.bool,
  showSpacerColumn: PropTypes.bool,
  anchorColumns: PropTypes.bool,
};

HorizontalTableWidget.defaultProps = {
  footerData: false,
  firstHeadingSortKey: null,
  data: [],
  lastHeading: 'Total',
  sortConfig: {
    sortBy: '',
    direction: 'asc',
    activePage: 1,
    offset: 0,
  },
  requestSort: () => {},
  enableSorting: false,
  enableCheckboxes: false,
  checkboxes: {},
  setCheckboxes: () => {},
  hideHeaderCheckbox: false,
  showTotalColumn: true,
  hideFirstColumnBorder: false,
  caption: '',
  selectAllIdPrefix: null,
  showDashForNullValue: false,
  stickyFirstColumn: true,
  stickyLastColumn: true,
  stickyLastDataColumn: false,
  firstColumnMaxWidth: null,
  fullWidth: true,
  showSpacerColumn: false,
  anchorColumns: false,
};
