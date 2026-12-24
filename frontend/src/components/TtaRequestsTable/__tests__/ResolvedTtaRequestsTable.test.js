import '@testing-library/jest-dom';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fetchMock from 'fetch-mock';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { blobToCsvDownload } from '../../../utils';
import ResolvedTtaRequestsTable from '../ResolvedTtaRequestsTable';

jest.mock('../../../utils', () => ({
  ...jest.requireActual('../../../utils'),
  blobToCsvDownload: jest.fn(),
}));

const RECIPIENT_ID = '45';
const REGION_ID = '14';
const RECIPIENT_URL = `/api/tta-requests/region/${REGION_ID}/recipient/${RECIPIENT_ID}/resolved`;
const ALL_REGIONS_URL = 'begin:/api/tta-requests/resolved';

/** an approved request as the resolved list endpoints return it */
const APPROVED = {
  id: 101,
  displayId: 'R14-REQ-101',
  regionId: 14,
  recipientId: 4001,
  status: 'approved',
  createdAt: '2026-06-01T16:00:00.000Z',
  // midday UTC, so the date reads the same in every US time zone
  approvedAt: '2026-06-23T16:00:00.000Z',
  creator: { id: 1, name: 'Rachel Green' },
  reviewer: { id: 2, name: 'Ross Geller' },
  recipient: { id: 4001, name: 'Children and Families First' },
  goalTemplate: { id: 3, templateName: 'The recipient will develop a plan.', standard: 'FEI' },
  grants: [
    { id: 1, stateCode: 'DE' },
    { id: 2, stateCode: 'DE' },
  ],
  assignedStaff: [
    { id: 7, name: 'Monica Geller' },
    { id: 8, name: 'Phoebe Buffay' },
  ],
};

/** a request its reviewer declined, which has a declined date in place of an approved one */
const DECLINED = {
  ...APPROVED,
  id: 102,
  displayId: 'R14-REQ-102',
  status: 'declined',
  approvedAt: null,
  // midday UTC, so the date reads the same in every US time zone
  declinedAt: '2026-06-25T16:00:00.000Z',
  assignedStaff: [],
};

const listOf = (rows) => ({ count: rows.length, rows });

// approved on the given day of June
const approvedOn = (day, overrides = {}) => ({
  ...APPROVED,
  id: 100 + day,
  displayId: `R14-REQ-${100 + day}`,
  approvedAt: `2026-06-${String(day).padStart(2, '0')}T16:00:00.000Z`,
  ...overrides,
});

const rowRequestIds = () =>
  screen
    .getAllByRole('row')
    .slice(1) // drop the header row
    .map((row) => within(row).getAllByRole('cell')[0].textContent);

// jsdom's Blob has no text(), so read it the long way around
const readBlob = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsText(blob);
  });

const renderTable = (props = { recipientId: RECIPIENT_ID, regionId: REGION_ID }) =>
  render(
    <MemoryRouter>
      <ResolvedTtaRequestsTable {...props} />
    </MemoryRouter>
  );

