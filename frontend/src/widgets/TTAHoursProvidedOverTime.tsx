import { startCase } from 'lodash';
import moment from 'moment';
import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import ContentFromFeedByTag from '../components/ContentFromFeedByTag';
import Drawer from '../components/Drawer';
import DrawerTriggerButton from '../components/DrawerTriggerButton';
import NoResultsFound from '../components/NoResultsFound';
import TextTrim from '../components/TextTrim';
import WidgetContainer from '../components/WidgetContainer';
import WidgetContainerSubtitle from '../components/WidgetContainer/WidgetContainerSubtitle';
import fetchWidget from '../fetchers/Widgets';
import useFetch from '../hooks/useFetch';
import useMediaCapture from '../hooks/useMediaCapture';
import useWidgetExport from '../hooks/useWidgetExport';
import useWidgetMenuItems from '../hooks/useWidgetMenuItems';
import { toSortKey } from '../hooks/useWidgetSorting';
import { filtersToQueryString } from '../utils';
import { COLOR_SCALE as SHARED_COLOR_SCALE } from './FindingCategoryHotspotUtils';
import HorizontalTableWidget from './HorizontalTableWidget';
import './TTAHoursProvidedOverTime.css';

const COLOR_SCALE = SHARED_COLOR_SCALE.map((color, index) =>
  index === 3 ? { ...color, textColor: SHARED_COLOR_SCALE[0].textColor } : color
);

const TITLE = 'TTA hours provided over time';
const ROWS_PER_PAGE = 10;
const TABLE_HEADERS = [
  'TTA duration (hours)',
  'Goals',
  'Delivery method',
  'Activity Reports',
  'Training Report sessions',
];
type Filter = { topic: string; condition: string; query: string | number | string[] };
type HoursRow = {
  startDate: string;
  duration: number;
  hasMonitoringGoal?: boolean;
  goals: string[];
  deliveryMethods: string[];
  activityReports: { id: number; displayId: string }[];
  trainingReportSessions: {
    id: number;
    eventId: number;
    eventDisplayId: string;
    sessionName: string;
  }[];
};
// Inclusive YYYY-MM-DD bounds; null means unbounded on that side.
type Interval = { start: string | null; end: string | null };

const ISO_DATE = 'YYYY-MM-DD';

function parseFilterDate(value: string) {
  const date = moment(
    value.trim(),
    ['YYYY/MM/DD', ISO_DATE, 'YYYY/M/D', 'YYYY-M-D', 'MM/DD/YYYY', 'M/D/YYYY'],
    true
  );
  return date.isValid() ? date.format(ISO_DATE) : null;
}

function filterInterval(condition: string, query: string): Interval | null {
  // These one-sided conditions are separate from the start/end date-range query format.
  if (condition === 'is on or after') {
    const start = parseFilterDate(query);
    return start ? { start, end: null } : null;
  }
  if (condition === 'is on or before') {
    const end = parseFilterDate(query);
    return end ? { start: null, end } : null;
  }
  const candidates: Interval[] = [];
  for (let index = 1; index < query.length; index += 1) {
    if (query[index] === '-') {
      const start = parseFilterDate(query.slice(0, index));
      const end = parseFilterDate(query.slice(index + 1));
      if (start && end && start <= end) candidates.push({ start, end });
    }
  }
  return candidates.length === 1 ? candidates[0] : null;
}

function intersect(a: Interval, b: Interval): Interval | null {
  const start = a.start && b.start ? (a.start > b.start ? a.start : b.start) : a.start || b.start;
  const end = a.end && b.end ? (a.end < b.end ? a.end : b.end) : a.end || b.end;
  return start && end && start > end ? null : { start, end };
}

function selectedIntervals(filters: Filter[]): Interval[] {
  // Values sharing a condition are ORed by the start-date scopes; distinct conditions are ANDed.
  const byCondition = new Map<string, Interval[]>();
  filters
    .filter((filter) => filter.topic === 'startDate')
    .forEach((filter) => {
      const queries = Array.isArray(filter.query) ? filter.query : [filter.query];
      const intervals = queries
        .map((query) =>
          typeof query === 'string' ? filterInterval(filter.condition, query) : null
        )
        .filter((interval): interval is Interval => interval !== null);
      if (!intervals.length) return;
      byCondition.set(filter.condition, [
        ...(byCondition.get(filter.condition) || []),
        ...intervals,
      ]);
    });

  return [...byCondition.values()].reduce<Interval[]>(
    (selected, group) =>
      selected
        .flatMap((a) => group.map((b) => intersect(a, b)))
        .filter((interval): interval is Interval => interval !== null),
    [{ start: null, end: null }]
  );
}

