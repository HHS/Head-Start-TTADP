import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { COMMUNICATION_PURPOSES, COMMUNICATION_RESULTS, SCOPE_IDS } from '@ttahub/common';
import fetchMock from 'fetch-mock';
import { createMemoryHistory } from 'history';
import React from 'react';
import { MemoryRouter, Route } from 'react-router';
import selectEvent from 'react-select-event';
import AppLoadingContext from '../../../AppLoadingContext';
import { mockActiveFeedbackSurvey } from '../../../testHelpers';
import UserContext from '../../../UserContext';
import RegionalCommunicationLog from '..';

describe('RegionalCommunicationLogDashboard', () => {
  const userCentralOffice = {
    id: 1,
    homeRegionId: 14,
    permissions: [
      {
        regionId: 1,
        scopeId: SCOPE_IDS.READ_ACTIVITY_REPORTS,
      },
    ],
  };

  const userOneRegionNoCentralOffice = {
    homeRegionId: 1,
    permissions: [
      {
        regionId: 1,
        scopeId: SCOPE_IDS.READ_ACTIVITY_REPORTS,
      },
    ],
  };

  const userWithTwoRegions = {
    homeRegionId: 14,
    permissions: [
      {
        regionId: 1,
        scopeId: SCOPE_IDS.READ_ACTIVITY_REPORTS,
      },
      {
        regionId: 2,
        scopeId: SCOPE_IDS.READ_ACTIVITY_REPORTS,
      },
    ],
  };

  const userWithTwoRegionsAndNoCentralOffice = {
    homeRegionId: 1,
    permissions: [
      {
        regionId: 1,
        scopeId: SCOPE_IDS.READ_ACTIVITY_REPORTS,
      },
      {
        regionId: 2,
        scopeId: SCOPE_IDS.READ_ACTIVITY_REPORTS,
      },
    ],
  };
  // Mirrors an "Anchor TTAC" whose home region (4) is not the first region in
  // their permission list (2). They have read/write in their home region but only
  // read access in the lower-numbered region.
  const userHomeRegionNotFirstPermission = {
    homeRegionId: 4,
    permissions: [
      {
        regionId: 2,
        scopeId: SCOPE_IDS.READ_ACTIVITY_REPORTS,
      },
      {
        regionId: 4,
        scopeId: SCOPE_IDS.READ_WRITE_ACTIVITY_REPORTS,
      },
    ],
  };

  const history = createMemoryHistory();

  const renderComm = (u, route) => {
    history.push(route);
    const user = u || userCentralOffice;
    return render(
      <MemoryRouter initialEntries={[route]}>
        <AppLoadingContext.Provider
          value={{
            setIsAppLoading: jest.fn(),
            setAppLoadingText: jest.fn(),
          }}
        >
          <UserContext.Provider value={{ user }}>
            <Route path="/communication-log">
              <RegionalCommunicationLog />
            </Route>
          </UserContext.Provider>
        </AppLoadingContext.Provider>
      </MemoryRouter>
    );
  };

  const today = new Date();
  const currentYear = today.getFullYear();
  const currentMonth = String(today.getMonth() + 1).padStart(2, '0');
  const currentDay = String(today.getDate()).padStart(2, '0');
  const defaultURL = `/api/communication-logs/region?sortBy=Log_ID&direction=desc&offset=0&limit=10&format=json&communicationDate.win=2022%2F07%2F01-${currentYear}%2F${currentMonth}%2F${currentDay}`;

  beforeEach(() => {
    jest.restoreAllMocks();
    fetchMock.restore();
    const logs = {
      count: 1,
      rows: [
        {
          id: 1,
          displayId: 'R01-CL-0001',
          userId: 1,
          data: {
            regionId: 4,
            communicationDate: '2023-01-01',
            purpose: 'Purpose',
            goals: [{ label: 'Goal' }],
            result: 'A great result',
          },
          otherStaff: [{ label: 'Other Staff', value: 1 }],
          authorName: 'Author',
          recipients: [{ id: 1 }],
        },
      ],
    };
    fetchMock.get(defaultURL, logs);
    fetchMock.get('express:/api/communication-logs/region/:regionId/additional-data', {
      regionalUsers: [{ label: 'Other Staff', value: 1 }],
      standardGoals: [],
      recipients: [],
      groups: [],
    });
  });

  afterEach(() => {
    fetchMock.reset();
  });

  it('restores the saved communication log page when returning', async () => {
    const filterKey = 'regional-communication-log-filters';
    const sortingKey = `${filterKey}-communication-log-table-sorting`;
    sessionStorage.setItem(
      filterKey,
      JSON.stringify([
        {
          id: 'saved-date',
          topic: 'communicationDate',
          condition: 'is within',
          query: `2022/07/01-${currentYear}/${currentMonth}/${currentDay}`,
        },
      ])
    );
    sessionStorage.setItem(
      sortingKey,
      JSON.stringify({ sortBy: 'Log_ID', direction: 'desc', activePage: 3, offset: 20 })
    );
    const restoredUrl = defaultURL.replace('offset=0', 'offset=20');
    fetchMock.get(restoredUrl, { count: 0, rows: [] });

    const { unmount } = renderComm(userCentralOffice, '/communication-log');

    await waitFor(() => expect(fetchMock.called(restoredUrl)).toBe(true));
    expect(fetchMock.called(defaultURL)).toBe(false);
    unmount();
    sessionStorage.removeItem(filterKey);
    sessionStorage.removeItem(sortingKey);
  });

  it('renders the page - user with one region', async () => {
    act(() => renderComm(userCentralOffice, '/communication-log'));
    expect(
      await screen.findByRole('heading', { name: /Communication logs - your region/i })
    ).toBeInTheDocument();
  });

  it('renders the page - user with two regions', async () => {
    act(() => renderComm(userWithTwoRegions, '/communication-log'));
    expect(
      await screen.findByRole('heading', { name: /Communication logs - your regions/i })
    ).toBeInTheDocument();
  });

  // Really just for coverage purposes (see @createDefaultFilters)
  it('renders the page - user with one region and no central office', async () => {
    act(() => renderComm(userOneRegionNoCentralOffice, '/communication-log'));
    expect(
      await screen.findByRole('heading', { name: /Communication logs - your region/i })
    ).toBeInTheDocument();
  });

  // Really just for coverage purposes (see @createDefaultFilters)
  it('renders the page - user with two regions and no central office', async () => {
    act(() => renderComm(userWithTwoRegionsAndNoCentralOffice, '/communication-log'));
    expect(
      await screen.findByRole('heading', { name: /Communication logs - your regions/i })
    ).toBeInTheDocument();
  });

  it('tries to fetch data', async () => {
    act(() => renderComm(userCentralOffice, '/communication-log'));
    expect(fetchMock.called(defaultURL)).toBe(true);
  });

  it('shows the table, and the table has data', async () => {
    act(() => renderComm(userCentralOffice, '/communication-log'));
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /log id\. activate to sort ascending/i })
      ).toBeInTheDocument()
    );
    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'R01-CL-0001' })).toBeInTheDocument()
    );
    expect(await screen.findByTestId('pagination-card-legend')).toHaveTextContent(
      'Multi-recipient log'
    );
  });

  it('has the communication date filter applied by default', async () => {
    act(() => renderComm(userCentralOffice, '/communication-log'));
    await waitFor(() =>
      expect(
        screen.getByRole('button', {
          name: /this button removes the filter: communication date is within/i,
        })
      ).toBeInTheDocument()
    );
  });

  it('shows an empty state for no logs', async () => {
    fetchMock.get(defaultURL, { count: 0, rows: [] }, { overwriteRoutes: true });
    act(() => renderComm(userCentralOffice, '/communication-log'));
    await waitFor(() =>
      expect(screen.getByText(/you haven't logged any communication yet\./i)).toBeInTheDocument()
    );
    expect(screen.queryByTestId('pagination-card-legend')).toBeNull();
  });

  it('has an actions menu with View and Delete - can Delete', async () => {
    const filterKey = 'regional-communication-log-filters';
    const sortingKey = `${filterKey}-communication-log-table-sorting`;
    sessionStorage.setItem(
      filterKey,
      JSON.stringify([
        {
          id: 'saved-date',
          topic: 'communicationDate',
          condition: 'is within',
          query: `2022/07/01-${currentYear}/${currentMonth}/${currentDay}`,
        },
      ])
    );
    sessionStorage.setItem(
      sortingKey,
      JSON.stringify({ sortBy: 'Log_ID', direction: 'desc', activePage: 2, offset: 10 })
    );
    const pageTwoUrl = defaultURL.replace('offset=0', 'offset=10');
    fetchMock.get(pageTwoUrl, {
      count: 11,
      rows: [
        {
          id: 1,
          displayId: 'R01-CL-0001',
          userId: 1,
          data: {
            regionId: 4,
            communicationDate: '2023-01-01',
            purpose: 'Purpose',
            goals: [{ label: 'Goal' }],
            result: 'A great result',
          },
          otherStaff: [{ label: 'Other Staff', value: 1 }],
          authorName: 'Author',
          recipients: [{ id: 1 }],
        },
      ],
    });

    act(() => renderComm(userCentralOffice, '/communication-log'));
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /log id\. activate to sort ascending/i })
      ).toBeInTheDocument()
    );
    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'R01-CL-0001' })).toBeInTheDocument()
    );

    const actions = screen.getByRole('button', { name: 'Actions for R01-CL-0001' });
    act(() => userEvent.click(actions));

    const menu = await screen.findByRole('menu');
    expect(menu).toBeVisible();

    await waitFor(() =>
      expect(within(menu).getByRole('menuitem', { name: /view/i })).toBeInTheDocument()
    );
    await waitFor(() =>
      expect(within(menu).getByRole('button', { name: /delete/i })).toBeInTheDocument()
    );

    // click delete
    const deleteMenuItemButton = within(menu).getByRole('button', { name: /delete/i });
    act(() => userEvent.click(deleteMenuItemButton));

    // handle modal
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: /are you sure you want to delete this log\?/i })
      ).toBeInTheDocument()
    );
    const confirmDeleteButton = await screen.findByRole('button', {
      name: /confirm delete and reload page/i,
    });
    expect(confirmDeleteButton).toBeVisible();

    const deleteURL = '/api/communication-logs/log/1';
    fetchMock.delete(deleteURL, 204);

    // confirm delete
    act(() => userEvent.click(confirmDeleteButton));
    await waitFor(() => expect(fetchMock.called(deleteURL)).toBe(true));
    await waitFor(() => {
      expect(JSON.parse(sessionStorage.getItem(sortingKey))).toMatchObject({
        activePage: 1,
        offset: 0,
      });
    });
    sessionStorage.removeItem(filterKey);
    sessionStorage.removeItem(sortingKey);
  });

  it('handles delete error', async () => {
    act(() => renderComm(userCentralOffice, '/communication-log'));
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /log id\. activate to sort ascending/i })
      ).toBeInTheDocument()
    );
    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'R01-CL-0001' })).toBeInTheDocument()
    );

    const actions = screen.getByRole('button', { name: 'Actions for R01-CL-0001' });
    act(() => userEvent.click(actions));

    const menu = await screen.findByRole('menu');
    expect(menu).toBeVisible();

    // click delete
    const deleteMenuItemButton = within(menu).getByRole('button', { name: /delete/i });
    act(() => userEvent.click(deleteMenuItemButton));

    // handle modal
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: /are you sure you want to delete this log\?/i })
      ).toBeInTheDocument()
    );
    const confirmDeleteButton = await screen.findByRole('button', {
      name: /confirm delete and reload page/i,
    });
    expect(confirmDeleteButton).toBeVisible();

    const deleteURL = '/api/communication-logs/log/1';
    fetchMock.delete(deleteURL, 500);

    // confirm delete
    act(() => userEvent.click(confirmDeleteButton));
    await waitFor(() => expect(fetchMock.called(deleteURL)).toBe(true));
  });

  it('has an actions menu with View and Delete - can View', async () => {
    const push = jest.fn();
    // eslint-disable-next-line global-require
    jest.spyOn(require('react-router'), 'useHistory').mockReturnValue({ push });

    act(() => renderComm(userCentralOffice, '/communication-log'));
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /log id\. activate to sort ascending/i })
      ).toBeInTheDocument()
    );
    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'R01-CL-0001' })).toBeInTheDocument()
    );

    const actions = screen.getByRole('button', { name: 'Actions for R01-CL-0001' });
    act(() => userEvent.click(actions));

    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: /view/i })[0]).toBeInTheDocument()
    );
    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: /delete/i })[0]).toBeInTheDocument()
    );

    const viewMenuItemButton = screen.getAllByRole('button', { name: /view/i })[0];
    act(() => userEvent.click(viewMenuItemButton));

    expect(push).toHaveBeenCalledWith('/communication-log/region/4/log/1/view');
  });

  it('lets you apply a filter', async () => {
    act(() => renderComm(userCentralOffice, '/communication-log'));
    const open = await screen.findByRole('button', { name: /open filters for this page/i });
    act(() => userEvent.click(open));
    await waitFor(() =>
      expect(
        screen.getByRole('button', {
          name: /apply filters for regional communication log dashboard/i,
        })
      ).toBeInTheDocument()
    );

    const [lastTopic] = Array.from(document.querySelectorAll('[name="topic"]')).slice(-1);
    act(() => userEvent.selectOptions(lastTopic, 'communicationDate'));
    const [lastCondition] = Array.from(document.querySelectorAll('[name="condition"]')).slice(-1);
    act(() => userEvent.selectOptions(lastCondition, 'is'));

    const select = screen.getByRole('combobox', { name: /date/i });
    userEvent.click(select);
    act(() => userEvent.selectOptions(select, 'Year to date'));

    const filterURL = `/api/communication-logs/region?sortBy=Log_ID&direction=desc&offset=0&limit=10&format=json&communicationDate.in[]=${currentYear}%2F01%2F01-${currentYear}%2F${currentMonth}%2F${currentDay}`;
    fetchMock.get(filterURL, { count: 0, rows: [] });

    const apply = screen.getByRole('button', {
      name: /apply filters for regional communication log dashboard/i,
    });
    act(() => userEvent.click(apply));

    expect(fetchMock.called(filterURL)).toBe(true);
  });

  it('lets you apply a result filter', async () => {
    const response = { count: 0, rows: [] };
    act(() => renderComm(userCentralOffice, '/communication-log'));
    const open = await screen.findByRole('button', { name: /open filters for this page/i });
    act(() => userEvent.click(open));
    await waitFor(() =>
      expect(
        screen.getByRole('button', {
          name: /apply filters for regional communication log dashboard/i,
        })
      ).toBeInTheDocument()
    );

    const [lastTopic] = Array.from(document.querySelectorAll('[name="topic"]')).slice(-1);
    act(() => userEvent.selectOptions(lastTopic, 'result'));

    const [lastCondition] = Array.from(document.querySelectorAll('[name="condition"]')).slice(-1);
    act(() => userEvent.selectOptions(lastCondition, 'is'));

    const select = await screen.findByText(/select result to filter by/i);
    await selectEvent.select(select, [COMMUNICATION_RESULTS[0]]);

    const filterURL = `/api/communication-logs/region?sortBy=Log_ID&direction=desc&offset=0&limit=10&format=json&result.in[]=${encodeURIComponent(COMMUNICATION_RESULTS[0])}`;
    fetchMock.get(filterURL, response);

    const apply = screen.getByRole('button', {
      name: /apply filters for regional communication log dashboard/i,
    });
    act(() => userEvent.click(apply));

    await waitFor(() => expect(fetchMock.called(filterURL)).toBe(true));
  });

  it('lets you apply a purpose filter', async () => {
    const response = { count: 0, rows: [] };
    act(() => renderComm(userCentralOffice, '/communication-log'));
    const open = await screen.findByRole('button', { name: /open filters for this page/i });
    act(() => userEvent.click(open));
    await waitFor(() =>
      expect(
        screen.getByRole('button', {
          name: /apply filters for regional communication log dashboard/i,
        })
      ).toBeInTheDocument()
    );

    const [lastTopic] = Array.from(document.querySelectorAll('[name="topic"]')).slice(-1);
    act(() => userEvent.selectOptions(lastTopic, 'purpose'));

    const [lastCondition] = Array.from(document.querySelectorAll('[name="condition"]')).slice(-1);
    act(() => userEvent.selectOptions(lastCondition, 'is'));

    const select = await screen.findByText(/select purpose to filter by/i);
    await selectEvent.select(select, [COMMUNICATION_PURPOSES[0]]);

    const filterURL = `/api/communication-logs/region?sortBy=Log_ID&direction=desc&offset=0&limit=10&format=json&purpose.in[]=${encodeURIComponent(COMMUNICATION_PURPOSES[0])}`;
    fetchMock.get(filterURL, response);

    const apply = screen.getByRole('button', {
      name: /apply filters for regional communication log dashboard/i,
    });
    act(() => userEvent.click(apply));

    await waitFor(() => expect(fetchMock.called(filterURL)).toBe(true));
  });

  it('does not show the region filter when the user has only one region', async () => {
    act(() => renderComm(userCentralOffice, '/communication-log'));
    const open = await screen.findByRole('button', { name: /open filters for this page/i });
    act(() => userEvent.click(open));
    await waitFor(() =>
      expect(
        screen.getByRole('button', {
          name: /apply filters for regional communication log dashboard/i,
        })
      ).toBeInTheDocument()
    );

    const [lastTopic] = Array.from(document.querySelectorAll('[name="topic"]')).slice(-1);
    expect(lastTopic.innerHTML).not.toContain('region');
  });

  it('shows alphabetized filters including region when the user has two regions', async () => {
    act(() => renderComm(userWithTwoRegions, '/communication-log'));
    const open = await screen.findByRole('button', { name: /open filters for this page/i });
    act(() => userEvent.click(open));
    await waitFor(() =>
      expect(
        screen.getByRole('button', {
          name: /apply filters for regional communication log dashboard/i,
        })
      ).toBeInTheDocument()
    );

    const [lastTopic] = Array.from(document.querySelectorAll('[name="topic"]')).slice(-1);
    const topicDisplays = Array.from(lastTopic.options)
      .map((option) => option.textContent)
      .filter((display) => display !== '- Select -');

    expect(topicDisplays).toContain('Region');
    expect(topicDisplays).toEqual(
      [...topicDisplays].sort((first, second) => first.localeCompare(second))
    );
  });

  it('allows you to remove a filter', async () => {
    act(() => renderComm(userWithTwoRegions, '/communication-log'));
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /this button removes the filter/i })
      ).toBeInTheDocument()
    );
    const remove = screen.getByRole('button', { name: /this button removes the filter/i });
    act(() => userEvent.click(remove));
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: /this button removes the filter/i })
      ).not.toBeInTheDocument()
    );
  });

  it('shows an error message if the fetch fails', async () => {
    fetchMock.get(defaultURL, 404, { overwriteRoutes: true });
    act(() => renderComm(userCentralOffice, '/communication-log'));
    await waitFor(() =>
      expect(screen.getByText(/error fetching communication logs/i)).toBeInTheDocument()
    );
  });

  it('defaults the add communication button to the home region, not the first permission region', async () => {
    window.sessionStorage.clear();
    const regionURL = `/api/communication-logs/region?sortBy=Log_ID&direction=desc&offset=0&limit=10&format=json&region.in[]=4&communicationDate.win=2022%2F07%2F01-${currentYear}%2F${currentMonth}%2F${currentDay}`;
    fetchMock.get(regionURL, { count: 0, rows: [] });

    act(() => renderComm(userHomeRegionNotFirstPermission, '/communication-log'));

    const addButton = await screen.findByRole('link', { name: /add communication/i });
    // The button must target the user's home region (4) where they have
    // read/write access, not the first region in their permission list (2).
    expect(addButton).toHaveAttribute('href', '/communication-log/region/4/log/new');
  });

  it('defaults the region filter to the home region, not the first permission region', async () => {
    // This hook persists filters in session storage across tests; clear it so we
    // assert against the freshly-computed default rather than a prior test's state.
    window.sessionStorage.clear();
    const regionURL = `/api/communication-logs/region?sortBy=Log_ID&direction=desc&offset=0&limit=10&format=json&region.in[]=4&communicationDate.win=2022%2F07%2F01-${currentYear}%2F${currentMonth}%2F${currentDay}`;
    fetchMock.get(regionURL, { count: 0, rows: [] });

    act(() => renderComm(userHomeRegionNotFirstPermission, '/communication-log'));

    const removeRegionFilter = await screen.findByRole('button', {
      name: /this button removes the filter: region is 4/i,
    });
    expect(removeRegionFilter).toBeInTheDocument();
  });

  it('shows the feedback survey with the feedback_survey flag', async () => {
    // Earlier tests leave saved filters behind, which can open the region permission modal
    window.sessionStorage.clear();
    mockActiveFeedbackSurvey('communication-log');
    renderComm(
      { ...userOneRegionNoCentralOffice, flags: ['feedback_survey'] },
      '/communication-log'
    );
    expect(
      await screen.findByRole('button', { name: /was this page helpful\?/i })
    ).toBeInTheDocument();
  });
});
