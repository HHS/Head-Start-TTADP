import '@testing-library/jest-dom';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fetchMock from 'fetch-mock';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { blobToCsvDownload } from '../../../utils';
import ApprovedTtaRequestsTable from '../ApprovedTtaRequestsTable';

jest.mock('../../../utils', () => ({
  ...jest.requireActual('../../../utils'),
  blobToCsvDownload: jest.fn(),
}));

const RECIPIENT_ID = '45';
const REGION_ID = '14';
const RECIPIENT_URL = `/api/tta-requests/region/${REGION_ID}/recipient/${RECIPIENT_ID}/approved`;
const ALL_REGIONS_URL = 'begin:/api/tta-requests/approved';

/** an approved request as the approved list endpoints return it */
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
      <ApprovedTtaRequestsTable {...props} />
    </MemoryRouter>
  );

describe('ApprovedTtaRequestsTable', () => {
  afterEach(() => {
    fetchMock.restore();
    window.sessionStorage.clear();
    jest.clearAllMocks();
  });

  it("lists the recipient's approved requests, each opening read only", async () => {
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
      expect.arrayContaining(['06/23/2026', 'Rachel Green', 'Monica Geller, Phoebe Buffay', 'FEI'])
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
  ])('says there are no approved requests %s', async (_label, props, url) => {
    fetchMock.get(url, listOf([]));
    renderTable(props);

    expect(screen.getByRole('heading', { name: 'Approved TTA requests', level: 2 })).toBeVisible();
    expect(await screen.findByText('You have no approved TTA requests.')).toBeVisible();
    expect(screen.queryByRole('table')).toBeNull();
    // this table only states the fact, it has no call to action
    expect(screen.queryByRole('link', { name: /new tta request/i })).toBeNull();
  });

  it('sorts by approved date, newest first, by default', async () => {
    fetchMock.get(RECIPIENT_URL, listOf([approvedOn(3), approvedOn(20), approvedOn(11)]));
    renderTable();
    await screen.findByRole('table');

    expect(rowRequestIds()).toEqual(['R14-REQ-120', 'R14-REQ-111', 'R14-REQ-103']);
    expect(screen.getByRole('columnheader', { name: /approved date/i })).toHaveAttribute(
      'aria-sort',
      'descending'
    );
  });

  it('leaves the approved date, assigned staff and goal blank when the request has none', async () => {
    fetchMock.get(
      RECIPIENT_URL,
      listOf([{ ...APPROVED, approvedAt: null, assignedStaff: [], goalTemplate: null }])
    );
    renderTable();
    await screen.findByRole('table');

    const cells = within(screen.getAllByRole('row')[1]).getAllByRole('cell');
    // Request ID, Approved date, Creator, Assigned staff, Goal
    expect(cells[1]).toHaveTextContent('-');
    expect(cells[2]).toHaveTextContent('Rachel Green');
    expect(cells[3]).toHaveTextContent('-');
    expect(cells[4]).toHaveTextContent('-');
  });

  it("says the requests couldn't load, rather than that there are none", async () => {
    fetchMock.get(RECIPIENT_URL, 500);
    renderTable();

    expect(await screen.findByText('Unable to load approved TTA requests.')).toBeVisible();
    expect(screen.queryByText('You have no approved TTA requests.')).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it("fetches the approved requests in the page's filtered regions", async () => {
    fetchMock.get(ALL_REGIONS_URL, listOf([APPROVED]));
    renderTable({
      showRecipientColumns: true,
      filters: [{ id: '1', topic: 'region', condition: 'is', query: '14' }],
    });
    await screen.findByRole('table');

    expect(fetchMock.lastUrl(ALL_REGIONS_URL)).toBe('/api/tta-requests/approved?region.in[]=14');
  });

  it('exports every approved request', async () => {
    fetchMock.get(RECIPIENT_URL, listOf([APPROVED]));
    renderTable();
    await screen.findByRole('table');

    await userEvent.click(
      screen.getByRole('button', { name: /open actions for approved tta requests/i })
    );
    await userEvent.click(screen.getByRole('button', { name: /export table/i }));

    expect(blobToCsvDownload).toHaveBeenCalledWith(expect.any(Blob), 'approved-tta-requests.csv');
    const csv = await readBlob(blobToCsvDownload.mock.calls[0][0]);
    const rows = csv.split('\n');
    expect(rows[0]).toBe('Request ID,Approved date,Creator,Assigned staff,Goal');
    expect(rows[1]).toBe('R14-REQ-101,06/23/2026,Rachel Green,"Monica Geller, Phoebe Buffay",FEI');
  });
});