function inIntervals(date: string, intervals: Interval[]) {
  return intervals.some(
    (interval) =>
      (!interval.start || date >= interval.start) && (!interval.end || date <= interval.end)
  );
}

function dateRange(intervals: Interval[], hours: HoursRow[]) {
  // Use selected event dates to fill in any bounds not explicitly provided by filters.
  const dates = hours
    .map((row) => row.startDate)
    .filter((date) => moment(date, ISO_DATE, true).isValid() && inIntervals(date, intervals))
    .sort();

  const bound = (values: (string | null)[], fallback: string | undefined, pick: 'min' | 'max') => {
    const hasUnbounded = values.includes(null);
    // With no selected event dates, an unbounded side cannot determine which weeks to display.
    if (hasUnbounded && !fallback) return null;
    const candidates = values.filter((value): value is string => value !== null);
    if (hasUnbounded && fallback) candidates.push(fallback);
    if (!candidates.length) return null;
    candidates.sort();
    return pick === 'min' ? candidates[0] : candidates[candidates.length - 1];
  };

  const start = bound(
    intervals.map((interval) => interval.start),
    dates[0],
    'min'
  );
  const end = bound(
    intervals.map((interval) => interval.end),
    dates[dates.length - 1],
    'max'
  );
  if (!start || !end) return null;
  return { start: moment(start, ISO_DATE), end: moment(end, ISO_DATE) };
}

function monthsInRange(range: ReturnType<typeof dateRange>) {
  if (!range) return [];
  const start = range.start.clone().startOf('month');
  const count = range.end.clone().startOf('month').diff(start, 'months') + 1;
  if (count < 1) return [];
  return Array.from({ length: count }, (_, index) => start.clone().add(index, 'months'));
}

function colorLevel(value: number) {
  if (value <= 0) return 0;
  if (value <= 3) return 1;
  if (value <= 6) return 2;
  if (value <= 9) return 3;
  if (value <= 12) return 4;
  return 5;
}

function weekCell(
  week: number,
  month: moment.Moment,
  intervals: Interval[],
  data: { hours: HoursRow[] }
) {
  const first = month.clone().date((week - 1) * 7 + 1);
  const last = week === 5 ? month.clone().endOf('month') : first.clone().add(6, 'days');
  const cell = { start: first.format(ISO_DATE), end: last.format(ISO_DATE) };
  // Clip the cell to the selected intervals so gaps between them stay excluded.
  const ranges = intervals
    .map((interval) => intersect(interval, cell))
    .filter((range): range is { start: string; end: string } => range !== null);
  const matching = data.hours.filter((row: HoursRow) =>
    ranges.some((range) => row.startDate >= range.start && row.startDate <= range.end)
  );
  const hours = matching.reduce((sum: number, row: HoursRow) => sum + Number(row.duration), 0);
  return {
    month,
    hours,
    hasHours: matching.length > 0,
    monitoringGoal: matching.some((row) => row.hasMonitoringGoal),
  };
}

