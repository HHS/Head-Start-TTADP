import '@testing-library/jest-dom';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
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

describe('TTA hours provided over time', () => {
  const capture = jest.fn();

  beforeEach(() => {
    jest.spyOn(Date, 'now').mockReturnValue(new Date('2026-11-17T12:00:00Z').valueOf());
    useMediaCapture.mockReturnValue(capture);
    fetchWidget.mockImplementation((widget) =>
      Promise.resolve(
        widget === 'ttaHoursProvidedOverTime'
          ? [
              { startDate: '2026-01-02', duration: 2 },
              { startDate: '2026-01-07', duration: 1.5 },
              { startDate: '2025-12-29', duration: 7 },
              { startDate: '2026-02-10', duration: 4 },
              { startDate: '2026-03-02', duration: 6 },
            ]
          : [{ startDate: '2026-01-06', endDate: '2026-01-10' }]
      )
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('aggregates hours by week and outlines overlapping monitoring periods', async () => {
    render(<TTAHoursProvidedOverTime filters={filters} />);
    expect(
      await screen.findByLabelText('January 2026, week 1: 3.5 hours, monitoring review')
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
    expect(screen.getByText('Monitoring:')).toHaveClass('margin-right-1');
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
  });

  it('uses the selected page date range without filtering sessions by event start date', async () => {
    render(<TTAHoursProvidedOverTime filters={filters} />);
    await screen.findByLabelText('January 2026, week 1: 3.5 hours, monitoring review');
    expect(screen.getByLabelText('February 2026, week 2: 4.0 hours')).toBeInTheDocument();
    expect(screen.getByLabelText('February 2026, week 3: 0.0 hours')).toBeInTheDocument();
    expect(screen.queryByLabelText('December 2025, week 5: 7.0 hours')).not.toBeInTheDocument();
    expect(fetchWidget).toHaveBeenCalledWith(
      'ttaHoursProvidedOverTime',
      'region.in[]=1&recipientId.ctn[]=401'
    );
  });

  it('uses an on-or-after filter as an inclusive lower bound', async () => {
    const lowerBoundFilters = [
      { topic: 'startDate', condition: 'is on or after', query: '01/07/2026' },
      ...filters.slice(1),
    ];
    render(<TTAHoursProvidedOverTime filters={lowerBoundFilters} />);

    expect(
      await screen.findByLabelText('January 2026, week 1: 1.5 hours, monitoring review')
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
      await screen.findByLabelText('January 2026, week 1: 3.5 hours, monitoring review')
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
    fetchWidget.mockImplementation((widget) =>
      Promise.resolve(
        widget === 'ttaHoursProvidedOverTime'
          ? [{ startDate: '2026-01-15', duration: 5 }]
          : [{ startDate: '2026-01-06', endDate: '2026-01-31' }]
      )
    );

    render(<TTAHoursProvidedOverTime filters={selectedFilters} />);

    expect(
      await screen.findByLabelText('January 2026, week 3: 5.0 hours, monitoring review')
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText('January 2026, week 1: 0.0 hours, monitoring review')
    ).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText('January 2026, week 2: 0.0 hours, monitoring review')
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
      fetchWidget.mockImplementation((widget) =>
        Promise.resolve(
          widget === 'ttaHoursProvidedOverTime'
            ? [
                { startDate: '2026-01-02', duration: 3 },
                { startDate: '2026-01-05', duration: 2 },
                { startDate: '2026-02-03', duration: 4 },
                { startDate: '2026-03-03', duration: 1 },
              ]
            : [
                { startDate: '2026-02-02', endDate: '2026-02-04' },
                { startDate: '2026-03-02', endDate: '2026-03-04' },
              ]
        )
      );
    });

    it('combines the ranges with OR and excludes the gap between them', async () => {
      render(
        <TTAHoursProvidedOverTime
          filters={[{ topic: 'startDate', condition: 'is', query: ranges }, ...filters.slice(1)]}
        />
      );

      expect(await screen.findByLabelText('January 2026, week 1: 5.0 hours')).toBeInTheDocument();
      expect(screen.getByLabelText('March 2026, week 1: 1.0 hours, monitoring review')).toHaveClass(
        'tta-hours-monitoring'
      );
      // February falls between the selected ranges, so its hours and monitoring are excluded.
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
        screen.getByLabelText('March 2026, week 1: 1.0 hours, monitoring review')
      ).toBeInTheDocument();
      expect(screen.getByLabelText('February 2026, week 1: 0.0 hours')).toBeInTheDocument();
    });
  });

  it('shows weeks 1-4 and includes week 5 only where it has TTA records in the table', async () => {
    fetchWidget.mockImplementation((widget) =>
      Promise.resolve(
        widget === 'ttaHoursProvidedOverTime' ? [{ startDate: '2026-01-30', duration: 5 }] : []
      )
    );

    render(<TTAHoursProvidedOverTime filters={filters} />);

    expect(await screen.findByLabelText('January 2026, week 5: 5.0 hours')).toBeInTheDocument();
    for (const month of ['January', 'February']) {
      for (const week of [1, 2, 3, 4]) {
        expect(screen.getByLabelText(`${month} 2026, week ${week}: 0.0 hours`)).toBeInTheDocument();
      }
    }
    // The week 5 row displays because of the January hours; its empty February cell still renders within it.
    expect(screen.getByLabelText('February 2026, week 5: 0.0 hours')).toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: /Open Actions for TTA hours/i }));
    userEvent.click(screen.getByRole('button', { name: 'Display table' }));
    for (const month of ['January', 'February']) {
      for (const week of [1, 2, 3, 4]) {
        expect(
          screen.getByRole('checkbox', { name: `Select ${month} 2026, week ${week}` })
        ).toBeInTheDocument();
      }
    }
    expect(screen.getByRole('checkbox', { name: 'Select January 2026, week 5' })).toBeInTheDocument();
    expect(
      screen.queryByRole('checkbox', { name: 'Select February 2026, week 5' })
    ).not.toBeInTheDocument();
  });

  it.each([
    [[]],
    [[{ topic: 'startDate', condition: 'is on or after', query: '01/01/2026' }]],
    [[{ topic: 'startDate', condition: 'is on or before', query: '02/15/2026' }]],
  ])('does not show months without hours and complete bounds: %p', async (selectedFilters) => {
    fetchWidget.mockResolvedValue([]);
    render(<TTAHoursProvidedOverTime filters={selectedFilters} />);

    expect(await screen.findByText('No results found.')).toBeInTheDocument();
    await waitFor(() => expect(fetchWidget).toHaveBeenCalledTimes(2));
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

  it('exports all or selected table rows with the displayed hours and monitoring status', async () => {
    const download = jest.spyOn(utils, 'blobToCsvDownload').mockImplementation(() => {});
    render(<TTAHoursProvidedOverTime filters={filters} />);
    await screen.findByLabelText('January 2026, week 1: 3.5 hours, monitoring review');
    userEvent.click(screen.getByRole('button', { name: /Open Actions for TTA hours/i }));
    userEvent.click(screen.getByRole('button', { name: 'Display table' }));

    const table = screen.getByRole('table', { name: 'TTA hours provided over time' });
    expect(within(table).getAllByRole('row')).toHaveLength(9);
    expect(within(table).getByText('3.5')).toBeInTheDocument();
    expect(within(table).getByText('4.0')).toBeInTheDocument();
    expect(within(table).getByText('Yes')).toBeInTheDocument();
    expect(within(table).getAllByText('No')).toHaveLength(7);
    expect(within(table).getAllByText('0.0')).toHaveLength(6);
    expect(screen.queryByRole('checkbox', { name: /Select .*week 5/ })).not.toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: /Open Actions for TTA hours/i }));
    expect(screen.queryByRole('button', { name: 'Export selected rows' })).not.toBeInTheDocument();
    userEvent.click(screen.getByRole('button', { name: 'Export table' }));

    userEvent.click(screen.getByRole('checkbox', { name: 'Select January 2026, week 1' }));
    userEvent.click(screen.getByRole('button', { name: /Open Actions for TTA hours/i }));
    userEvent.click(screen.getByRole('button', { name: 'Export selected rows' }));

    const readBlob = (blob) => new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsText(blob);
    });
    expect(download).toHaveBeenCalledTimes(2);
    expect(download.mock.calls[0][1]).toBe('TTA hours provided over time');
    await expect(readBlob(download.mock.calls[0][0])).resolves.toBe(
      [
        'Month,Week,TTA duration (hours),Monitoring',
        'January 2026,Week 1,3.5,Yes',
        'January 2026,Week 2,0.0,No',
        'January 2026,Week 3,0.0,No',
        'January 2026,Week 4,0.0,No',
        'February 2026,Week 1,0.0,No',
        'February 2026,Week 2,4.0,No',
        'February 2026,Week 3,0.0,No',
        'February 2026,Week 4,0.0,No',
      ].join('\n')
    );
    await expect(readBlob(download.mock.calls[1][0])).resolves.toBe(
      'Month,Week,TTA duration (hours),Monitoring\nJanuary 2026,Week 1,3.5,Yes'
    );
  });

  it('clears selected rows when the date filter changes', async () => {
    const { rerender } = render(<TTAHoursProvidedOverTime filters={filters} />);
    await screen.findByLabelText('January 2026, week 1: 3.5 hours, monitoring review');
    userEvent.click(screen.getByRole('button', { name: /Open Actions for TTA hours/i }));
    userEvent.click(screen.getByRole('button', { name: 'Display table' }));
    userEvent.click(screen.getByRole('checkbox', { name: 'Select January 2026, week 1' }));

    rerender(
      <TTAHoursProvidedOverTime
        filters={[
          { topic: 'startDate', condition: 'is within', query: '01/01/2026-01/31/2026' },
          ...filters.slice(1),
        ]}
      />
    );

    expect(screen.getByRole('checkbox', { name: 'Select January 2026, week 1' })).not.toBeChecked();
    userEvent.click(screen.getByRole('button', { name: /Open Actions for TTA hours/i }));
    expect(screen.queryByRole('button', { name: 'Export selected rows' })).not.toBeInTheDocument();
  });

  it('offers the drawer, screenshot, and table view', async () => {
    render(<TTAHoursProvidedOverTime filters={filters} />);
    await waitFor(() => expect(fetchWidget).toHaveBeenCalledTimes(2));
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
