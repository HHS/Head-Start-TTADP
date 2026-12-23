import '@testing-library/jest-dom';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SCOPE_IDS } from '@ttahub/common';
import fetchMock from 'fetch-mock';
import React from 'react';
import { MemoryRouter, Route } from 'react-router-dom';
import UserContext from '../../../UserContext';
import { blobToCsvDownload } from '../../../utils';
import ActiveTtaRequestsTable from '../ActiveTtaRequestsTable';

jest.mock('../../../utils', () => ({
  ...jest.requireActual('../../../utils'),
  blobToCsvDownload: jest.fn(),
}));

const RECIPIENT_ID = '45';
const REGION_ID = '2';
const RECIPIENT_PATH = `/recipient-tta-records/${RECIPIENT_ID}/region/${REGION_ID}`;
const RECIPIENT_URL = `/api/tta-requests/region/${REGION_ID}/recipient/${RECIPIENT_ID}`;
const ALL_REGIONS_URL = 'begin:/api/tta-requests?';

const RECIPIENTS = [
  { id: 4001, name: 'Children and Families First' },
  { id: 4002, name: "Children's Council, Inc." },
  { id: 4003, name: 'Willow Street Development' },
];

const STATES = ['DE', 'CA', 'OH'];

/** a draft as the list endpoints return it; the higher n, the more recently it was created */
const apiRequest = (n, overrides = {}) => ({
  id: 100 + n,
  displayId: `R14-REQ-${100 + n}`,
  regionId: 14,
  recipientId: RECIPIENTS[n % 3].id,
  status: 'draft',
  // midday UTC, so the date reads the same in every US time zone
  createdAt: `2026-06-${String(n).padStart(2, '0')}T16:00:00.000Z`,
  creator: { id: 1, name: 'Rachel Green' },
  reviewer: { id: 2, name: 'Ross Geller' },
  recipient: RECIPIENTS[n % 3],
  goalTemplate: {
    id: 3,
    templateName: 'The recipient will develop and implement a plan to correct its findings.',
    standard: 'Monitoring',
  },
  grants: [{ id: n, stateCode: STATES[n % 3] }],
  ...overrides,
});

const TWELVE_REQUESTS = Array.from({ length: 12 }, (_, i) => apiRequest(i + 1));
const NEWEST = TWELVE_REQUESTS[11];

const listOf = (rows) => ({ count: rows.length, rows });

// the creator of the requests apiRequest makes
const CREATOR = { id: 1 };

const renderTable = (rows = TWELVE_REQUESTS, canCreate = true, user = CREATOR) => {
  fetchMock.get(RECIPIENT_URL, listOf(rows));
  render(
    <UserContext.Provider value={{ user }}>
      <MemoryRouter>
        <ActiveTtaRequestsTable
          recipientId={RECIPIENT_ID}
          regionId={REGION_ID}
          canCreate={canCreate}
        />
      </MemoryRouter>
    </UserContext.Provider>
  );
};

const rowRequestIds = () =>
  screen
    .getAllByRole('row')
    .slice(1) // drop the header row
    .map((row) => within(row).getAllByRole('cell')[0].textContent);

const waitForRows = () => screen.findByRole('table');

// jsdom's Blob has no text(), so read it the long way around
const readBlob = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsText(blob);
  });

const openActionsMenu = () =>
  userEvent.click(screen.getByRole('button', { name: /open actions for active tta requests/i }));