describe('ResolvedTtaRequestsTable', () => {
  afterEach(() => {
    fetchMock.restore();
    window.sessionStorage.clear();
    jest.clearAllMocks();
  });

  it("lists the recipient's resolved requests, each opening read only", async () => {
    fetchMock.get(RECIPIENT_URL, listOf([APPROVED]));
    renderTable();

    const link = await screen.findByRole('link', { name: 'R14-REQ-101' });
    expect(link).toHaveAttribute(
      'href',
      `/recipient-tta-records/${RECIPIENT_ID}/region/${REGION_ID}/tta-request/view/101`
    );

    const row = link.closest('tr');
    const cells = within(row)
      .getAllByRole('cell')
      .map((cell) => cell.textContent);
    expect(cells).toEqual(
      expect.arrayContaining([
        '06/23/2026',
        'Rachel Green',
        'Monica Geller, Phoebe Buffay',
        'FEI',
        'Approved',
      ])
    );
    // the recipient's own tab doesn't repeat which recipient each request is for
    expect(screen.queryByRole('columnheader', { name: /recipient/i })).toBeNull();
  });

  it('names the recipient, region and state across recipients', async () => {
    fetchMock.get(ALL_REGIONS_URL, listOf([APPROVED]));
    renderTable({ showRecipientColumns: true, filters: [] });

    const link = await screen.findByRole('link', { name: 'R14-REQ-101' });
    expect(link).toHaveAttribute('href', '/tta-requests/view/101');
    expect(screen.getByRole('link', { name: 'Children and Families First' })).toHaveAttribute(
      'href',
      '/recipient-tta-records/4001/region/14/profile'
    );

    const cells = within(link.closest('tr'))
      .getAllByRole('cell')
      .map((cell) => cell.textContent);
    expect(cells).toEqual(expect.arrayContaining(['14', 'DE']));
  });

  it.each([
    ['on a recipient record', { recipientId: RECIPIENT_ID, regionId: REGION_ID }, RECIPIENT_URL],
    ['across recipients', { showRecipientColumns: true, filters: [] }, ALL_REGIONS_URL],
  ])('says there are no resolved requests %s', async (_label, props, url) => {
    fetchMock.get(url, listOf([]));
    renderTable(props);

    expect(screen.getByRole('heading', { name: 'Resolved TTA requests', level: 2 })).toBeVisible();
    expect(await screen.findByText('You have no resolved TTA requests.')).toBeVisible();
    expect(screen.queryByRole('table')).toBeNull();
    // this table only states the fact, it has no call to action
    expect(screen.queryByRole('link', { name: /new tta request/i })).toBeNull();
  });

  it('sorts by date, newest first, by default', async () => {
    fetchMock.get(RECIPIENT_URL, listOf([approvedOn(3), approvedOn(20), approvedOn(11)]));
    renderTable();
    await screen.findByRole('table');

    expect(rowRequestIds()).toEqual(['R14-REQ-120', 'R14-REQ-111', 'R14-REQ-103']);
    expect(screen.getByRole('columnheader', { name: /^date/i })).toHaveAttribute(
      'aria-sort',
      'descending'
    );
  });

  it('leaves the date, assigned staff and goal blank when the request has none', async () => {
    fetchMock.get(
      RECIPIENT_URL,
      listOf([{ ...APPROVED, approvedAt: null, assignedStaff: [], goalTemplate: null }])
    );
    renderTable();
    await screen.findByRole('table');

    const cells = within(screen.getAllByRole('row')[1]).getAllByRole('cell');
    // Request ID, Date, Creator, Assigned staff, Goal, Status
    expect(cells[1]).toHaveTextContent('-');
    expect(cells[2]).toHaveTextContent('Rachel Green');
    expect(cells[3]).toHaveTextContent('-');
    expect(cells[4]).toHaveTextContent('-');
  });

  it("says the requests couldn't load, rather than that there are none", async () => {
    fetchMock.get(RECIPIENT_URL, 500);
    renderTable();

    expect(await screen.findByText('Unable to load resolved TTA requests.')).toBeVisible();
    expect(screen.queryByText('You have no resolved TTA requests.')).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it("fetches the resolved requests in the page's filtered regions", async () => {
    fetchMock.get(ALL_REGIONS_URL, listOf([APPROVED]));
    renderTable({
      showRecipientColumns: true,
      filters: [{ id: '1', topic: 'region', condition: 'is', query: '14' }],
    });
    await screen.findByRole('table');

    expect(fetchMock.lastUrl(ALL_REGIONS_URL)).toBe('/api/tta-requests/resolved?region.in[]=14');
  });

  it('exports every resolved request', async () => {
    fetchMock.get(RECIPIENT_URL, listOf([APPROVED]));
    renderTable();
    await screen.findByRole('table');

    await userEvent.click(
      screen.getByRole('button', { name: /open actions for resolved tta requests/i })
    );
    await userEvent.click(screen.getByRole('button', { name: /export table/i }));

    expect(blobToCsvDownload).toHaveBeenCalledWith(expect.any(Blob), 'resolved-tta-requests.csv');
    const csv = await readBlob(blobToCsvDownload.mock.calls[0][0]);
    const rows = csv.split('\n');
    expect(rows[0]).toBe('Request ID,Date,Creator,Assigned staff,Goal,Status');
    expect(rows[1]).toBe(
      'R14-REQ-101,06/23/2026,Rachel Green,"Monica Geller, Phoebe Buffay",FEI,Approved'
    );
  });

  it('shows a declined request with its declined date and status', async () => {
    fetchMock.get(RECIPIENT_URL, listOf([APPROVED, DECLINED]));
    renderTable();

    const link = await screen.findByRole('link', { name: 'R14-REQ-102' });
    const cells = within(link.closest('tr'))
      .getAllByRole('cell')
      .map((cell) => cell.textContent);
    expect(cells).toEqual(expect.arrayContaining(['06/25/2026', 'Declined']));
    // declined most recently, so it comes first
    expect(rowRequestIds()).toEqual(['R14-REQ-102', 'R14-REQ-101']);
  });

  it('filters the requests by status', async () => {
    fetchMock.get(RECIPIENT_URL, listOf([APPROVED, DECLINED]));
    renderTable();
    await screen.findByRole('table');

    const filter = screen.getByRole('combobox', { name: 'Status' });
    expect(filter).toHaveValue('all');
    expect(
      within(filter)
        .getAllByRole('option')
        .map((option) => option.textContent)
    ).toEqual(['All', 'Approved', 'Declined']);

    await userEvent.selectOptions(filter, 'declined');
    expect(rowRequestIds()).toEqual(['R14-REQ-102']);

    await userEvent.selectOptions(filter, 'approved');
    expect(rowRequestIds()).toEqual(['R14-REQ-101']);

    await userEvent.selectOptions(filter, 'all');
    expect(rowRequestIds()).toEqual(['R14-REQ-102', 'R14-REQ-101']);
  });

  it.each([
    ['on a recipient record', { recipientId: RECIPIENT_ID, regionId: REGION_ID }, RECIPIENT_URL],
    ['across recipients', { showRecipientColumns: true, filters: [] }, ALL_REGIONS_URL],
  ])('returns to the first page when filtering %s', async (_label, props, url) => {
    const approved = Array.from({ length: 11 }, (_, index) => approvedOn(index + 1));
    fetchMock.get(url, listOf([...approved, DECLINED]));
    renderTable(props);
    await screen.findByRole('link', { name: DECLINED.displayId });

    await userEvent.click(screen.getByRole('button', { name: /page 2/i }));
    expect(screen.queryByRole('link', { name: DECLINED.displayId })).toBeNull();

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'declined');
    expect(await screen.findByRole('link', { name: DECLINED.displayId })).toBeVisible();
    expect(rowRequestIds()).toEqual([DECLINED.displayId]);

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'all');
    await screen.findByRole('button', { name: /page 2/i });
    await userEvent.click(screen.getByRole('button', { name: /page 2/i }));
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'approved');
    expect(await screen.findByRole('link', { name: 'R14-REQ-111' })).toBeVisible();
    expect(rowRequestIds()).toHaveLength(10);
  });

  it('resets the page when the selected status has no requests', async () => {
    const approved = Array.from({ length: 11 }, (_, index) => approvedOn(index + 1));
    fetchMock.get(RECIPIENT_URL, listOf(approved));
    renderTable();
    await screen.findByRole('link', { name: 'R14-REQ-111' });

    await userEvent.click(screen.getByRole('button', { name: /page 2/i }));
    const storageKey = '-resolved-tta-requests-table-sorting';
    expect(JSON.parse(window.sessionStorage.getItem(storageKey)).activePage).toBe(2);

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'declined');
    expect(await screen.findByText('You have no declined TTA requests.')).toBeVisible();
    await waitFor(() => {
      expect(JSON.parse(window.sessionStorage.getItem(storageKey)).activePage).toBe(1);
    });
  });

  it('keeps the status filter when no requests have that status', async () => {
    fetchMock.get(RECIPIENT_URL, listOf([APPROVED]));
    renderTable();
    await screen.findByRole('table');

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'declined');

    expect(screen.getByText('You have no declined TTA requests.')).toBeVisible();
    expect(screen.queryByRole('table')).toBeNull();

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'all');
    expect(rowRequestIds()).toEqual(['R14-REQ-101']);
  });
});
