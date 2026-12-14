import '@testing-library/jest-dom';
import { render as renderComponent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import fetchWidget from '../../fetchers/Widgets';
import useMediaCapture from '../../hooks/useMediaCapture';
import * as utils from '../../utils';
import TTAHoursProvidedOverTime from '../TTAHoursProvidedOverTime';

jest.mock('../../fetchers/Widgets');
jest.mock('../../hooks/useMediaCapture');
jest.mock('../../components/ContentFromFeedByTag', () => ({ tagName }) => tagName);
jest.mock(
  'focus-trap-react',
  () =>
    ({ children }) =>
      children
);

const filters = [
  { topic: 'startDate', condition: 'is within', query: '01/01/2026-02/15/2026' },
  { topic: 'region', condition: 'is', query: '1' },
  { topic: 'recipientId', condition: 'contains', query: '401' },
];

const hoursRow = (row) => ({
  goals: [],
  deliveryMethods: [],
  activityReports: [],
  trainingReportSessions: [],
  ...row,
});

const render = (ui) => renderComponent(ui, { wrapper: MemoryRouter });

const readBlob = (blob) => new Promise((resolve) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.readAsText(blob);
});

describe('TTA hours provided over time', () => {
  const capture = jest.fn();
  const scrollIntoViewDescriptor = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype, 'scrollIntoView'
  );

  beforeAll(() => {
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value: jest.fn(),
      writable: true,
    });
  });

  afterAll(() => {
    if (scrollIntoViewDescriptor) {
      Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', scrollIntoViewDescriptor);
    } else {
      delete HTMLElement.prototype.scrollIntoView;
    }
  });

  beforeEach(() => {
    jest.spyOn(Date, 'now').mockReturnValue(new Date('2026-11-17T12:00:00Z').valueOf());
    jest.spyOn(window, 'scrollBy').mockImplementation(() => {});
    useMediaCapture.mockReturnValue(capture);
    fetchWidget.mockResolvedValue([
      {
        startDate: '2026-01-02',
        duration: 2,
        hasMonitoringGoal: true,
        goals: ['School readiness', 'Family engagement'],
        deliveryMethods: ['in-person', 'virtual'],
        activityReports: [
          { id: 1, displayId: 'R01-AR-1' },
          { id: 2, displayId: 'R01-AR-2' },
        ],
        trainingReportSessions: [
          { id: 3, eventId: 4, eventDisplayId: 'R01-TR-4', sessionName: 'Session one' },
          { id: 5, eventId: 4, eventDisplayId: 'R01-TR-4', sessionName: '' },
        ],
      },
      { startDate: '2026-01-07', duration: 1.5 },
      { startDate: '2025-12-29', duration: 7 },
      { startDate: '2026-02-10', duration: 4 },
      { startDate: '2026-03-02', duration: 6 },
    ].map(hoursRow));
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('aggregates hours by week and outlines weeks with a monitoring goal', async () => {
    render(<TTAHoursProvidedOverTime filters={filters} />);
    expect(
      await screen.findByLabelText('January 2026, week 1: 3.5 hours, monitoring goal')
    ).toHaveClass('tta-hours-monitoring');
    // Empty weeks remain visible without a monitoring outline.
    const blankMonitoredCell = screen.getByLabelText('January 2026, week 2: 0.0 hours');
    expect(blankMonitoredCell).toHaveClass('border', 'border-base-light');
    expect(blankMonitoredCell).not.toHaveClass('tta-hours-monitoring');
    expect(screen.getByLabelText('January 2026, week 3: 0.0 hours')).toBeInTheDocument();
    expect(screen.getByLabelText('January 2026, week 4: 0.0 hours')).toBeInTheDocument();
    expect(screen.queryByLabelText('January 2026, week 5: 0.0 hours')).not.toBeInTheDocument();
    expect(screen.getByLabelText('February 2026, week 2: 4.0 hours')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Current year' })).not.toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'February 2026' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'December 2025' })).not.toBeInTheDocument();
    expect(screen.getByText('TTA duration (hours):')).toHaveClass('margin-right-1');
    expect(screen.getByText('Monitoring goal:')).toHaveClass('margin-right-1');
    expect(screen.getByRole('img', {
      name: 'Red outline indicates an approved Activity Report with a monitoring goal',
    })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'TTA hours by month and week' })).toHaveClass(
      'border-top-1px',
      'border-base-light'
    );
    expect(screen.getByRole('region', { name: 'TTA hours by month and week' })).toHaveAttribute(
      'tabindex',
      '0'
    );
    expect(fetchWidget).toHaveBeenCalledWith(
      'ttaHoursProvidedOverTime',
      'region.in[]=1&recipientId.ctn[]=401'
    );
    expect(fetchWidget).toHaveBeenCalledTimes(1);
  });

  it('uses the selected page date range without filtering sessions by event start date', async () => {
    render(<TTAHoursProvidedOverTime filters={filters} />);
    await screen.findByLabelText('January 2026, week 1: 3.5 hours, monitoring goal');
    expect(screen.getByLabelText('February 2026, week 2: 4.0 hours')).toBeInTheDocument();
    expect(screen.getByLabelText('February 2026, week 3: 0.0 hours')).toBeInTheDocument();
    expect(screen.queryByLabelText('December 2025, week 5: 7.0 hours')).not.toBeInTheDocument();
    expect(fetchWidget).toHaveBeenCalledWith(
      'ttaHoursProvidedOverTime',
      'region.in[]=1&recipientId.ctn[]=401'
    );
  });

  it('outlines only scoped monitoring-goal Activity Reports, not monitoring reviews or session goals', async () => {
    fetchWidget.mockImplementation((widget) =>
      Promise.resolve(widget === 'ttaHoursProvidedOverTime'
        ? [
            hoursRow({ startDate: '2026-01-03', duration: 1, hasMonitoringGoal: true }),
            hoursRow({ startDate: '2026-01-04', duration: 2, hasMonitoringGoal: false }),
            hoursRow({ startDate: '2026-01-10', duration: 1, hasMonitoringGoal: false }),
            hoursRow({ startDate: '2026-01-17', duration: 2, goals: ['Monitoring'] }),
            hoursRow({ startDate: '2026-01-22', duration: 0, hasMonitoringGoal: true }),
            hoursRow({ startDate: '2026-02-01', duration: 1 }),
          ]
        : [{ startDate: '2026-01-09', endDate: '2026-01-10' }])
    );

    const { rerender } = render(<TTAHoursProvidedOverTime filters={filters} />);
    expect(await screen.findByLabelText('January 2026, week 1: 3.0 hours, monitoring goal'))
      .toHaveClass('tta-hours-monitoring');
    expect(screen.getByLabelText('January 2026, week 2: 1.0 hours'))
      .not.toHaveClass('tta-hours-monitoring');
    expect(screen.getByLabelText('January 2026, week 3: 2.0 hours'))
      .not.toHaveClass('tta-hours-monitoring');
    expect(screen.getByLabelText('January 2026, week 4: 0.0 hours, monitoring goal'))
      .toHaveClass('tta-hours-monitoring');
    expect(screen.getByLabelText('February 2026, week 1: 1.0 hours'))
      .not.toHaveClass('tta-hours-monitoring');
    expect(fetchWidget).toHaveBeenCalledTimes(1);

    rerender(
      <TTAHoursProvidedOverTime
        filters={[
          { topic: 'startDate', condition: 'is within', query: '01/04/2026-02/15/2026' },
          ...filters.slice(1),
        ]}
      />
    );
    expect(screen.getByLabelText('January 2026, week 1: 2.0 hours'))
      .not.toHaveClass('tta-hours-monitoring');
  });

  it('uses an on-or-after filter as an inclusive lower bound', async () => {
    const lowerBoundFilters = [
      { topic: 'startDate', condition: 'is on or after', query: '01/07/2026' },
      ...filters.slice(1),
    ];
    render(<TTAHoursProvidedOverTime filters={lowerBoundFilters} />);

    expect(
      await screen.findByLabelText('January 2026, week 1: 1.5 hours')
    ).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'March 2026' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'December 2025' })).not.toBeInTheDocument();
    expect(fetchWidget).toHaveBeenCalledWith(
      'ttaHoursProvidedOverTime',
      'region.in[]=1&recipientId.ctn[]=401'
    );
  });

  it('uses an on-or-before filter as an inclusive upper bound', async () => {
    const upperBoundFilters = [
      { topic: 'startDate', condition: 'is on or before', query: '01/07/2026' },
      ...filters.slice(1),
    ];
    render(<TTAHoursProvidedOverTime filters={upperBoundFilters} />);

    expect(
      await screen.findByLabelText('January 2026, week 1: 3.5 hours, monitoring goal')
    ).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'December 2025' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'February 2026' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('January 2026, week 2: 0.0 hours')).toBeInTheDocument();
    expect(fetchWidget).toHaveBeenCalledWith(
      'ttaHoursProvidedOverTime',
      'region.in[]=1&recipientId.ctn[]=401'
    );
  });

  it('combines on-or-after and on-or-before filters', async () => {
    const boundedFilters = [
      { topic: 'startDate', condition: 'is on or after', query: '01/07/2026' },
      { topic: 'startDate', condition: 'is on or before', query: '02/15/2026' },
      ...filters.slice(1),
    ];
    render(<TTAHoursProvidedOverTime filters={boundedFilters} />);

    expect(await screen.findByLabelText('February 2026, week 2: 4.0 hours')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'January 2026' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'February 2026' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'March 2026' })).not.toBeInTheDocument();
    expect(fetchWidget).toHaveBeenCalledWith(
      'ttaHoursProvidedOverTime',
      'region.in[]=1&recipientId.ctn[]=401'
    );
  });

  it.each([
    ['a range filter', filters],
    [
      'separate bounds',
      [
        { topic: 'startDate', condition: 'is on or after', query: '01/01/2026' },
        { topic: 'startDate', condition: 'is on or before', query: '02/15/2026' },
        ...filters.slice(1),
      ],
    ],
  ])('shows empty weeks 1-4 without monitoring outlines for %s', async (_description, selectedFilters) => {
    fetchWidget.mockResolvedValue([
      hoursRow({ startDate: '2026-01-15', duration: 5, hasMonitoringGoal: true }),
    ]);

    render(<TTAHoursProvidedOverTime filters={selectedFilters} />);

    expect(
      await screen.findByLabelText('January 2026, week 3: 5.0 hours, monitoring goal')
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText('January 2026, week 1: 0.0 hours, monitoring goal')
    ).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText('January 2026, week 2: 0.0 hours, monitoring goal')
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText('January 2026, week 1: 0.0 hours')).not.toHaveClass(
      'tta-hours-monitoring'
    );
    expect(screen.getByLabelText('January 2026, week 2: 0.0 hours')).not.toHaveClass(
      'tta-hours-monitoring'
    );
    expect(screen.queryByRole('rowheader', { name: 'Week 5' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('February 2026, week 3: 0.0 hours')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'February 2026' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'March 2026' })).not.toBeInTheDocument();
  });

  describe('with multiple ranges in one condition', () => {
    const ranges = ['2026/01/01-2026/01/31', '2026/03/01-2026/03/31'];

    beforeEach(() => {
      fetchWidget.mockResolvedValue([
        { startDate: '2026-01-02', duration: 3 },
        { startDate: '2026-01-05', duration: 2 },
        { startDate: '2026-02-03', duration: 4, hasMonitoringGoal: true },
        { startDate: '2026-03-03', duration: 1, hasMonitoringGoal: true },
      ].map(hoursRow));
    });

    it('combines the ranges with OR and excludes the gap between them', async () => {
      render(
        <TTAHoursProvidedOverTime
          filters={[{ topic: 'startDate', condition: 'is', query: ranges }, ...filters.slice(1)]}
        />
      );

      expect(await screen.findByLabelText('January 2026, week 1: 5.0 hours')).toBeInTheDocument();
      expect(screen.getByLabelText('March 2026, week 1: 1.0 hours, monitoring goal')).toHaveClass(
        'tta-hours-monitoring'
      );
      // February falls between the selected ranges, so its hours and monitoring goal are excluded.
      expect(screen.getByLabelText('February 2026, week 1: 0.0 hours')).not.toHaveClass(
        'tta-hours-monitoring'
      );
      expect(screen.getByRole('columnheader', { name: 'January 2026' })).toBeInTheDocument();
      expect(screen.getByRole('columnheader', { name: 'March 2026' })).toBeInTheDocument();
    });

    it('intersects the ranges with distinct conditions', async () => {
      render(
        <TTAHoursProvidedOverTime
          filters={[
            { topic: 'startDate', condition: 'is', query: ranges },
            { topic: 'startDate', condition: 'is on or after', query: '01/04/2026' },
            ...filters.slice(1),
          ]}
        />
      );

      expect(await screen.findByLabelText('January 2026, week 1: 2.0 hours')).toBeInTheDocument();
      expect(
        screen.getByLabelText('March 2026, week 1: 1.0 hours, monitoring goal')
      ).toBeInTheDocument();
      expect(screen.getByLabelText('February 2026, week 1: 0.0 hours')).toBeInTheDocument();
    });
  });

  it('shows weeks 1-4 in the heatmap and date rows in the table', async () => {
    fetchWidget.mockImplementation((widget) =>
      Promise.resolve(
        widget === 'ttaHoursProvidedOverTime'
          ? [{
              startDate: '2026-01-30',
              duration: 5,
              goals: [],
              deliveryMethods: [],
              activityReports: [],
              trainingReportSessions: [],
            }]
          : []
      )
    );

    render(<TTAHoursProvidedOverTime filters={filters} />);

    expect(await screen.findByLabelText('January 2026, week 5: 5.0 hours')).toBeInTheDocument();
    for (const week of [1, 2, 3, 4, 5]) {
      expect(screen.getByRole('rowheader', { name: `Week ${week}` }))
        .toHaveClass('position-sticky', 'left-0', 'z-100', 'bg-white');
    }
    for (const month of ['January', 'February']) {
      for (const week of [1, 2, 3, 4]) {
        expect(screen.getByLabelText(`${month} 2026, week ${week}: 0.0 hours`)).toBeInTheDocument();
      }
    }
    // The week 5 row displays because of the January hours; its empty February cell still renders within it.
    expect(screen.getByLabelText('February 2026, week 5: 0.0 hours')).toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: /Open Actions for TTA hours/i }));
    userEvent.click(screen.getByRole('button', { name: 'Display table' }));
    const table = screen.getByRole('table', { name: 'TTA hours provided over time' });
    expect(within(table).getAllByRole('row')).toHaveLength(2);
    expect(within(table).getByText('01/30/2026')).toBeInTheDocument();
    expect(within(table).getByText('5.0')).toBeInTheDocument();
  });

  it.each([
    [[]],
    [[{ topic: 'startDate', condition: 'is on or after', query: '01/01/2026' }]],
    [[{ topic: 'startDate', condition: 'is on or before', query: '02/15/2026' }]],
  ])('does not show months without hours and complete bounds: %p', async (selectedFilters) => {
    fetchWidget.mockResolvedValue([]);
    render(<TTAHoursProvidedOverTime filters={selectedFilters} />);

    expect(await screen.findByText('No results found.')).toBeInTheDocument();
    await waitFor(() => expect(fetchWidget).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('columnheader', { name: /2026/ })).not.toBeInTheDocument();
  });

  it('shows no results when hours do not match the selected date range', async () => {
    fetchWidget.mockImplementation((widget) =>
      Promise.resolve(
        widget === 'ttaHoursProvidedOverTime' ? [{ startDate: '2026-03-02', duration: 5 }] : []
      )
    );
    render(<TTAHoursProvidedOverTime filters={filters} />);

    expect(await screen.findByText('No results found.')).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: /2026/ })).not.toBeInTheDocument();
  });

  it('displays and exports date rows with goals, delivery methods, and report references', async () => {
    const download = jest.spyOn(utils, 'blobToCsvDownload').mockImplementation(() => {});
    render(<TTAHoursProvidedOverTime filters={filters} />);
    await screen.findByLabelText('January 2026, week 1: 3.5 hours, monitoring goal');
    userEvent.click(screen.getByRole('button', { name: /Open Actions for TTA hours/i }));
    userEvent.click(screen.getByRole('button', { name: 'Display table' }));

    const table = screen.getByRole('table', { name: 'TTA hours provided over time' });
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    const columnHeaders = within(table).getAllByRole('columnheader');
    const expectedHeaders = [
      'Start date',
      'TTA duration (hours)',
      'Goals',
      'Delivery method',
      'Activity Reports',
      'Training Report sessions',
    ];
    expect(columnHeaders).toHaveLength(expectedHeaders.length);
    expectedHeaders.forEach((header, index) => {
      expect(columnHeaders[index]).toHaveAccessibleName(header);
    });
    expect(within(table).getByText('2.0')).toBeInTheDocument();
    expect(within(table).getByText('1.5')).toBeInTheDocument();
    expect(within(table).getByText('4.0')).toBeInTheDocument();
    const goalsCell = within(table).getByText('School readiness', { selector: 'span' }).closest('td');
    expect(within(goalsCell).getByText('School readiness', { selector: 'span' })).toBeVisible();
    expect(within(goalsCell).getByText('Family engagement', { selector: 'span' })).toBeVisible();
    expect(within(table).getByText('In Person; Virtual', { selector: 'span' })).toBeVisible();
    expect(within(table).getByRole('link', { name: 'R01-AR-1' })).toHaveAttribute(
      'href', '/activity-reports/view/1'
    );
    expect(within(table).getByRole('link', { name: 'R01-AR-2' })).toHaveAttribute(
      'href', '/activity-reports/view/2'
    );
    const sessionLinks = within(table).getAllByRole('link', { name: 'R01-TR-4' });
    expect(sessionLinks).toHaveLength(2);
    sessionLinks.forEach((link) => {
      expect(link).toHaveAttribute('href', '/training-report/view/R01-TR-4');
    });
    expect(within(table).getAllByRole('link')).toHaveLength(4);
    expect(within(table).queryByText('12/29/2025')).not.toBeInTheDocument();
    expect(within(table).queryByText('03/02/2026')).not.toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: /Open Actions for TTA hours/i }));
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Export selected rows' })).not.toBeInTheDocument();
    userEvent.click(screen.getByRole('button', { name: 'Export table' }));

    expect(download).toHaveBeenCalledTimes(1);
    expect(download.mock.calls[0][1]).toBe('TTA hours provided over time');
    await expect(readBlob(download.mock.calls[0][0])).resolves.toBe(
      [
        'Start date,TTA duration (hours),Goals,Delivery method,Activity Reports,Training Report sessions',
        '01/02/2026,2.0,School readiness; Family engagement,In Person; Virtual,R01-AR-1; R01-AR-2,R01-TR-4: Session one; R01-TR-4',
        '01/07/2026,1.5,,,,',
        '02/10/2026,4.0,,,,',
      ].join('\n')
    );
  });

  it('reveals the full delivery method when the table cell overflows', async () => {
    jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function width() {
      if (this.closest('td[data-label="Delivery method"]')) {
        return this.style.visibility === 'hidden' ? 300 : 100;
      }
      return 100;
    });

    render(<TTAHoursProvidedOverTime filters={filters} />);
    await screen.findByLabelText('January 2026, week 1: 3.5 hours, monitoring goal');
    userEvent.click(screen.getByRole('button', { name: /Open Actions for TTA hours/i }));
    userEvent.click(screen.getByRole('button', { name: 'Display table' }));

    const table = screen.getByRole('table', { name: 'TTA hours provided over time' });
    const tooltipButton = within(table).getByRole('button', { name: /In Person; Virtual/ });
    expect(tooltipButton.querySelector('.smart-hub--ellipsis')).toBeInTheDocument();
    userEvent.click(tooltipButton);
    expect(within(table).getByRole('tooltip')).toHaveTextContent('In Person; Virtual');
  });

  it('reveals each overflowing goal separately while keeping shorter goals on their own line', async () => {
    jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function width() {
      if (
        this.closest('td[data-label="Goals"]')
        && this.style.visibility === 'hidden'
        && this.textContent === 'School readiness'
      ) return 300;
      return 100;
    });

    render(<TTAHoursProvidedOverTime filters={filters} />);
    await screen.findByLabelText('January 2026, week 1: 3.5 hours, monitoring goal');
    userEvent.click(screen.getByRole('button', { name: /Open Actions for TTA hours/i }));
    userEvent.click(screen.getByRole('button', { name: 'Display table' }));

    const table = screen.getByRole('table', { name: 'TTA hours provided over time' });
    const tooltipButton = within(table).getByRole('button', { name: /School readiness/ });
    const goalsCell = tooltipButton.closest('td');
    expect(tooltipButton.querySelector('.smart-hub--ellipsis')).toBeInTheDocument();
    expect(within(goalsCell).getByText('Family engagement', { selector: 'span' })).toBeVisible();
    expect(within(goalsCell).queryByRole('button', { name: /Family engagement/ })).not.toBeInTheDocument();
    userEvent.click(tooltipButton);
    expect(within(goalsCell).getByRole('tooltip')).toHaveTextContent('School readiness');
  });

  it('only offers overflow tooltips and dismisses them when paging or sorting', async () => {
    jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function width() {
      if (this.style.visibility === 'hidden') {
        if (this.textContent === 'In Person; Virtual') return 300;
        return this.textContent ? 50 : 0;
      }
      return 100;
    });
    const rows = Array.from({ length: 11 }, (_, index) =>
      hoursRow({
        startDate: `2026-01-${String(index + 1).padStart(2, '0')}`,
        duration: 1,
        deliveryMethods: index === 0 ? ['in-person', 'virtual'] : index === 2 ? [] : ['virtual'],
      })
    );
    fetchWidget.mockImplementation((widget) =>
      Promise.resolve(widget === 'ttaHoursProvidedOverTime' ? rows : [])
    );

    render(<TTAHoursProvidedOverTime filters={filters} />);
    await screen.findByLabelText('January 2026, week 1: 7.0 hours');
    userEvent.click(screen.getByRole('button', { name: /Open Actions for TTA hours/i }));
    userEvent.click(screen.getByRole('button', { name: 'Display table' }));
    const table = screen.getByRole('table', { name: 'TTA hours provided over time' });
    const rowFor = (date) => within(table).getByText(date).closest('tr');
    expect(within(rowFor('01/02/2026')).queryByRole('button')).not.toBeInTheDocument();
    expect(within(rowFor('01/03/2026')).queryByRole('button')).not.toBeInTheDocument();

    userEvent.click(within(rowFor('01/01/2026')).getByRole('button', { name: /In Person; Virtual/ }));
    expect(within(table).getByRole('tooltip')).toHaveTextContent('In Person; Virtual');
    userEvent.click(screen.getByRole('button', { name: /next/i }));
    expect(within(table).queryByRole('tooltip')).not.toBeInTheDocument();
    expect(within(rowFor('01/11/2026')).queryByRole('button')).not.toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: /previous/i }));
    userEvent.click(within(rowFor('01/01/2026')).getByRole('button', { name: /In Person; Virtual/ }));
    userEvent.click(within(table).getByRole('button', {
      name: 'TTA duration (hours). Activate to sort ascending',
    }));
    expect(within(table).queryByRole('tooltip')).not.toBeInTheDocument();
    expect(within(rowFor('01/01/2026')).getByRole('button', { name: /In Person; Virtual/ }))
      .toBeInTheDocument();
    expect(within(rowFor('01/02/2026')).queryByRole('button')).not.toBeInTheDocument();
    expect(within(rowFor('01/03/2026')).queryByRole('button')).not.toBeInTheDocument();
  });

  it.each([
    ['Start date', ['12/29/2025', '01/02/2026', '02/10/2026']],
    ['TTA duration (hours)', ['01/02/2026', '02/10/2026', '12/29/2025']],
    ['Goals', ['12/29/2025', '02/10/2026', '01/02/2026']],
    ['Delivery method', ['02/10/2026', '12/29/2025', '01/02/2026']],
    ['Activity Reports', ['12/29/2025', '02/10/2026', '01/02/2026']],
    ['Training Report sessions', ['12/29/2025', '02/10/2026', '01/02/2026']],
  ])('sorts %s ascending and descending', async (column, ascendingDates) => {
    const rows = [
      hoursRow({
        startDate: '2026-01-02',
        duration: 2,
        goals: ['Zeta'],
        deliveryMethods: ['virtual'],
        activityReports: [{ id: 9, displayId: 'R01-AR-9' }],
        trainingReportSessions: [
          { id: 9, eventId: 9, eventDisplayId: 'R01-TR-9', sessionName: 'Alpha' },
        ],
      }),
      hoursRow({
        startDate: '2025-12-29',
        duration: 10,
        goals: ['alpha'],
        deliveryMethods: ['in-person'],
        activityReports: [{ id: 1, displayId: 'R01-AR-1' }],
        trainingReportSessions: [
          { id: 1, eventId: 1, eventDisplayId: 'R01-TR-1', sessionName: 'Zeta' },
        ],
      }),
      hoursRow({
        startDate: '2026-02-10',
        duration: 2.5,
        goals: ['Beta'],
        deliveryMethods: ['hybrid'],
        activityReports: [{ id: 4, displayId: 'R01-AR-4' }],
        trainingReportSessions: [
          { id: 4, eventId: 4, eventDisplayId: 'R01-TR-4', sessionName: '' },
        ],
      }),
    ];
    fetchWidget.mockImplementation((widget) =>
      Promise.resolve(widget === 'ttaHoursProvidedOverTime' ? rows : [])
    );
    render(
      <TTAHoursProvidedOverTime
        filters={[{ topic: 'startDate', condition: 'is within', query: '12/01/2025-02/15/2026' }]}
      />
    );
    await screen.findByLabelText('January 2026, week 1: 2.0 hours');
    userEvent.click(screen.getByRole('button', { name: /Open Actions for TTA hours/i }));
    userEvent.click(screen.getByRole('button', { name: 'Display table' }));
    const table = screen.getByRole('table', { name: 'TTA hours provided over time' });
    const directions = column === 'Start date'
      ? ['descending', 'ascending']
      : ['ascending', 'descending'];
    for (const direction of directions) {
      userEvent.click(within(table).getByRole('button', {
        name: `${column}. Activate to sort ${direction}`,
      }));
      const dates = within(table).getAllByRole('row').slice(1).map((row) =>
        within(row).getAllByRole('cell')[0].textContent
      );
      expect(dates).toEqual(
        direction === 'ascending' ? ascendingDates : [...ascendingDates].reverse()
      );
      expect(within(table).getByRole('columnheader', {
        name: column,
      })).toHaveAttribute('aria-sort', direction);
    }
  });

  it('paginates by 10, exports all rows, and resets pagination when date filters change', async () => {
    const rows = Array.from({ length: 21 }, (_, index) =>
      hoursRow({ startDate: `2026-01-${String(index + 1).padStart(2, '0')}`, duration: 1 })
    );
    fetchWidget.mockImplementation((widget) =>
      Promise.resolve(widget === 'ttaHoursProvidedOverTime' ? rows : [])
    );
    const download = jest.spyOn(utils, 'blobToCsvDownload').mockImplementation(() => {});
    const { rerender } = render(<TTAHoursProvidedOverTime filters={filters} />);
    await screen.findByLabelText('January 2026, week 1: 7.0 hours');
    const heading = screen.getByRole('heading', { name: 'TTA hours provided over time' });
    const scrollToHeading = jest.fn();
    heading.scrollIntoView = scrollToHeading;
    expect(screen.queryByTestId('pagination-card')).not.toBeInTheDocument();
    userEvent.click(screen.getByRole('button', { name: /Open Actions for TTA hours/i }));
    userEvent.click(screen.getByRole('button', { name: 'Display table' }));
    const table = screen.getByRole('table', { name: 'TTA hours provided over time' });
    expect(within(table).getAllByRole('row')).toHaveLength(11);
    expect(within(table).getByText('01/01/2026')).toBeInTheDocument();
    expect(within(table).getByText('01/10/2026')).toBeInTheDocument();
    expect(within(table).queryByText('01/11/2026')).not.toBeInTheDocument();
    expect(scrollToHeading).not.toHaveBeenCalled();

    userEvent.click(screen.getByRole('button', { name: /next/i }));
    expect(scrollToHeading).toHaveBeenCalledTimes(1);
    expect(scrollToHeading).toHaveBeenLastCalledWith({ block: 'start' });
    expect(within(table).getAllByRole('row')).toHaveLength(11);
    expect(within(table).getByText('01/11/2026')).toBeInTheDocument();
    expect(within(table).getByText('01/20/2026')).toBeInTheDocument();
    expect(within(table).queryByText('01/01/2026')).not.toBeInTheDocument();
    userEvent.click(screen.getByRole('button', { name: /next/i }));
    expect(scrollToHeading).toHaveBeenCalledTimes(2);
    expect(within(table).getAllByRole('row')).toHaveLength(2);
    expect(within(table).getByText('01/21/2026')).toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: /Open Actions for TTA hours/i }));
    userEvent.click(screen.getByRole('button', { name: 'Export table' }));
    const csv = await readBlob(download.mock.calls[0][0]);
    expect(csv.split('\n')).toHaveLength(22);
    expect(csv).toContain('01/01/2026,1.0');
    expect(csv).toContain('01/21/2026,1.0');

    userEvent.click(within(table).getByRole('button', {
      name: 'Start date. Activate to sort descending',
    }));
    expect(within(table).getAllByRole('row')).toHaveLength(11);
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('01/21/2026');
    expect(within(table).queryByText('01/01/2026')).not.toBeInTheDocument();
    userEvent.click(screen.getByRole('button', { name: /Open Actions for TTA hours/i }));
    userEvent.click(screen.getByRole('button', { name: 'Export table' }));
    const sortedCsv = await readBlob(download.mock.calls[1][0]);
    expect(sortedCsv.split('\n')[1]).toContain('01/21/2026,1.0');
    expect(sortedCsv.split('\n')[21]).toContain('01/01/2026,1.0');

    rerender(
      <TTAHoursProvidedOverTime
        filters={[
          { topic: 'startDate', condition: 'is within', query: '01/01/2026-01/05/2026' },
          ...filters.slice(1),
        ]}
      />
    );

    expect(within(table).getAllByRole('row')).toHaveLength(6);
    expect(within(table).getByText('01/01/2026')).toBeInTheDocument();
    expect(within(table).getByText('01/05/2026')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /next/i })).not.toBeInTheDocument();
    expect(scrollToHeading).toHaveBeenCalledTimes(2);
  });

  it('scrolls below the header and recipient tabs for next, numbered and previous pages', async () => {
    const rows = Array.from({ length: 21 }, (_, index) =>
      hoursRow({ startDate: `2026-01-${String(index + 1).padStart(2, '0')}`, duration: 1 })
    );
    fetchWidget.mockResolvedValue(rows);
    render(
      <>
        <header className="smart-hub-header" />
        <div className="ttahub-tabs-nav"><nav aria-label="Recipient tabs" /></div>
        <TTAHoursProvidedOverTime filters={filters} />
      </>
    );
    const header = document.querySelector('.smart-hub-header');
    const tabs = document.querySelector('.ttahub-tabs-nav');
    jest.spyOn(header, 'getBoundingClientRect').mockReturnValue({ bottom: 73 });
    const tabsBounds = jest.spyOn(tabs, 'getBoundingClientRect').mockReturnValue({ bottom: 140 });
    await screen.findByLabelText('January 2026, week 1: 7.0 hours');
    userEvent.click(screen.getByRole('button', { name: /Open Actions for TTA hours/i }));
    userEvent.click(screen.getByRole('button', { name: 'Display table' }));
    expect(window.scrollBy).not.toHaveBeenCalled();

    userEvent.click(screen.getByRole('button', { name: /next/i }));
    expect(window.scrollBy).toHaveBeenLastCalledWith({ top: -156 });
    tabsBounds.mockReturnValue({ bottom: 190 });
    userEvent.click(screen.getByRole('button', { name: 'Page 3' }));
    expect(window.scrollBy).toHaveBeenLastCalledWith({ top: -206 });
    userEvent.click(screen.getByRole('button', { name: /previous/i }));
    expect(window.scrollBy).toHaveBeenCalledTimes(3);
    expect(window.scrollBy).toHaveBeenLastCalledWith({ top: -206 });
  });

  it('offers the drawer, screenshot, and table view', async () => {
    render(<TTAHoursProvidedOverTime filters={filters} />);
    await waitFor(() => expect(fetchWidget).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: 'About this data' }).parentElement.parentElement)
      .toHaveClass('margin-bottom-3');
    userEvent.click(screen.getByRole('button', { name: 'About this data' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('ttahub-tta-hours-heatmap')).toBeInTheDocument();
    userEvent.click(screen.getByRole('button', { name: 'Close' }));
    userEvent.click(screen.getByRole('button', { name: /Open Actions for TTA hours/i }));
    userEvent.click(screen.getByRole('button', { name: 'Save screenshot' }));
    expect(capture).toHaveBeenCalled();
    userEvent.click(screen.getByRole('button', { name: /Open Actions for TTA hours/i }));
    userEvent.click(screen.getByRole('button', { name: 'Display table' }));
    expect(screen.getByRole('table', { name: 'TTA hours provided over time' })).toBeInTheDocument();
    userEvent.click(screen.getByRole('button', { name: /Open Actions for TTA hours/i }));
    userEvent.click(screen.getByRole('button', { name: 'Display graph' }));
    expect(screen.getByRole('table', { name: 'TTA hours by month and week' })).toBeInTheDocument();
  });
});
