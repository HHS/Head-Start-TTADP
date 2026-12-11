import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryHistory } from 'history';
import React from 'react';
import { Router } from 'react-router';
import HorizontalTableWidget from '../HorizontalTableWidget';

const history = createMemoryHistory();

const renderHorizontalTableWidget = (
  headers = [],
  data = [],
  firstHeading = 'First Heading',
  enableSorting = false,
  lastHeading = 'Last Heading',
  sortConfig = {},
  requestSort = () => {},
  enableCheckboxes = false,
  showTotalColumn = true,
  showDashForNullValue = false
) =>
  render(
    <Router history={history}>
      <HorizontalTableWidget
        headers={headers}
        data={data}
        firstHeading={firstHeading}
        enableSorting={enableSorting}
        lastHeading={lastHeading}
        sortConfig={sortConfig}
        requestSort={requestSort}
        enableCheckboxes={enableCheckboxes}
        showTotalColumn={showTotalColumn}
        showDashForNullValue={showDashForNullValue}
      />
    </Router>
  );

describe('Horizontal Table Widget', () => {
  it('renders correctly with data', async () => {
    const headers = ['col1', 'col2', 'col3'];
    const data = [
      {
        heading: 'Row 1 Data',
        isUrl: false,
        data: [
          {
            title: 'col1',
            value: '17',
          },
          {
            title: 'col2',
            value: '18',
          },
          {
            title: 'col3',
            value: '19',
          },
        ],
      },
    ];

    renderHorizontalTableWidget(headers, data);
    expect(screen.getByText(/First Heading/i)).toBeInTheDocument();
    expect(screen.getByText(/col1/i, { selector: '.usa-sr-only' })).toBeInTheDocument();
    expect(screen.getByText(/col2/i, { selector: '.usa-sr-only' })).toBeInTheDocument();
    expect(screen.getByText(/col3/i, { selector: '.usa-sr-only' })).toBeInTheDocument();
    expect(screen.getAllByText(/Row 1 Data/i)[0]).toBeInTheDocument();
    expect(screen.getAllByText(/17/i)[0]).toBeInTheDocument();
    expect(screen.getAllByText(/18/i)[0]).toBeInTheDocument();
    expect(screen.getAllByText(/19/i)[0]).toBeInTheDocument();
    expect(screen.getByText(/Last Heading/i)).toBeInTheDocument();
  });

  it('renders correctly without data', async () => {
    renderHorizontalTableWidget();
    expect(screen.getByText(/First Heading/i)).toBeInTheDocument();
    expect(screen.getByText(/Last Heading/i)).toBeInTheDocument();
  });

  it('correctly renders url icon', async () => {
    const headers = ['col1', 'col2', 'col3'];
    const data = [
      {
        heading: 'Row 1 Data',
        link: 'Row 1 Data',
        isUrl: true,
        data: [
          {
            title: 'col1',
            value: '17',
          },
          {
            title: 'col2',
            value: '18',
          },
          {
            title: 'col3',
            value: '19',
          },
        ],
      },
    ];

    const { container } = renderHorizontalTableWidget(headers, data);

    const url = screen.getByText(/Row 1 Data/i);
    expect(url).toHaveAttribute('href', 'Row 1 Data');

    expect(container.querySelector('.fa-arrow-up-right-from-square')).toBeInTheDocument();
  });

  it('correctly renders link when isInternalLink is true', async () => {
    const headers = ['col1', 'col2', 'col3'];
    const data = [
      {
        heading: 'Row 1 Data',
        link: 'internal link 1',
        isUrl: true,
        isInternalLink: true,
        data: [
          {
            title: 'col1',
            value: '17',
          },
          {
            title: 'col2',
            value: '18',
          },
          {
            title: 'col3',
            value: '19',
          },
        ],
      },
    ];

    renderHorizontalTableWidget(headers, data);
    // find element a with href of href="/internal link 1".
    const url = screen.getByText(/Row 1 Data/i);
    expect(url).toHaveAttribute('href', '/internal link 1');
  });

  it('renders with sorting', async () => {
    const headers = ['col1'];
    const data = [
      {
        heading: 'Row 1 Data',
        isUrl: false,
        data: [
          {
            title: 'col1',
            value: '17',
          },
        ],
      },
    ];
    renderHorizontalTableWidget(headers, data, 'First Heading', true);
    expect(screen.getByText(/First Heading/i)).toBeInTheDocument();
    expect(screen.getByText(/Last Heading/i)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /col1\. activate to sort ascending/i })
    ).toBeInTheDocument();
  });

  it('calls sort request', async () => {
    const requestSort = jest.fn();
    const headers = ['col1'];
    const data = [
      {
        heading: 'Row 1 Data',
        isUrl: false,
        data: [
          {
            title: 'col1',
            value: '17',
          },
        ],
      },
    ];
    renderHorizontalTableWidget(
      headers,
      data,
      'First Heading',
      true,
      'Last Heading',
      {},
      requestSort
    );
    expect(screen.getByText(/First Heading/i)).toBeInTheDocument();
    expect(screen.getByText(/Last Heading/i)).toBeInTheDocument();
    const sortBtn = screen.getByRole('button', { name: /col1\. activate to sort ascending/i });
    userEvent.click(sortBtn);
    await waitFor(() => expect(requestSort).toHaveBeenCalled());
  });

  it('specifies sort col and direction asc', async () => {
    const requestSort = jest.fn();
    const headers = ['col1'];
    const data = [
      {
        heading: 'Row 1 Data',
        isUrl: false,
        data: [
          {
            title: 'col1',
            value: '17',
          },
        ],
      },
    ];

    const sortConfig = {
      sortBy: 'col1',
      direction: 'asc',
      activePage: 1,
      offset: 0,
    };

    renderHorizontalTableWidget(
      headers,
      data,
      'First Heading',
      true,
      'Last Heading',
      sortConfig,
      requestSort
    );
    expect(screen.getByText(/First Heading/i)).toBeInTheDocument();
    expect(screen.getByText(/Last Heading/i)).toBeInTheDocument();

    const sortElement = screen.getByLabelText('col1. Activate to sort descending');
    expect(sortElement).toHaveClass('sortable asc');
  });

  it('properly displays a internal link in the table', async () => {
    const headers = ['col1'];
    const data = [
      {
        heading: 'Row 1 Data',
        isUrl: false,
        data: [
          {
            title: 'col1',
            value: 'Test Link',
            isUrl: true,
            link: 'example.com',
            isInternalLink: true,
            hideLinkIcon: true,
          },
        ],
      },
    ];

    renderHorizontalTableWidget(
      headers,
      data,
      'First Heading',
      false,
      'Last Heading',
      {},
      {},
      false,
      false
    );
    expect(screen.getByText(/First Heading/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Row 1 Data/i)[0]).toBeInTheDocument();
    const url = screen.getByText(/Test Link/i);
    expect(url).toHaveAttribute('href', '/example.com');
  });

  it('properly displays a external link in the table', async () => {
    const headers = ['col1'];
    const data = [
      {
        heading: 'Row 1 Data',
        isUrl: false,
        data: [
          {
            title: 'col1',
            value: 'Test Link',
            isUrl: true,
            link: 'http://external.example.com',
            isInternalLink: false,
            hideLinkIcon: true,
          },
        ],
      },
    ];

    renderHorizontalTableWidget(
      headers,
      data,
      'First Heading',
      false,
      'Last Heading',
      {},
      {},
      false,
      false
    );
    expect(screen.getByText(/First Heading/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Row 1 Data/i)[0]).toBeInTheDocument();
    const url = screen.getByText(/Test Link/i);
    expect(url).toHaveAttribute('href', 'http://external.example.com');
  });

  it('specifies sort col and direction desc', async () => {
    const requestSort = jest.fn();
    const headers = ['col1'];
    const data = [
      {
        heading: 'Row 1 Data',
        isUrl: false,
        data: [
          {
            title: 'col1',
            value: '17',
          },
        ],
      },
    ];

    const sortConfig = {
      sortBy: 'col1',
      direction: 'desc',
      activePage: 1,
      offset: 0,
    };

    renderHorizontalTableWidget(
      headers,
      data,
      'First Heading',
      true,
      'Last Heading',
      sortConfig,
      requestSort
    );
    expect(screen.getByText(/First Heading/i)).toBeInTheDocument();
    expect(screen.getByText(/Last Heading/i)).toBeInTheDocument();

    const sortElement = screen.getByLabelText('col1. Activate to sort ascending');
    expect(sortElement).toHaveClass('sortable desc');
  });

  it('shows checkboxes when enabled', async () => {
    const headers = ['col1'];
    const data = [
      {
        heading: 'Row 1 Data',
        isUrl: false,
        data: [
          {
            title: 'col1',
            value: '17',
          },
        ],
      },
    ];
    renderHorizontalTableWidget(
      headers,
      data,
      'First Heading',
      false,
      'Last Heading',
      {},
      {},
      true
    );
    expect(screen.getByText(/First Heading/i)).toBeInTheDocument();
    expect(screen.getByText(/Last Heading/i)).toBeInTheDocument();
    expect(screen.queryAllByRole('checkbox')).toHaveLength(2);
  });

  it('hides the total column when the hideTotal param is passed', async () => {
    const headers = ['col1', 'col2', 'col3'];
    const data = [
      {
        heading: 'Row 1 Data',
        isUrl: false,
        data: [
          {
            title: 'col1',
            value: '17',
          },
          {
            title: 'col2',
            value: '18',
          },
          {
            title: 'col3',
            value: '19',
          },
        ],
      },
    ];

    renderHorizontalTableWidget(
      headers,
      data,
      'First Heading',
      false,
      'Last Heading',
      {},
      {},
      false,
      false
    );
    expect(screen.getByText(/First Heading/i)).toBeInTheDocument();
    expect(screen.getByText(/col1/i, { selector: '.usa-sr-only' })).toBeInTheDocument();
    expect(screen.getByText(/col2/i, { selector: '.usa-sr-only' })).toBeInTheDocument();
    expect(screen.getByText(/col3/i, { selector: '.usa-sr-only' })).toBeInTheDocument();
    expect(screen.getAllByText(/Row 1 Data/i)[0]).toBeInTheDocument();
    expect(screen.getAllByText(/17/i)[0]).toBeInTheDocument();
    expect(screen.getAllByText(/18/i)[0]).toBeInTheDocument();
    expect(screen.getAllByText(/19/i)[0]).toBeInTheDocument();
    expect(screen.queryAllByText(/Last Heading/i).length).toBe(0);
  });

  it('hides the link icon when the hideLinkIcon param is passed', async () => {
    const headers = ['col1', 'col2', 'col3'];
    const data = [
      {
        heading: 'Row 1 Data',
        link: 'Row 1 Data',
        isUrl: true,
        hideLinkIcon: true,
        data: [
          {
            title: 'col1',
            value: '17',
          },
          {
            title: 'col2',
            value: '18',
          },
          {
            title: 'col3',
            value: '19',
          },
        ],
      },
    ];

    const { container } = renderHorizontalTableWidget(
      headers,
      data,
      'First Heading',
      false,
      'Last Heading',
      {},
      {},
      false,
      true
    );
    expect(container.querySelector('.fa-arrow-up-right-from-square')).toBeNull();
  });

  it('applies sticky class to the last data column when enabled', () => {
    const headers = ['col1', 'col2'];
    const data = [
      {
        heading: 'Row 1 Data',
        isUrl: false,
        data: [
          { title: 'col1', value: '17' },
          { title: 'col2', value: '18' },
        ],
      },
    ];

    const { container } = render(
      <Router history={history}>
        <HorizontalTableWidget
          headers={headers}
          data={data}
          firstHeading="First Heading"
          enableSorting={false}
          enableCheckboxes
          checkboxes={{}}
          setCheckboxes={() => {}}
          showTotalColumn={false}
          footerData={['', 'Total', '17', '18']}
          stickyLastDataColumn
        />
      </Router>
    );

    const stickyCells = container.querySelectorAll(
      '.smarthub-horizontal-table-sticky-last-data-column'
    );
    expect(stickyCells.length).toBeGreaterThan(0);
  });

  it('does not apply sticky class to last data column when actions column exists', () => {
    const headers = ['col1', 'col2'];
    const data = [
      {
        heading: 'Row 1 Data',
        isUrl: false,
        data: [
          { title: 'col1', value: '17' },
          { title: 'col2', value: '18' },
        ],
        actions: [{ label: 'Open', onClick: jest.fn() }],
      },
    ];

    const { container } = render(
      <Router history={history}>
        <HorizontalTableWidget
          headers={headers}
          data={data}
          firstHeading="First Heading"
          enableSorting={false}
          showTotalColumn={false}
          stickyLastDataColumn
        />
      </Router>
    );

    const stickyCells = container.querySelectorAll(
      '.smarthub-horizontal-table-sticky-last-data-column'
    );
    expect(stickyCells.length).toBe(0);
  });

  it('does not apply checkbox offset classes to footer for non-checkbox tables', () => {
    const headers = ['Number', 'Percentage'];
    const data = [
      {
        heading: 'In progress',
        data: [
          { title: 'Number', value: '24' },
          { title: 'Percentage', value: '35.82%' },
        ],
      },
    ];

    const { container } = render(
      <Router history={history}>
        <HorizontalTableWidget
          headers={headers}
          data={data}
          firstHeading="Status"
          showTotalColumn={false}
          footerData={['Total', '67', '100.00%']}
          anchorColumns
        />
      </Router>
    );

    expect(
      container.querySelectorAll('.smarthub-horizontal-table-footer-checkbox-column')
    ).toHaveLength(0);
    expect(
      container.querySelectorAll('.smarthub-horizontal-table-footer-first-column')
    ).toHaveLength(1);
  });

  it('does not make the first footer data cell sticky when checkboxes are disabled', () => {
    const headers = ['Aug 2025', 'Sep 2025'];
    const data = [
      {
        heading: 'Follow-up reviews with TTA',
        data: [
          { title: 'Aug 2025', value: '45' },
          { title: 'Sep 2025', value: '28' },
        ],
      },
    ];

    const { container } = render(
      <Router history={history}>
        <HorizontalTableWidget
          headers={headers}
          data={data}
          firstHeading="Follow-up reviews"
          showTotalColumn={false}
          footerData={['Total', '118', '92']}
          enableCheckboxes={false}
        />
      </Router>
    );

    const footerCells = container.querySelectorAll('tfoot td');

    expect(footerCells[0]).toHaveClass('smarthub-horizontal-table-footer-first-column');
    expect(footerCells[1]).not.toHaveClass('smarthub-horizontal-table-footer-first-column');
    expect(footerCells[1]).not.toHaveClass('smarthub-horizontal-table-footer-checkbox-column');
  });

  it('applies first column max width as a css variable when provided', () => {
    const headers = ['Number'];
    const data = [
      {
        heading: 'In progress',
        data: [{ title: 'Number', value: '24' }],
      },
    ];

    const { container } = render(
      <Router history={history}>
        <HorizontalTableWidget
          headers={headers}
          data={data}
          firstHeading="Status"
          showTotalColumn={false}
          firstColumnMaxWidth={260}
          anchorColumns
        />
      </Router>
    );

    const tableContainer = container.querySelector('.smarthub-horizontal-table-widget');
    expect(tableContainer).toHaveStyle('--smarthub-horizontal-table-first-column-max-width: 260px');
  });

  it('applies sticky class to total body cells when stickyLastColumn and showTotalColumn are both true', () => {
    const headers = ['col1', 'col2'];
    const data = [
      {
        heading: 'Row 1',
        id: 'row-1',
        data: [
          { title: 'col1', value: '10' },
          { title: 'col2', value: '20' },
          { title: 'Total', value: '30' },
        ],
      },
      {
        heading: 'Row 2',
        id: 'row-2',
        data: [
          { title: 'col1', value: '5' },
          { title: 'col2', value: '15' },
          { title: 'Total', value: '20' },
        ],
      },
    ];

    const { container } = render(
      <Router history={history}>
        <HorizontalTableWidget
          headers={headers}
          data={data}
          firstHeading="Category"
          lastHeading="Total"
          showTotalColumn
          stickyLastColumn
        />
      </Router>
    );

    const stickyBodyCells = container.querySelectorAll(
      'tbody td.smarthub-horizontal-table-last-column'
    );
    expect(stickyBodyCells.length).toBe(2);
    expect(stickyBodyCells[0]).not.toHaveClass('position-relative');
    expect(stickyBodyCells[0]).toHaveTextContent('30');
    expect(stickyBodyCells[1]).toHaveTextContent('20');
  });

  it('does not add sticky class to total cells when stickyLastColumn is false', () => {
    const headers = ['col1'];
    const data = [
      {
        heading: 'Row 1',
        id: 'row-1',
        data: [
          { title: 'col1', value: '10' },
          { title: 'Total', value: '10' },
        ],
      },
    ];

    const { container } = render(
      <Router history={history}>
        <HorizontalTableWidget
          headers={headers}
          data={data}
          firstHeading="Category"
          lastHeading="Total"
          showTotalColumn
          stickyLastColumn={false}
        />
      </Router>
    );

    const stickyBodyCells = container.querySelectorAll(
      'tbody td.smarthub-horizontal-table-last-column'
    );
    expect(stickyBodyCells.length).toBe(0);
  });

  it('applies correct footer classes with anchorColumns and enableCheckboxes', () => {
    const headers = ['Number', 'Percentage'];
    const data = [
      {
        heading: 'In progress',
        id: 'row-1',
        data: [
          { title: 'Number', value: '24' },
          { title: 'Percentage', value: '35.82%' },
        ],
      },
    ];

    const { container } = render(
      <Router history={history}>
        <HorizontalTableWidget
          headers={headers}
          data={data}
          firstHeading="Status"
          showTotalColumn={false}
          footerData={['', 'Total', '67', '100.00%']}
          anchorColumns
          enableCheckboxes
          checkboxes={{ 'row-1': false }}
          setCheckboxes={() => {}}
          selectAllIdPrefix="test-"
        />
      </Router>
    );

    const tableContainer = container.querySelector('.smarthub-horizontal-table-widget');
    expect(tableContainer).toHaveStyle(
      '--smarthub-horizontal-table-footer-first-column-left: 44px'
    );
    expect(
      container.querySelectorAll('.smarthub-horizontal-table-footer-checkbox-column')
    ).toHaveLength(1);
    expect(
      container.querySelectorAll('.smarthub-horizontal-table-footer-first-column')
    ).toHaveLength(1);
  });

  it('applies first column max width as a css variable when provided as a string', () => {
    const headers = ['Number'];
    const data = [
      {
        heading: 'In progress',
        data: [{ title: 'Number', value: '24' }],
      },
    ];

    const { container } = render(
      <Router history={history}>
        <HorizontalTableWidget
          headers={headers}
          data={data}
          firstHeading="Status"
          showTotalColumn={false}
          firstColumnMaxWidth="260px"
          anchorColumns
        />
      </Router>
    );

    const tableContainer = container.querySelector('.smarthub-horizontal-table-widget');
    expect(tableContainer).toHaveStyle('--smarthub-horizontal-table-first-column-max-width: 260px');
  });

  it('does not apply sticky class to total cells when actions column is present', () => {
    const headers = ['col1'];
    const data = [
      {
        heading: 'Row 1',
        id: 'row-1',
        data: [
          { title: 'col1', value: '10' },
          { title: 'Total', value: '30' },
        ],
        actions: [{ label: 'Open', onClick: jest.fn() }],
      },
    ];

    const { container } = render(
      <Router history={history}>
        <HorizontalTableWidget
          headers={headers}
          data={data}
          firstHeading="Category"
          lastHeading="Total"
          showTotalColumn
          stickyLastColumn
        />
      </Router>
    );

    // Total body cells must NOT be sticky when actions column is present
    const allStickyBodyCells = container.querySelectorAll(
      'tbody td.smarthub-horizontal-table-last-column'
    );
    const stickyTotalCells = Array.from(allStickyBodyCells).filter(
      (cell) => cell.textContent === '30'
    );
    expect(stickyTotalCells.length).toBe(0);

    // Actions body cells MUST be sticky
    expect(allStickyBodyCells.length).toBeGreaterThan(0);

    // Total header must NOT be sticky
    const totalTh = Array.from(container.querySelectorAll('thead th')).find((th) =>
      th.textContent.includes('Total')
    );
    expect(totalTh).not.toHaveClass('smarthub-horizontal-table-last-column');

    // Actions header MUST be sticky
    const actionsTh = Array.from(container.querySelectorAll('thead th')).find(
      (th) => th.getAttribute('aria-label') === 'context menu'
    );
    expect(actionsTh).toHaveClass('smarthub-horizontal-table-last-column');
  });

  it('toggles all checkboxes on when select-all is checked', async () => {
    const setCheckboxes = jest.fn();
    const data = [
      { id: 'row-1', heading: 'Row 1', data: [{ title: 'col1', value: '10' }] },
      { id: 'row-2', heading: 'Row 2', data: [{ title: 'col1', value: '20' }] },
    ];

    render(
      <Router history={history}>
        <HorizontalTableWidget
          headers={['col1']}
          data={data}
          firstHeading="Category"
          showTotalColumn={false}
          enableCheckboxes
          checkboxes={{ 'row-1': false, 'row-2': false }}
          setCheckboxes={setCheckboxes}
          selectAllIdPrefix="test-"
          sortConfig={{}}
          requestSort={() => {}}
        />
      </Router>
    );

    const selectAll = screen.getByLabelText('Select or de-select all');
    userEvent.click(selectAll);
    await waitFor(() => {
      expect(setCheckboxes).toHaveBeenCalledWith({ 'row-1': true, 'row-2': true });
    });
  });

  it('leaves the select-all cell empty when the table has its own select all control', () => {
    const data = [{ id: 'row-1', heading: 'Row 1', data: [{ title: 'col1', value: '10' }] }];

    render(
      <Router history={history}>
        <HorizontalTableWidget
          headers={['col1']}
          data={data}
          firstHeading="Category"
          showTotalColumn={false}
          enableCheckboxes
          hideHeaderCheckbox
          checkboxes={{ 'row-1': false }}
          setCheckboxes={jest.fn()}
          sortConfig={{}}
          requestSort={() => {}}
        />
      </Router>
    );

    expect(screen.queryByLabelText('Select or de-select all')).not.toBeInTheDocument();
    // the rows keep their own checkboxes
    expect(screen.getByRole('checkbox', { name: 'Select Row 1' })).toBeInTheDocument();
  });

  it('toggles all checkboxes off when select-all is unchecked', async () => {
    const setCheckboxes = jest.fn();
    const data = [{ id: 'row-1', heading: 'Row 1', data: [{ title: 'col1', value: '10' }] }];

    render(
      <Router history={history}>
        <HorizontalTableWidget
          headers={['col1']}
          data={data}
          firstHeading="Category"
          showTotalColumn={false}
          enableCheckboxes
          checkboxes={{ 'row-1': true }}
          setCheckboxes={setCheckboxes}
          selectAllIdPrefix="test-"
          sortConfig={{}}
          requestSort={() => {}}
        />
      </Router>
    );

    const selectAll = screen.getByLabelText('Select or de-select all');
    // First click checks all (sets internal allCheckBoxesChecked=true)
    userEvent.click(selectAll);
    // Second click unchecks all
    userEvent.click(selectAll);
    await waitFor(() => {
      const calls = setCheckboxes.mock.calls;
      const lastCall = calls[calls.length - 1][0];
      expect(lastCall).toEqual({ 'row-1': false });
    });
  });

  it('checks an individual row checkbox', async () => {
    const setCheckboxes = jest.fn();
    const data = [
      { id: 'row-1', heading: 'Row 1', title: 'Row 1', data: [{ title: 'col1', value: '10' }] },
    ];

    render(
      <Router history={history}>
        <HorizontalTableWidget
          headers={['col1']}
          data={data}
          firstHeading="Category"
          showTotalColumn={false}
          enableCheckboxes
          checkboxes={{ 'row-1': false }}
          setCheckboxes={setCheckboxes}
          selectAllIdPrefix="test-"
          sortConfig={{}}
          requestSort={() => {}}
        />
      </Router>
    );

    const rowCheckbox = screen.getByLabelText('Select Row 1');
    userEvent.click(rowCheckbox);
    await waitFor(() => {
      expect(setCheckboxes).toHaveBeenCalledWith({ 'row-1': true });
    });
  });

  it('deselects an individual row checkbox and unchecks select-all', async () => {
    const setCheckboxes = jest.fn();
    const data = [
      { id: 'row-1', heading: 'Row 1', title: 'Row 1', data: [{ title: 'col1', value: '10' }] },
    ];

    render(
      <Router history={history}>
        <HorizontalTableWidget
          headers={['col1']}
          data={data}
          firstHeading="Category"
          showTotalColumn={false}
          enableCheckboxes
          checkboxes={{ 'row-1': true }}
          setCheckboxes={setCheckboxes}
          selectAllIdPrefix="test-"
          sortConfig={{}}
          requestSort={() => {}}
        />
      </Router>
    );

    // Every row on this page is selected, so select-all reads as checked.
    expect(screen.getByLabelText('Select or de-select all')).toBeChecked();

    userEvent.click(screen.getByLabelText('Select Row 1'));

    await waitFor(() => {
      expect(setCheckboxes).toHaveBeenCalledWith({ 'row-1': false });
    });
  });

  it('renders headers specified as objects with displayName and name', () => {
    const headers = [{ displayName: 'Count', name: 'count_col' }];
    const data = [
      {
        heading: 'Row 1',
        data: [{ title: 'count_col', value: '5' }],
      },
    ];

    render(
      <Router history={history}>
        <HorizontalTableWidget
          headers={headers}
          data={data}
          firstHeading="Category"
          showTotalColumn={false}
          sortConfig={{}}
          requestSort={() => {}}
        />
      </Router>
    );

    expect(screen.getByText('Count')).toBeInTheDocument();
    expect(screen.getByText('count_col', { selector: '.usa-sr-only' })).toBeInTheDocument();
  });

  it('renders sortable headers specified as objects with displayName and name', () => {
    const headers = [{ displayName: 'Count', name: 'count_col' }];
    const data = [
      {
        heading: 'Row 1',
        data: [{ title: 'count_col', value: '5' }],
      },
    ];
    const requestSort = jest.fn();

    render(
      <Router history={history}>
        <HorizontalTableWidget
          headers={headers}
          data={data}
          firstHeading="Category"
          showTotalColumn={false}
          enableSorting
          sortConfig={{ sortBy: '', direction: '', activePage: 1 }}
          requestSort={requestSort}
        />
      </Router>
    );

    const sortBtn = screen.getByRole('button', { name: /count.*activate to sort/i });
    expect(sortBtn).toBeInTheDocument();
    userEvent.click(sortBtn);
    expect(requestSort).toHaveBeenCalledWith('count_col');
  });

  it('renders spacer column in header, body, and footer when showSpacerColumn is true', () => {
    const data = [{ heading: 'Row 1', data: [{ title: 'col1', value: '10' }] }];

    const { container } = render(
      <Router history={history}>
        <HorizontalTableWidget
          headers={['col1']}
          data={data}
          firstHeading="Category"
          showTotalColumn={false}
          showSpacerColumn
          footerData={['Total', '10']}
          sortConfig={{}}
          requestSort={() => {}}
        />
      </Router>
    );

    const spacers = container.querySelectorAll('.smarthub-horizontal-table-spacer-column');
    // Header + body + footer = at least 3
    expect(spacers.length).toBeGreaterThanOrEqual(3);
  });

  it('applies sticky first column class to the first heading when stickyFirstColumn is true', () => {
    const data = [{ heading: 'Row 1', data: [{ title: 'col1', value: '10' }] }];

    const { container } = render(
      <Router history={history}>
        <HorizontalTableWidget
          headers={['col1']}
          data={data}
          firstHeading="Category"
          showTotalColumn={false}
          stickyFirstColumn
          sortConfig={{}}
          requestSort={() => {}}
        />
      </Router>
    );

    const firstTh = container.querySelector('thead th');
    expect(firstTh).toHaveClass('smarthub-horizontal-table--sticky-first-column');
  });

  it('renders actions column with sticky class when stickyLastColumn=true and actions exist', () => {
    const data = [
      {
        heading: 'Row 1',
        title: 'Row 1',
        id: 'row-1',
        data: [{ title: 'col1', value: '10' }],
        actions: [{ label: 'Edit', onClick: jest.fn() }],
      },
    ];

    const { container } = render(
      <Router history={history}>
        <HorizontalTableWidget
          headers={['col1']}
          data={data}
          firstHeading="Category"
          showTotalColumn={false}
          stickyLastColumn
          enableCheckboxes
          checkboxes={{ 'row-1': false }}
          setCheckboxes={() => {}}
          sortConfig={{}}
          requestSort={() => {}}
        />
      </Router>
    );

    // Actions header th must have the sticky class
    const actionsTh = container.querySelector('th[aria-label="context menu"]');
    expect(actionsTh).toHaveClass('smarthub-horizontal-table-last-column');

    // Actions body td must also have sticky class
    const stickyBodyCells = container.querySelectorAll(
      'tbody td.smarthub-horizontal-table-last-column'
    );
    expect(stickyBodyCells.length).toBeGreaterThan(0);
  });

  describe('selection across pages', () => {
    const pageOne = [
      { id: 'row-1', heading: 'Row 1', title: 'Row 1', data: [{ title: 'col1', value: '10' }] },
      { id: 'row-2', heading: 'Row 2', title: 'Row 2', data: [{ title: 'col1', value: '20' }] },
    ];

    const pageTwo = [
      { id: 'row-3', heading: 'Row 3', title: 'Row 3', data: [{ title: 'col1', value: '30' }] },
      { id: 'row-4', heading: 'Row 4', title: 'Row 4', data: [{ title: 'col1', value: '40' }] },
    ];

    // Mirrors how the paginated tables own the selection map and hand it to the widget.
    const Harness = ({ data, onSelectionChange }) => {
      const [checkboxes, setCheckboxes] = React.useState({});

      React.useEffect(() => {
        onSelectionChange(checkboxes);
      }, [checkboxes, onSelectionChange]);

      return (
        <Router history={history}>
          <HorizontalTableWidget
            headers={['col1']}
            data={data}
            firstHeading="Category"
            showTotalColumn={false}
            enableCheckboxes
            checkboxes={checkboxes}
            setCheckboxes={setCheckboxes}
            selectAllIdPrefix="test-"
            sortConfig={{}}
            requestSort={() => {}}
          />
        </Router>
      );
    };

    const selectedIds = (selection) => Object.keys(selection).filter((id) => selection[id]);

    it('keeps a row selected after the page changes', async () => {
      let selection = {};
      const onSelectionChange = (next) => {
        selection = next;
      };

      const { rerender } = render(<Harness data={pageOne} onSelectionChange={onSelectionChange} />);

      userEvent.click(screen.getByLabelText('Select Row 1'));
      await waitFor(() => expect(selectedIds(selection)).toEqual(['row-1']));

      // Paginate: same widget, new rows.
      rerender(<Harness data={pageTwo} onSelectionChange={onSelectionChange} />);

      userEvent.click(screen.getByLabelText('Select Row 3'));
      await waitFor(() => expect(selectedIds(selection).sort()).toEqual(['row-1', 'row-3']));

      // And back to the first page — the original selection is still checked.
      rerender(<Harness data={pageOne} onSelectionChange={onSelectionChange} />);
      expect(screen.getByLabelText('Select Row 1')).toBeChecked();
      expect(screen.getByLabelText('Select Row 2')).not.toBeChecked();
    });

    it('select all only applies to the current page and preserves other pages', async () => {
      let selection = {};
      const onSelectionChange = (next) => {
        selection = next;
      };

      const { rerender } = render(<Harness data={pageOne} onSelectionChange={onSelectionChange} />);

      userEvent.click(screen.getByLabelText('Select Row 1'));
      await waitFor(() => expect(selectedIds(selection)).toEqual(['row-1']));

      rerender(<Harness data={pageTwo} onSelectionChange={onSelectionChange} />);

      // Select all on page two must not clear the page one selection.
      userEvent.click(screen.getByLabelText('Select or de-select all'));
      await waitFor(() =>
        expect(selectedIds(selection).sort()).toEqual(['row-1', 'row-3', 'row-4'])
      );
    });

    it('checks select all only when every row on the current page is selected', async () => {
      const onSelectionChange = () => {};

      render(<Harness data={pageOne} onSelectionChange={onSelectionChange} />);

      const selectAll = screen.getByLabelText('Select or de-select all');
      expect(selectAll).not.toBeChecked();

      userEvent.click(screen.getByLabelText('Select Row 1'));
      await waitFor(() => expect(selectAll).not.toBeChecked());

      userEvent.click(screen.getByLabelText('Select Row 2'));
      await waitFor(() => expect(selectAll).toBeChecked());
    });
  });
  describe('sort keys', () => {
    const renderSortable = (props) => {
      const requestSort = jest.fn();
      render(
        <Router history={history}>
          <HorizontalTableWidget
            headers={['Activity name', { displayName: 'Session name', name: 'sessionName' }]}
            data={[]}
            firstHeading="Report&nbsp;ID"
            showTotalColumn={false}
            enableSorting
            sortConfig={{ sortBy: '', direction: '', activePage: 1 }}
            requestSort={requestSort}
            {...props}
          />
        </Router>
      );
      return requestSort;
    };

    it.each([
      [/activity name\. activate/i, 'Activity_name'],
      [/session name\. activate/i, 'sessionName'],
      [/report.id\. activate/i, 'Report_ID'],
    ])('sends an underscored key unless a name is given (%s)', (label, sortKey) => {
      const requestSort = renderSortable();
      userEvent.click(screen.getByRole('button', { name: label }));
      expect(requestSort).toHaveBeenCalledWith(sortKey);
    });

    it('uses firstHeadingSortKey for the first column when given', () => {
      const requestSort = renderSortable({ firstHeadingSortKey: 'eventId' });
      userEvent.click(screen.getByRole('button', { name: /report.id\. activate/i }));
      expect(requestSort).toHaveBeenCalledWith('eventId');
    });

    it('marks the active column when the stored sort key uses spaces', () => {
      renderSortable({ sortConfig: { sortBy: 'Activity name', direction: 'asc', activePage: 1 } });
      expect(screen.getByRole('button', { name: /activity name\. activate/i })).toHaveClass(
        'sortable asc'
      );
    });

    it('hides the sort button for object headers listed in hiddenSortIndicators', () => {
      renderSortable({
        sortConfig: { sortBy: '', direction: '', hiddenSortIndicators: ['Session name'] },
      });
      expect(screen.queryByRole('button', { name: /session name\. activate/i })).toBeNull();
    });
  });
});
