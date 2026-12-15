import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SCOPE_IDS } from '@ttahub/common';
import fetchMock from 'fetch-mock';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import useFilters from '../../../hooks/useFilters';
import { allRegionsUserHasTtaRequestPermissionTo } from '../../../permissions';
import { mockActiveFeedbackSurvey } from '../../../testHelpers';
import UserContext from '../../../UserContext';
import TtaRequests from '../index';

jest.mock('../../../hooks/useFilters');

const onApplyFilters = jest.fn();
const onRemoveFilter = jest.fn();

const defaultFilterReturn = {
  regions: [1],
  defaultRegion: 1,
  allRegionsFilters: [],
  hasMultipleRegions: false,
  filters: [{ id: '1', topic: 'region', condition: 'is', query: '1' }],
  setFilters: jest.fn(),
  onApplyFilters,
  onRemoveFilter,
  filterConfig: [],
};

// read access to region 1, the region the page is filtered to
const user = {
  homeRegionId: 1,
  permissions: [{ regionId: 1, scopeId: SCOPE_IDS.READ_ACTIVITY_REPORTS }],
};

const DRAFT = {
  id: 7,
  displayId: 'R01-REQ-7',
  regionId: 1,
  recipientId: 9,
  status: 'draft',
  createdAt: '2026-10-01T16:00:00.000Z',
  creator: { id: 1, name: 'Rachel Green' },
  reviewer: null,
  recipient: { id: 9, name: 'Children and Families First' },
  goalTemplate: null,
  grants: [],
};

// can write TTA requests in a region other than the one the page is filtered to
const writer = {
  ...user,
  permissions: [...user.permissions, { regionId: 2, scopeId: SCOPE_IDS.READ_WRITE_TTA_REQUESTS }],
};

const renderTtaRequests = (initialEntries = ['/tta-requests'], currentUser = user) =>
  render(
    <UserContext.Provider value={{ user: currentUser }}>
      <MemoryRouter initialEntries={initialEntries}>
        <TtaRequests />
      </MemoryRouter>
    </UserContext.Provider>
  );