describe('ActiveTtaRequestsTable', () => {
  afterEach(() => {
    fetchMock.restore();
    window.sessionStorage.clear();
    jest.clearAllMocks();
  });

  it("fetches the recipient's requests from the API", async () => {
    renderTable();
    await waitForRows();

    expect(fetchMock.called(RECIPIENT_URL)).toBe(true);
  });

  it('renders every column', async () => {
    renderTable();
    await waitForRows();

    expect(screen.getByRole('heading', { name: 'Active TTA requests' })).toBeVisible();

    [
      'Request ID',
      'Created date',
      'Goal',
      'Reviewer',
      'Approver',
      'Assigned staff',
      'Status',
    ].forEach((column) => {
      expect(screen.getByRole('columnheader', { name: new RegExp(column, 'i') })).toBeVisible();
    });
  });

  it('sorts by created date descending by default', async () => {
    renderTable();
    await waitForRows();

    expect(rowRequestIds()[0]).toBe(NEWEST.displayId);
    expect(screen.getByRole('columnheader', { name: /created date/i })).toHaveAttribute(
      'aria-sort',
      'descending'
    );
  });

  it('sorts when a column header is clicked', async () => {
    renderTable();
    await waitForRows();

    await userEvent.click(screen.getByRole('button', { name: /^request id/i }));

    expect(screen.getByRole('columnheader', { name: /request id/i })).toHaveAttribute(
      'aria-sort',
      'ascending'
    );
    expect(rowRequestIds()[0]).toBe('R14-REQ-101');

    await userEvent.click(screen.getByRole('button', { name: /^request id/i }));

    expect(screen.getByRole('columnheader', { name: /request id/i })).toHaveAttribute(
      'aria-sort',
      'descending'
    );
    expect(rowRequestIds()[0]).toBe('R14-REQ-112');
  });

  it('paginates the requests', async () => {
    renderTable();
    await waitForRows();

    expect(rowRequestIds()).toHaveLength(10);
    expect(screen.getByTestId('pagination-card-count-header')).toHaveTextContent('1-10 of 12');

    await userEvent.click(screen.getByRole('button', { name: /page 2/i }));

    expect(rowRequestIds()).toHaveLength(2);
  });

  it('changes the number of rows shown per page', async () => {
    renderTable();
    await waitForRows();

    await userEvent.selectOptions(screen.getByTestId('perPage'), 'all');

    expect(rowRequestIds()).toHaveLength(12);
  });

  it('fills the cells from the request, leaving what a draft lacks blank', async () => {
    renderTable();
    await waitForRows();

    const cells = within(screen.getAllByRole('row')[1]).getAllByRole('cell');

    expect(cells[1]).toHaveTextContent('06/12/2026');
    expect(cells[2]).toHaveTextContent('Monitoring');
    expect(cells[3]).toHaveTextContent('Ross Geller');
    // a draft has no approver or assigned staff yet
    expect(cells[4]).toHaveTextContent('-');
    expect(cells[5]).toHaveTextContent('-');
    expect(cells[6]).toHaveTextContent('Draft');
  });

  it('leaves the goal and reviewer blank when the draft has none yet', async () => {
    renderTable([apiRequest(1, { goalTemplate: null, reviewer: null })]);
    await waitForRows();

    const cells = within(screen.getAllByRole('row')[1]).getAllByRole('cell');

    expect(cells[2]).toHaveTextContent('-');
    expect(cells[3]).toHaveTextContent('-');
  });

  it("shows the goal's category rather than its full name", async () => {
    renderTable();
    await waitForRows();

    const goalCell = within(screen.getAllByRole('row')[1]).getAllByRole('cell')[2];

    expect(goalCell).toHaveTextContent(/^Monitoring$/);
  });

  it('leaves the goal blank when its template has no category', async () => {
    renderTable([
      apiRequest(1, { goalTemplate: { id: 4, templateName: 'A goal', standard: null } }),
    ]);
    await waitForRows();

    const goalCell = within(screen.getAllByRole('row')[1]).getAllByRole('cell')[2];

    expect(goalCell).toHaveTextContent(/^-$/);
  });

  it('links the request id and the draft status back into the request', async () => {
    renderTable();
    await waitForRows();

    const firstRow = screen.getAllByRole('row')[1];

    expect(within(firstRow).getByRole('link', { name: NEWEST.displayId })).toHaveAttribute(
      'href',
      `${RECIPIENT_PATH}/tta-request/${NEWEST.id}`
    );
    expect(within(firstRow).getByRole('link', { name: 'Draft' })).toHaveAttribute(
      'href',
      `${RECIPIENT_PATH}/tta-request/${NEWEST.id}`
    );
  });

  it('links a submitted request id to its read-only view, and leaves its status unlinked', async () => {
    renderTable([apiRequest(1, { status: 'submitted', submittedAt: '2026-06-02T16:00:00.000Z' })]);
    await waitForRows();

    const firstRow = screen.getAllByRole('row')[1];

    expect(within(firstRow).getByRole('link', { name: 'R14-REQ-101' })).toHaveAttribute(
      'href',
      `${RECIPIENT_PATH}/tta-request/view/101`
    );
    expect(within(firstRow).getByText('TTAC/Manager review pending')).toBeVisible();
    expect(
      within(firstRow).queryByRole('link', { name: 'TTAC/Manager review pending' })
    ).toBeNull();
  });

  it('shows a submitted request as needing action to its reviewer, linked to its review', async () => {
    renderTable(
      [apiRequest(1, { status: 'submitted', submittedAt: '2026-06-02T16:00:00.000Z' })],
      true,
      { id: 2 }
    );
    await waitForRows();

    const firstRow = screen.getAllByRole('row')[1];

    expect(within(firstRow).getByRole('link', { name: 'Needs action' })).toHaveAttribute(
      'href',
      `${RECIPIENT_PATH}/tta-request/view/101`
    );
    expect(within(firstRow).queryByText('TTAC/Manager review pending')).toBeNull();
    expect(within(firstRow).getByRole('link', { name: 'R14-REQ-101' })).toHaveAttribute(
      'href',
      `${RECIPIENT_PATH}/tta-request/view/101`
    );
  });

  it('shows a submitted request as pending review to anyone other than its reviewer', async () => {
    renderTable(
      [apiRequest(1, { status: 'submitted', submittedAt: '2026-06-02T16:00:00.000Z' })],
      true,
      { id: 3 }
    );
    await waitForRows();

    const firstRow = screen.getAllByRole('row')[1];

    expect(within(firstRow).getByText('TTAC/Manager review pending')).toBeVisible();
    expect(within(firstRow).queryByText('Needs action')).toBeNull();
  });

  it('shows a request awaiting approval, linked to its read-only view', async () => {
    renderTable([apiRequest(1, { status: 'awaiting_approval' })]);
    await waitForRows();

    const firstRow = screen.getAllByRole('row')[1];

    expect(within(firstRow).getByText('COR approval pending')).toBeVisible();
    expect(within(firstRow).getByRole('link', { name: 'R14-REQ-101' })).toHaveAttribute(
      'href',
      `${RECIPIENT_PATH}/tta-request/view/101`
    );
  });

  it('links a request sent back for changes into the form for its creator', async () => {
    renderTable([apiRequest(1, { status: 'needs_action' })]);
    await waitForRows();

    const firstRow = screen.getAllByRole('row')[1];

    expect(within(firstRow).getByRole('link', { name: 'R14-REQ-101' })).toHaveAttribute(
      'href',
      `${RECIPIENT_PATH}/tta-request/101`
    );
    expect(within(firstRow).getByRole('link', { name: 'Needs action' })).toHaveAttribute(
      'href',
      `${RECIPIENT_PATH}/tta-request/101`
    );
  });

  it('shows the approver and links a request awaiting approval to its COR', async () => {
    renderTable(
      [
        apiRequest(1, {
          status: 'awaiting_approval',
          approvers: [{ id: 1, userId: 5, status: null, user: { id: 5, name: 'Chandler Bing' } }],
        }),
      ],
      true,
      { id: 5 }
    );
    await waitForRows();

    const firstRow = screen.getAllByRole('row')[1];

    expect(within(firstRow).getByText('Chandler Bing')).toBeVisible();
    expect(within(firstRow).getByRole('link', { name: 'Needs action' })).toHaveAttribute(
      'href',
      `${RECIPIENT_PATH}/tta-request/view/101`
    );
  });

  it('shows the staff the reviewer assigned to a request awaiting approval', async () => {
    renderTable([
      apiRequest(1, {
        status: 'awaiting_approval',
        approvers: [{ id: 1, userId: 5, status: null, user: { id: 5, name: 'Chandler Bing' } }],
        assignedStaff: [
          { id: 7, name: 'Monica Geller' },
          { id: 8, name: 'Phoebe Buffay' },
        ],
      }),
    ]);
    await waitForRows();

    const cells = within(screen.getAllByRole('row')[1]).getAllByRole('cell');
    // Request ID, Created date, Goal, Reviewer, Approver, Assigned staff, Status
    expect(cells[5]).toHaveTextContent('Monica Geller, Phoebe Buffay');
  });

  it('leaves assigned staff blank when the list has none for the request', async () => {
    renderTable([apiRequest(1, { status: 'submitted', assignedStaff: [] })]);
    await waitForRows();

    const cells = within(screen.getAllByRole('row')[1]).getAllByRole('cell');
    expect(cells[5]).toHaveTextContent('-');
  });

  it('links a request the COR sent back to its reviewer', async () => {
    renderTable(
      [
        apiRequest(1, {
          status: 'awaiting_approval',
          approvers: [
            { id: 1, userId: 5, status: 'needs_action', user: { id: 5, name: 'Chandler Bing' } },
          ],
        }),
      ],
      true,
      { id: 2 }
    );
    await waitForRows();

    const firstRow = screen.getAllByRole('row')[1];

    expect(within(firstRow).getByRole('link', { name: 'Needs action' })).toHaveAttribute(
      'href',
      `${RECIPIENT_PATH}/tta-request/view/101`
    );
  });

  it('links a request sent back for changes to its read-only view for anyone else', async () => {
    renderTable([apiRequest(1, { status: 'needs_action' })], true, { id: 2 });
    await waitForRows();

    const firstRow = screen.getAllByRole('row')[1];

    expect(within(firstRow).getByRole('link', { name: 'R14-REQ-101' })).toHaveAttribute(
      'href',
      `${RECIPIENT_PATH}/tta-request/view/101`
    );
    expect(within(firstRow).getByText('Pending changes')).toBeVisible();
    expect(within(firstRow).queryByRole('link', { name: 'Pending changes' })).toBeNull();
  });

  it('links a request sent back for changes into the form for an admin', async () => {
    renderTable([apiRequest(1, { status: 'needs_action' })], true, {
      id: 2,
      permissions: [{ scopeId: SCOPE_IDS.ADMIN, regionId: 14 }],
    });
    await waitForRows();

    const firstRow = screen.getAllByRole('row')[1];

    expect(within(firstRow).getByRole('link', { name: 'R14-REQ-101' })).toHaveAttribute(
      'href',
      `${RECIPIENT_PATH}/tta-request/101`
    );
    expect(within(firstRow).getByRole('link', { name: 'Pending changes' })).toHaveAttribute(
      'href',
      `${RECIPIENT_PATH}/tta-request/101`
    );
  });

  it('links a request sent back for changes to its read-only view without a user', async () => {
    renderTable([apiRequest(1, { status: 'needs_action' })], true, null);
    await waitForRows();

    const firstRow = screen.getAllByRole('row')[1];

    expect(within(firstRow).getByRole('link', { name: 'R14-REQ-101' })).toHaveAttribute(
      'href',
      `${RECIPIENT_PATH}/tta-request/view/101`
    );
  });

  it('freezes the status column to the right of the table when no row has actions', async () => {
    renderTable(
      TWELVE_REQUESTS.map((request) => ({ ...request, status: 'submitted' })),
      true,
      {
        id: 99,
      }
    );
    await waitForRows();

    expect(screen.getByRole('columnheader', { name: /status/i })).toHaveClass(
      'smarthub-horizontal-table-sticky-last-data-column'
    );

    const firstRow = screen.getAllByRole('row')[1];
    const statusCell = within(firstRow).getAllByRole('cell').slice(-1)[0];

    expect(statusCell).toHaveClass('smarthub-horizontal-table-sticky-last-data-column');
    expect(statusCell).toHaveTextContent('TTAC/Manager review pending');
  });

  describe('row actions', () => {
    const ONE_DRAFT = [apiRequest(1)];
    const DELETE_URL = `/api/tta-requests/${ONE_DRAFT[0].id}`;
    const rowActionsButton = () =>
      screen.getByRole('button', { name: `Actions for ${ONE_DRAFT[0].displayId}` });
    const openRowActions = () => userEvent.click(rowActionsButton());
    const deleteModal = () => document.getElementById('DeleteTtaRequestModal');
    // each menu item is a button inside the menuitem
    const chooseRowAction = (action) =>
      userEvent.click(within(screen.getByRole('menu')).getByRole('button', { name: action }));

    it.each(['draft', 'submitted', 'needs_action'])(
      'offers the creator View and Delete on a request that is %s',
      async (status) => {
        renderTable([apiRequest(1, { status })]);
        await waitForRows();

        await openRowActions();

        const menu = screen.getByRole('menu');
        expect(
          within(menu)
            .getAllByRole('menuitem')
            .map((item) => item.textContent)
        ).toEqual(['View', 'Delete']);
      }
    );

    it.each([
      { status: 'awaiting_approval' },
      { status: 'submitted', approvers: [{ userId: 4 }] },
      { status: 'needs_action', approvers: [{ userId: 4 }] },
    ])('offers no actions after the request is sent to a COR: %o', async (request) => {
      renderTable([apiRequest(1, request)]);
      await waitForRows();

      expect(screen.queryByRole('button', { name: /^actions for/i })).toBeNull();
    });

    it('keeps the actions column frozen to the right of the table', async () => {
      renderTable(ONE_DRAFT);
      await waitForRows();

      expect(screen.getByRole('columnheader', { name: 'context menu' })).toHaveClass(
        'smarthub-horizontal-table-last-column'
      );
    });

    it("offers no actions on someone else's request", async () => {
      renderTable(
        [apiRequest(1, { status: 'submitted' }), apiRequest(2, { creator: { id: 5, name: 'X' } })],
        true,
        { id: 99 }
      );
      await waitForRows();

      expect(screen.queryByRole('button', { name: /^actions for/i })).toBeNull();
    });

    it("offers actions only on the user's own requests, keeping the other rows aligned", async () => {
      renderTable([
        apiRequest(1),
        apiRequest(2, { status: 'submitted', creator: { id: 5, name: 'Monica Geller' } }),
      ]);
      await waitForRows();

      expect(screen.getByRole('button', { name: 'Actions for R14-REQ-101' })).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Actions for R14-REQ-102' })).toBeNull();

      const columnCount = screen.getAllByRole('columnheader').length;
      screen
        .getAllByRole('row')
        .slice(1)
        .forEach((row) => expect(row.querySelectorAll('td')).toHaveLength(columnCount));
    });

    it('views the request where its id links to', async () => {
      fetchMock.get(RECIPIENT_URL, listOf(ONE_DRAFT));
      render(
        <UserContext.Provider value={{ user: CREATOR }}>
          <MemoryRouter initialEntries={[RECIPIENT_PATH]}>
            <ActiveTtaRequestsTable recipientId={RECIPIENT_ID} regionId={REGION_ID} canCreate />
            <Route
              path="*"
              render={({ location }) => <div data-testid="location">{location.pathname}</div>}
            />
          </MemoryRouter>
        </UserContext.Provider>
      );
      await waitForRows();

      await openRowActions();
      await chooseRowAction('View');

      expect(screen.getByTestId('location')).toHaveTextContent(
        `${RECIPIENT_PATH}/tta-request/${ONE_DRAFT[0].id}`
      );
    });

    it('asks the creator to confirm before deleting', async () => {
      renderTable(ONE_DRAFT);
      await waitForRows();

      await openRowActions();
      await chooseRowAction('Delete');

      expect(deleteModal()).toHaveClass('is-visible');
      const modal = within(deleteModal());
      expect(
        modal.getByRole('heading', { name: 'Are you sure you want to delete the request?' })
      ).toBeVisible();
      expect(modal.getByText('This action cannot be undone.')).toBeVisible();
      expect(modal.getByRole('button', { name: 'Confirm delete' })).toHaveTextContent('Delete');
      expect(modal.getByRole('button', { name: 'Cancel' })).toBeVisible();
    });

    it('leaves the request alone when the creator cancels', async () => {
      fetchMock.delete(DELETE_URL, 204);
      renderTable(ONE_DRAFT);
      await waitForRows();

      await openRowActions();
      await chooseRowAction('Delete');
      await userEvent.click(within(deleteModal()).getByRole('button', { name: 'Cancel' }));

      expect(fetchMock.called(DELETE_URL)).toBe(false);
      expect(rowRequestIds()).toEqual([ONE_DRAFT[0].displayId]);
    });

    it('deletes the request once confirmed, and drops it from the table', async () => {
      fetchMock.delete(DELETE_URL, 204);
      renderTable(ONE_DRAFT);
      await waitForRows();

      await openRowActions();
      await chooseRowAction('Delete');
      fetchMock.get(RECIPIENT_URL, listOf([]), { overwriteRoutes: true });
      await userEvent.click(within(deleteModal()).getByRole('button', { name: 'Confirm delete' }));

      expect(fetchMock.called(DELETE_URL, { method: 'DELETE' })).toBe(true);
      expect(
        await screen.findByRole('heading', { name: "You're all caught up!", level: 3 })
      ).toBeVisible();
    });

    it("says when the request couldn't be deleted", async () => {
      fetchMock.delete(DELETE_URL, 500);
      renderTable(ONE_DRAFT);
      await waitForRows();

      await openRowActions();
      await chooseRowAction('Delete');
      await userEvent.click(within(deleteModal()).getByRole('button', { name: 'Confirm delete' }));

      expect(await screen.findByText('Unable to delete the TTA request.')).toBeVisible();
      expect(rowRequestIds()).toEqual([ONE_DRAFT[0].displayId]);
    });
  });

  it('renders the actions menu', async () => {
    renderTable();
    await waitForRows();

    await openActionsMenu();

    expect(screen.getByRole('button', { name: /export table/i })).toBeVisible();
  });

  it('exports every row, not just the page being displayed', async () => {
    renderTable();
    await waitForRows();

    await openActionsMenu();
    await userEvent.click(screen.getByRole('button', { name: /export table/i }));

    expect(blobToCsvDownload).toHaveBeenCalledWith(expect.any(Blob), 'active-tta-requests.csv');

    const [blob] = blobToCsvDownload.mock.calls[0];
    const csv = await readBlob(blob);
    const rows = csv.split('\n');

    // a header row plus every request
    expect(rows).toHaveLength(13);
    expect(rows[0]).toBe('Request ID,Created date,Goal,Reviewer,Approver,Assigned staff,Status');
    expect(rows[1]).toBe('R14-REQ-112,06/12/2026,Monitoring,Ross Geller,,,Draft');
  });

  it("says the requests couldn't load, rather than that there are none", async () => {
    fetchMock.get(RECIPIENT_URL, 500);
    render(
      <MemoryRouter>
        <ActiveTtaRequestsTable recipientId={RECIPIENT_ID} regionId={REGION_ID} />
      </MemoryRouter>
    );

    expect(await screen.findByText('Unable to load TTA requests.')).toBeVisible();
    expect(screen.queryByText("You're all caught up!")).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('offers to start a request when there are none', async () => {
    renderTable([]);

    // the title bar survives, everything table shaped does not
    expect(
      await screen.findByRole('heading', { name: "You're all caught up!", level: 3 })
    ).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Active TTA requests', level: 2 })).toBeVisible();
    expect(screen.getByText('Would you like to begin a new TTA request?')).toBeVisible();

    const newRequest = screen.getByRole('link', { name: 'New TTA request' });
    expect(newRequest).toBeVisible();

    // the empty state starts a request for the recipient whose record this is
    expect(newRequest).toHaveAttribute('href', `${RECIPIENT_PATH}/tta-request/new`);

    expect(screen.queryByRole('table')).toBeNull();
    expect(
      screen.queryByRole('button', { name: /open actions for active tta requests/i })
    ).toBeNull();
  });

  it("doesn't offer to start a request to someone who can't create one", async () => {
    renderTable([], false);

    expect(
      await screen.findByRole('heading', { name: "You're all caught up!", level: 3 })
    ).toBeVisible();
    expect(screen.queryByText('Would you like to begin a new TTA request?')).toBeNull();
    expect(screen.queryByRole('link', { name: 'New TTA request' })).toBeNull();
  });

  describe('with the recipient columns', () => {
    const REGION_FILTERS = [{ id: '1', topic: 'region', condition: 'is', query: '14' }];

    const renderAllRegionsTable = (rows = TWELVE_REQUESTS) => {
      fetchMock.get(ALL_REGIONS_URL, listOf(rows));
      render(
        <MemoryRouter>
          <ActiveTtaRequestsTable showRecipientColumns filters={REGION_FILTERS} canCreate />
        </MemoryRouter>
      );
    };

    it("fetches the requests in the page's filtered regions", async () => {
      renderAllRegionsTable();
      await waitForRows();

      expect(fetchMock.lastUrl(ALL_REGIONS_URL)).toBe('/api/tta-requests?region.in[]=14');
    });

    it('renders the recipient, region and creator columns alongside the rest', async () => {
      renderAllRegionsTable();
      await waitForRows();

      [
        'Request ID',
        'Recipient',
        'Region',
        'Created date',
        'Creator',
        'Goal',
        'State',
        'Reviewer',
        'Approver',
        'Assigned staff',
        'Status',
      ].forEach((column) => {
        expect(screen.getByRole('columnheader', { name: new RegExp(column, 'i') })).toBeVisible();
      });
    });

    it('fills the recipient, region, creator and state cells from the request', async () => {
      renderAllRegionsTable();
      await waitForRows();

      const cells = within(screen.getAllByRole('row')[1]).getAllByRole('cell');

      expect(cells[2]).toHaveTextContent(NEWEST.recipient.name);
      expect(cells[3]).toHaveTextContent('14');
      expect(cells[5]).toHaveTextContent('Rachel Green');
      // the state the request's grant is in
      expect(cells[7]).toHaveTextContent(NEWEST.grants[0].stateCode);
    });

    it('lists each state once when the grants are in several', async () => {
      renderAllRegionsTable([
        apiRequest(1, {
          grants: [
            { id: 1, stateCode: 'DE' },
            { id: 2, stateCode: 'MD' },
            { id: 3, stateCode: 'DE' },
          ],
        }),
      ]);
      await waitForRows();

      const cells = within(screen.getAllByRole('row')[1]).getAllByRole('cell');
      expect(cells[7]).toHaveTextContent('DE, MD');
    });

    it('leaves the recipient blank, and unlinked, until the draft has one', async () => {
      renderAllRegionsTable([apiRequest(1, { recipient: null, recipientId: null, grants: [] })]);
      await waitForRows();

      const row = screen.getAllByRole('row')[1];
      const cells = within(row).getAllByRole('cell');

      expect(cells[2]).toHaveTextContent('-');
      expect(
        within(row)
          .getAllByRole('link')
          .map((link) => link.textContent)
      ).toEqual(['R14-REQ-101', 'Draft']);
    });

    it("links the recipient to that recipient's record", async () => {
      renderAllRegionsTable();
      await waitForRows();

      const firstRow = screen.getAllByRole('row')[1];

      expect(within(firstRow).getByRole('link', { name: NEWEST.recipient.name })).toHaveAttribute(
        'href',
        `/recipient-tta-records/${NEWEST.recipient.id}/region/${NEWEST.regionId}/profile`
      );

      expect(within(firstRow).getByRole('link', { name: NEWEST.displayId })).toHaveAttribute(
        'href',
        `/tta-requests/${NEWEST.id}`
      );
    });

    it('sorts by recipient', async () => {
      renderAllRegionsTable();
      await waitForRows();

      await userEvent.click(screen.getByRole('button', { name: /^recipient/i }));

      expect(screen.getByRole('columnheader', { name: /recipient/i })).toHaveAttribute(
        'aria-sort',
        'ascending'
      );

      const recipients = screen
        .getAllByRole('row')
        .slice(1)
        .map((row) => within(row).getAllByRole('cell')[2].textContent);

      expect(recipients).toEqual([...recipients].sort((a, b) => a.localeCompare(b)));
    });

    it('sorts by state', async () => {
      renderAllRegionsTable();
      await waitForRows();

      // the status column's header starts with the same word, so match the whole label
      await userEvent.click(screen.getByRole('button', { name: /^state\. activate/i }));

      const states = screen
        .getAllByRole('row')
        .slice(1)
        .map((row) => within(row).getAllByRole('cell')[7].textContent);

      expect(states).toEqual([...states].sort((a, b) => a.localeCompare(b)));
    });

    it('sorts by region numerically', async () => {
      renderAllRegionsTable([
        apiRequest(1, { regionId: 10 }),
        apiRequest(2, { regionId: 9 }),
        apiRequest(3, { regionId: 2 }),
      ]);
      await waitForRows();

      await userEvent.click(screen.getByRole('button', { name: /^region/i }));

      expect(screen.getByRole('columnheader', { name: /region/i })).toHaveAttribute(
        'aria-sort',
        'ascending'
      );
      await waitFor(() => {
        const regions = screen
          .getAllByRole('row')
          .slice(1)
          .map((row) => within(row).getAllByRole('cell')[3].textContent);
        expect(regions).toEqual(['2', '9', '10']);
      });
    });

    it('keeps the status column frozen to the right', async () => {
      renderAllRegionsTable();
      await waitForRows();

      expect(screen.getByRole('columnheader', { name: /status/i })).toHaveClass(
        'smarthub-horizontal-table-sticky-last-data-column'
      );
    });

    it('exports the recipient columns too', async () => {
      renderAllRegionsTable();
      await waitForRows();

      await openActionsMenu();
      await userEvent.click(screen.getByRole('button', { name: /export table/i }));

      const [blob] = blobToCsvDownload.mock.calls[0];
      const rows = (await readBlob(blob)).split('\n');

      expect(rows[0]).toBe(
        'Request ID,Recipient,Region,Created date,Creator,Goal,State,Reviewer,Approver,Assigned staff,Status'
      );
      expect(rows[1]).toBe(
        `R14-REQ-112,Children and Families First,14,06/12/2026,Rachel Green,Monitoring,DE,Ross Geller,,,Draft`
      );
    });
  });

  describe('batch approval', () => {
    const REGION_FILTERS = [{ id: '1', topic: 'region', condition: 'is', query: '14' }];
    const COR_ID = 30;
    const COR = {
      id: COR_ID,
      permissions: [{ regionId: 14, scopeId: SCOPE_IDS.APPROVE_TTA_REQUESTS }],
    };
    const NOT_A_COR = {
      id: 40,
      permissions: [{ regionId: 14, scopeId: SCOPE_IDS.READ_WRITE_TTA_REQUESTS }],
    };
    const BATCH_URL = '/api/tta-requests/approve';
    const NOT_APPROVER =
      'If you would like to approve multiple requests, select only those you are the approver on and use the actions menu to approve.';

    const awaiting = (n, approverId = COR_ID) =>
      apiRequest(n, {
        status: 'awaiting_approval',
        approvers: [
          { id: n, userId: approverId, status: null, user: { id: approverId, name: 'A COR' } },
        ],
      });
    const MINE = [awaiting(1), awaiting(2)];
    const OTHER_CORS = awaiting(3, 99);
    const ROWS = [...MINE, OTHER_CORS];

    const renderForUser = (user, onBatchApproved = jest.fn(), rows = ROWS) => {
      fetchMock.get(ALL_REGIONS_URL, listOf(rows));
      render(
        <UserContext.Provider value={{ user }}>
          <MemoryRouter>
            <ActiveTtaRequestsTable
              showRecipientColumns
              filters={REGION_FILTERS}
              canCreate
              onBatchApproved={onBatchApproved}
            />
          </MemoryRouter>
        </UserContext.Provider>
      );
      return onBatchApproved;
    };

    const select = (request) =>
      userEvent.click(screen.getByRole('checkbox', { name: `Select ${request.displayId}` }));

    // the menu stays open while rows are selected, and its toggle would close it again
    const showActions = async () => {
      if (!screen.queryByRole('menu')) {
        await openActionsMenu();
      }
    };

    const approveItem = () => screen.queryByRole('button', { name: 'Approve selected requests' });

    it('only offers checkboxes on the all regions page', async () => {
      renderTable(ROWS, true, COR);
      await waitForRows();

      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
      expect(screen.queryByText('Select all')).not.toBeInTheDocument();
    });

    it('selects the rows from a select all control above the table, counting them in a pill', async () => {
      renderForUser(COR);
      await waitForRows();

      // the table's header has no select all of its own
      expect(screen.queryByLabelText('Select or de-select all')).not.toBeInTheDocument();
      expect(screen.queryByText(/selected$/)).not.toBeInTheDocument();

      await select(MINE[0]);
      expect(screen.getByText('1 selected')).toBeVisible();
      expect(screen.getByRole('checkbox', { name: 'Select all' })).not.toBeChecked();

      await userEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));
      expect(screen.getByText(`${ROWS.length} selected`)).toBeVisible();
      for (const request of ROWS) {
        expect(screen.getByRole('checkbox', { name: `Select ${request.displayId}` })).toBeChecked();
      }

      await userEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));
      expect(screen.queryByText(/selected$/)).not.toBeInTheDocument();
    });

    it('clears the whole selection from the pill', async () => {
      renderForUser(COR);
      await waitForRows();

      await select(MINE[0]);
      await select(OTHER_CORS);
      expect(screen.getByText('2 selected')).toBeVisible();
      expect(screen.getByText(NOT_APPROVER)).toBeVisible();

      await userEvent.click(screen.getByRole('button', { name: 'deselect all requests' }));

      expect(screen.queryByText(/selected$/)).not.toBeInTheDocument();
      expect(screen.queryByText(NOT_APPROVER)).not.toBeInTheDocument();
      for (const checkbox of screen.getAllByRole('checkbox')) {
        expect(checkbox).not.toBeChecked();
      }
    });

    it('drops selections the new filters no longer show, keeping the rest', async () => {
      fetchMock.get(ALL_REGIONS_URL, listOf(ROWS));
      const table = (filters) => (
        <UserContext.Provider value={{ user: COR }}>
          <MemoryRouter>
            <ActiveTtaRequestsTable showRecipientColumns filters={filters} canCreate />
          </MemoryRouter>
        </UserContext.Provider>
      );
      const { rerender } = render(table(REGION_FILTERS));
      await waitForRows();

      await select(MINE[0]);
      await select(OTHER_CORS);
      expect(screen.getByText('2 selected')).toBeVisible();
      expect(screen.getByText(NOT_APPROVER)).toBeVisible();

      fetchMock.get(ALL_REGIONS_URL, listOf(MINE), { overwriteRoutes: true });
      rerender(table([{ ...REGION_FILTERS[0], query: '15' }]));

      await waitFor(() => expect(screen.getByText('1 selected')).toBeVisible());
      expect(screen.queryByText(NOT_APPROVER)).not.toBeInTheDocument();
      expect(screen.getByRole('checkbox', { name: `Select ${MINE[0].displayId}` })).toBeChecked();

      await showActions();
      await userEvent.click(approveItem());
      fetchMock.put(BATCH_URL, []);
      await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
      await waitFor(() => expect(fetchMock.called(BATCH_URL)).toBe(true));
      expect(JSON.parse(fetchMock.lastOptions(BATCH_URL).body)).toEqual({ ids: [MINE[0].id] });
    });

    it('offers to approve only once the COR has selected requests awaiting them', async () => {
      renderForUser(COR);
      await waitForRows();

      await showActions();
      expect(approveItem()).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: /export selected rows/i })
      ).not.toBeInTheDocument();

      await select(MINE[0]);
      await select(MINE[1]);
      await showActions();

      const menuLabels = screen
        .getAllByRole('button')
        .map((button) => button.textContent)
        .filter((label) =>
          /^(Approve selected requests|Export selected rows|Export table)$/.test(label)
        );
      expect(menuLabels).toEqual([
        'Approve selected requests',
        'Export selected rows',
        'Export table',
      ]);
      expect(screen.queryByText(NOT_APPROVER)).not.toBeInTheDocument();
    });

    it("warns a COR who selects another COR's request until they deselect it", async () => {
      renderForUser(COR);
      await waitForRows();

      await select(MINE[0]);
      await select(OTHER_CORS);

      expect(screen.getByText(NOT_APPROVER)).toBeVisible();
      await showActions();
      expect(approveItem()).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /export selected rows/i })).toBeVisible();

      await select(OTHER_CORS);

      expect(screen.queryByText(NOT_APPROVER)).not.toBeInTheDocument();
      await showActions();
      expect(approveItem()).toBeVisible();
    });

    it('warns a COR who selects a request not yet awaiting approval', async () => {
      const draft = apiRequest(4);
      renderForUser(COR, jest.fn(), [...MINE, draft]);
      await waitForRows();

      await select(draft);

      expect(screen.getByText(NOT_APPROVER)).toBeVisible();
    });

    it('never warns someone who is not a COR, who can still export what they select', async () => {
      renderForUser(NOT_A_COR);
      await waitForRows();

      await select(OTHER_CORS);

      expect(screen.queryByText(NOT_APPROVER)).not.toBeInTheDocument();
      await showActions();
      expect(approveItem()).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: /export selected rows/i }));

      const [blob] = blobToCsvDownload.mock.calls[0];
      const rows = (await readBlob(blob)).split('\n');
      expect(rows).toHaveLength(2);
      expect(rows[1]).toMatch(new RegExp(`^${OTHER_CORS.displayId},`));
    });

    it('confirms before approving, and cancelling approves nothing', async () => {
      fetchMock.put(BATCH_URL, []);
      renderForUser(COR);
      await waitForRows();

      await select(MINE[0]);
      await showActions();
      await userEvent.click(approveItem());

      expect(
        screen.getByRole('heading', { name: 'Are you sure you want to continue?' })
      ).toBeVisible();
      expect(screen.getByText('All selected TTA requests will be approved.')).toBeVisible();
      expect(screen.queryByRole('textbox')).not.toBeInTheDocument();

      await userEvent.click(
        within(document.getElementById('modal-batch-approve-tta-requests')).getByRole('button', {
          name: 'Cancel',
        })
      );

      expect(fetchMock.called(BATCH_URL)).toBe(false);
    });

    it('approves the selected requests on continue, then clears the selection', async () => {
      fetchMock.put(BATCH_URL, []);
      const onBatchApproved = renderForUser(COR);
      await waitForRows();

      await select(MINE[0]);
      await select(MINE[1]);
      await showActions();
      await userEvent.click(approveItem());
      await userEvent.click(screen.getByRole('button', { name: 'Continue' }));

      await waitFor(() => expect(onBatchApproved).toHaveBeenCalled());
      expect(JSON.parse(fetchMock.lastOptions(BATCH_URL).body)).toEqual({
        ids: [MINE[0].id, MINE[1].id],
      });
      for (const checkbox of screen.getAllByRole('checkbox')) {
        expect(checkbox).not.toBeChecked();
      }
    });

    it('says so when the requests cannot be approved', async () => {
      fetchMock.put(BATCH_URL, 403);
      const onBatchApproved = renderForUser(COR);
      await waitForRows();

      await select(MINE[0]);
      await showActions();
      await userEvent.click(approveItem());
      await userEvent.click(screen.getByRole('button', { name: 'Continue' }));

      expect(await screen.findByText('Unable to approve the selected TTA requests.')).toBeVisible();
      expect(onBatchApproved).not.toHaveBeenCalled();
      expect(screen.getByRole('checkbox', { name: `Select ${MINE[0].displayId}` })).toBeChecked();
    });
  });
});