export default function TTAHoursProvidedOverTime({ filters }: { filters: Filter[] }) {
  const [showTable, setShowTable] = useState(false);
  const [activePage, setActivePage] = useState(1);
  const [sortConfig, setSortConfig] = useState<{
    sortBy: string;
    direction: 'asc' | 'desc';
  }>({ sortBy: toSortKey('Start date'), direction: 'asc' });
  const drawerRef = useRef(null);
  const chartRef = useRef(null);
  const widgetRef = useRef<HTMLDivElement>(null);
  const scrollOnPageChange = useRef(false);
  const capture = useMediaCapture(chartRef, TITLE);
  const widgetFilters = filters.filter((filter) => filter.topic !== 'startDate');
  const query = filtersToQueryString(widgetFilters);
  const { data, loading, error } = useFetch(
    { hours: [] as HoursRow[] },
    async () => ({ hours: await fetchWidget('ttaHoursProvidedOverTime', query) }),
    [query],
    'Unable to load TTA hours provided over time'
  );
  const intervals = selectedIntervals(filters);
  const hasHours = data.hours.some(
    (row) => moment(row.startDate, ISO_DATE, true).isValid() && inIntervals(row.startDate, intervals)
  );
  const range = dateRange(intervals, data.hours);
  const months = monthsInRange(range);
  const filterKey = JSON.stringify(filters);
  useEffect(() => {
    setActivePage(1);
  }, [data, filterKey]);
  useEffect(() => {
    if (scrollOnPageChange.current) {
      const heading = widgetRef.current?.querySelector('.tta-hours-widget h2');
      if (heading) {
        heading.scrollIntoView({ block: 'start' });
        const header = document.querySelector('.smart-hub-header');
        const tabs = document
          .querySelector('nav[aria-label="Recipient tabs"]')
          ?.closest('.ttahub-tabs-nav');
        const offset = Math.max(
          0,
          header?.getBoundingClientRect().bottom || 0,
          tabs?.getBoundingClientRect().bottom || 0
        );
        window.scrollBy({ top: -offset - 16 });
      }
      scrollOnPageChange.current = false;
    }
  }, [activePage]);

  const tableData = data.hours
    .filter((row) =>
      moment(row.startDate, ISO_DATE, true).isValid() && inIntervals(row.startDate, intervals)
    )
    .map((row) => {
      const sessionLabels = row.trainingReportSessions.map((session) =>
        session.sessionName
          ? `${session.eventDisplayId}: ${session.sessionName}`
          : session.eventDisplayId
      );
      const cells = [
        { title: TABLE_HEADERS[0], value: Number(row.duration).toFixed(1) },
        { title: TABLE_HEADERS[1], value: row.goals.join('; ') },
        { title: TABLE_HEADERS[2], value: row.deliveryMethods.map(startCase).join('; ') },
        {
          title: TABLE_HEADERS[3],
          value: row.activityReports.map((report) => report.displayId).join('; '),
        },
        {
          title: TABLE_HEADERS[4],
          value: sessionLabels.join('; '),
        },
      ];
      const tooltipKey = `${row.startDate}-${activePage}-${sortConfig.sortBy}-${sortConfig.direction}`;
      return {
        id: `tta-hours-${row.startDate}`,
        startDate: row.startDate,
        duration: Number(row.duration),
        sessionDisplayIds: row.trainingReportSessions.map((session) => session.eventDisplayId).join('; '),
        heading: moment(row.startDate, ISO_DATE).format('MM/DD/YYYY'),
        title: moment(row.startDate, ISO_DATE).format('MM/DD/YYYY'),
        data: cells,
        displayData: [
          cells[0],
          {
            ...cells[1],
            value: row.goals.map((goal) => <TextTrim key={`${tooltipKey}-${goal}`} text={goal} />),
          },
          {
            ...cells[2],
            value: cells[2].value ? <TextTrim key={tooltipKey} text={cells[2].value} /> : null,
          },
          {
            ...cells[3],
            value: row.activityReports.map((report) => (
              <div key={report.id}>
                <Link to={`/activity-reports/view/${report.id}`}>{report.displayId}</Link>
              </div>
            )),
          },
          {
            ...cells[4],
            value: row.trainingReportSessions.map((session) => (
              <div key={session.id}>
                <Link
                  to={`/training-report/view/${session.eventDisplayId}`}
                >
                  {session.eventDisplayId}
                </Link>
              </div>
            )),
          },
        ],
      };
    })
    .sort((a, b) => {
      const value = (row: typeof a) => {
        if (sortConfig.sortBy === toSortKey('Start date')) return row.startDate;
        if (sortConfig.sortBy === toSortKey(TABLE_HEADERS[0])) return row.duration;
        if (sortConfig.sortBy === toSortKey(TABLE_HEADERS[4])) return row.sessionDisplayIds;
        return row.data.find((cell) => toSortKey(cell.title) === sortConfig.sortBy)?.value || '';
      };
      const aValue = value(a);
      const bValue = value(b);
      const comparison = typeof aValue === 'number' && typeof bValue === 'number'
        ? aValue - bValue
        : String(aValue).localeCompare(String(bValue), undefined, { sensitivity: 'base' });
      return sortConfig.direction === 'asc' ? comparison : -comparison;
    });
  const requestSort = (sortBy: string) => {
    setSortConfig((previous) => ({
      sortBy,
      direction: previous.sortBy === sortBy && previous.direction === 'asc' ? 'desc' : 'asc',
    }));
    setActivePage(1);
  };
  const offset = (activePage - 1) * ROWS_PER_PAGE;
  const { exportRows } = useWidgetExport(tableData, TABLE_HEADERS, {}, 'Start date', TITLE);
  const menuItems = useWidgetMenuItems(showTable, setShowTable, capture, {}, exportRows);

  return (
    <div ref={widgetRef}>
      <Drawer title={TITLE} triggerRef={drawerRef}>
        <ContentFromFeedByTag tagName="ttahub-tta-hours-heatmap" />
      </Drawer>
      <WidgetContainer
        className="tta-hours-widget position-relative z-0"
        title={TITLE}
        subtitle={
          <div className="margin-bottom-3">
            <WidgetContainerSubtitle>
              Number of hours spent on TTA activity for a given date, based on AR start date or TR
              session start date
            </WidgetContainerSubtitle>
            <div className="margin-top-1">
              <DrawerTriggerButton drawerTriggerRef={drawerRef}>
                About this data
              </DrawerTriggerButton>
            </div>
          </div>
        }
        loading={loading}
        error={error}
        menuItems={menuItems}
        showPagingBottom={showTable && !loading && !error && hasHours}
        currentPage={activePage}
        totalCount={tableData.length}
        offset={offset}
        perPage={ROWS_PER_PAGE}
        handlePageChange={(page: number) => {
          if (page !== activePage) {
            scrollOnPageChange.current = true;
            setActivePage(page);
          }
        }}
      >
        {error || loading ? null : !hasHours ? (
          <NoResultsFound />
        ) : showTable ? (
          <HorizontalTableWidget
            headers={TABLE_HEADERS}
            data={tableData.slice(offset, offset + ROWS_PER_PAGE).map((row) => ({
              ...row,
              data: row.displayData,
            }))}
            caption={TITLE}
            firstHeading="Start date"
            enableSorting
            sortConfig={sortConfig}
            requestSort={requestSort}
            showTotalColumn={false}
            hideFirstColumnBorder
          />
        ) : (
          <div ref={chartRef} className="tta-hours-chart padding-3">
            <div>
              <div className="display-flex flex-align-center flex-justify-center flex-wrap flex-gap-05 margin-bottom-2">
                <span className="margin-right-1">TTA duration (hours):</span>
                {['0', '0.25-3', '3.25-6', '6.25-9', '9.25-12', '12+'].map((label, index) => (
                  <span
                    key={label}
                    className="tta-hours-legend-cell display-flex flex-align-center flex-justify-center height-6 border border-base-lighter text-bold"
                    style={{
                      background: COLOR_SCALE[index].bg,
                      color: COLOR_SCALE[index].textColor,
                    }}
                  >
                    {label}
                  </span>
                ))}
                <span className="margin-left-2 margin-right-1">Monitoring goal:</span>
                <span
                  className="tta-hours-monitoring-key width-6 height-6"
                  role="img"
                  aria-label="Red outline indicates an approved Activity Report with a monitoring goal"
                />
              </div>
              <section
                className="overflow-x-auto"
                aria-label="TTA hours by month and week"
                // biome-ignore lint/a11y/noNoninteractiveTabindex: scroll region needs keyboard focus
                tabIndex={0}
              >
                <span className="usa-sr-only">Use the arrow keys to scroll the heatmap</span>
                <table className="tta-hours-grid width-full border-top-1px border-base-light">
                  <caption className="usa-sr-only">TTA hours by month and week</caption>
                  <thead className="usa-sr-only">
                    <tr>
                      <th scope="col">Week</th>
                      {months.map((month) => (
                        <th scope="col" key={month.format('YYYY-MM')}>
                          {month.format('MMMM YYYY')}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[1, 2, 3, 4, 5].map((week) => {
                      const cells = months.map((month) => weekCell(week, month, intervals, data));
                      if (week === 5 && !cells.some((cell) => cell.hasHours)) {
                        return null;
                      }
                      return (
                        <tr key={week}>
                          <th
                            scope="row"
                            className="width-10 text-normal text-right padding-right-05 text-no-wrap position-sticky left-0 z-100 bg-white"
                          >
                            Week {week}
                          </th>
                          {cells.map((cell) => {
                            const color = COLOR_SCALE[colorLevel(cell.hours)];
                            const monitored = cell.monitoringGoal;
                            return (
                              <td
                                key={cell.month.format('YYYY-MM')}
                                className={`height-6 text-center text-bold ${monitored ? 'tta-hours-monitoring' : 'border border-base-light'}`}
                                style={{ background: color.bg, color: color.textColor }}
                                aria-label={`${cell.month.format('MMMM YYYY')}, week ${week}: ${cell.hours.toFixed(1)} hours${monitored ? ', monitoring goal' : ''}`}
                              >
                                {cell.hasHours ? cell.hours.toFixed(1) : ''}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot aria-hidden="true" className="text-center">
                    <tr>
                      <td className="position-sticky left-0 z-100 bg-white" />
                      {months.map((month) => (
                        <td key={month.format('YYYY-MM')} className="padding-top-05">
                          {month.format('MMM YY')}
                        </td>
                      ))}
                    </tr>
                  </tfoot>
                </table>
              </section>
            </div>
          </div>
        )}
      </WidgetContainer>
    </div>
  );
}