describe('TTA Requests', () => {
  beforeEach(() => {
    useFilters.mockReturnValue(defaultFilterReturn);
    fetchMock.get('begin:/api/tta-requests?', { count: 1, rows: [DRAFT] });
    fetchMock.get('begin:/api/tta-requests/approved', { count: 0, rows: [] });
  });

  afterEach(() => {
    fetchMock.restore();
    jest.clearAllMocks();
  });

  it('renders the heading with the singular region label', () => {
    renderTtaRequests();

    expect(
      screen.getByRole('heading', { name: 'TTA requests - your region', level: 1 })
    ).toBeVisible();
  });

  it('renders the heading with the plural region label for multiple regions', () => {
    useFilters.mockReturnValue({
      ...defaultFilterReturn,
      regions: [1, 2],
      hasMultipleRegions: true,
    });

    renderTtaRequests();

    expect(
      screen.getByRole('heading', { name: 'TTA requests - your regions', level: 1 })
    ).toBeVisible();
  });

  it('renders the heading with the plural region label for central office', () => {
    useFilters.mockReturnValue({ ...defaultFilterReturn, defaultRegion: 14 });

    renderTtaRequests();

    expect(
      screen.getByRole('heading', { name: 'TTA requests - your regions', level: 1 })
    ).toBeVisible();
  });

  it('renders the add request button for someone who can write requests in any region', () => {
    renderTtaRequests(['/tta-requests'], writer);

    expect(screen.getByRole('link', { name: /add request/i })).toHaveAttribute(
      'href',
      '/tta-requests/new'
    );
  });

  it('hides the add request button from someone who can only read', () => {
    renderTtaRequests();

    expect(screen.queryByRole('link', { name: /add request/i })).toBeNull();
  });

  it('hides the add request button from an admin who cannot write requests', () => {
    renderTtaRequests(['/tta-requests'], {
      ...user,
      permissions: [...user.permissions, { regionId: 14, scopeId: SCOPE_IDS.ADMIN }],
    });

    expect(screen.queryByRole('link', { name: /add request/i })).toBeNull();
  });

  it('renders the filter panel', () => {
    renderTtaRequests();

    expect(screen.getByTestId('tta-requests-filter-panel')).toBeVisible();
    expect(screen.getByRole('button', { name: /open filters for this page/i })).toBeVisible();
  });

  it('sets up filters with region management', () => {
    renderTtaRequests();

    expect(useFilters).toHaveBeenCalledWith(
      user,
      'tta-requests-filters',
      true,
      [],
      [],
      undefined,
      undefined,
      allRegionsUserHasTtaRequestPermissionTo
    );
  });
  it('renders both request tables', () => {
    renderTtaRequests();

    expect(screen.getByRole('heading', { name: 'Active TTA requests', level: 2 })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Approved TTA requests', level: 2 })).toBeVisible();
  });

  it("lists the requests in the page's filtered regions", async () => {
    renderTtaRequests();

    expect(await screen.findByRole('link', { name: 'R01-REQ-7' })).toBeVisible();
    expect(fetchMock.lastUrl('begin:/api/tta-requests?')).toBe('/api/tta-requests?region.in[]=1');
  });

  it('names the recipient and region of each active request', async () => {
    renderTtaRequests();

    // the page spans every region the user can see, so the rows have to say which
    expect(await screen.findByRole('columnheader', { name: /recipient/i })).toBeVisible();
    expect(screen.getByRole('columnheader', { name: /region/i })).toBeVisible();
  });

  it('says a request was submitted when the form returns here', async () => {
    renderTtaRequests([
      {
        pathname: '/tta-requests',
        state: {
          message: {
            reportId: 99,
            displayId: 'R01-REQ-99',
            time: '06/23/2026 at 11:00 am EDT',
            status: 'submitted',
          },
        },
      },
    ]);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'You submitted request R01-REQ-99 on 06/23/2026 at 11:00 am EDT.'
    );
    expect(screen.getByRole('link', { name: 'R01-REQ-99' })).toHaveAttribute(
      'href',
      '/tta-requests/view/99'
    );
  });

  it('refetches both tables once a COR approves the requests they selected', async () => {
    const cor = {
      id: 30,
      homeRegionId: 1,
      permissions: [{ regionId: 1, scopeId: SCOPE_IDS.APPROVE_TTA_REQUESTS }],
    };
    const awaiting = {
      ...DRAFT,
      status: 'awaiting_approval',
      approvers: [{ id: 1, userId: cor.id, status: null, user: { id: cor.id, name: 'A COR' } }],
    };
    fetchMock.restore();
    fetchMock.get('begin:/api/tta-requests?', { count: 1, rows: [awaiting] });
    fetchMock.get('begin:/api/tta-requests/approved', { count: 0, rows: [] });
    fetchMock.put('/api/tta-requests/approve', [{ ...awaiting, status: 'approved' }]);

    renderTtaRequests(['/tta-requests'], cor);

    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select R01-REQ-7' }));
    await userEvent.click(
      screen.getByRole('button', { name: /open actions for active tta requests/i })
    );
    await userEvent.click(screen.getByRole('button', { name: 'Approve selected requests' }));
    expect(fetchMock.calls('begin:/api/tta-requests?')).toHaveLength(1);
    expect(fetchMock.calls('begin:/api/tta-requests/approved')).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));

    await waitFor(() => {
      expect(fetchMock.calls('begin:/api/tta-requests?')).toHaveLength(2);
      expect(fetchMock.calls('begin:/api/tta-requests/approved')).toHaveLength(2);
    });
  });

  it('shows the feedback survey with the feedback_survey flag', async () => {
    mockActiveFeedbackSurvey('tta-requests');
    renderTtaRequests(undefined, { ...user, flags: ['feedback_survey'] });
    expect(
      await screen.findByRole('button', { name: /was this page helpful\?/i })
    ).toBeInTheDocument();
  });
});
