/* eslint-disable max-len */
import '@testing-library/jest-dom';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SCOPE_IDS } from '@ttahub/common';
import fetchMock from 'fetch-mock';
import { createMemoryHistory } from 'history';
import React from 'react';
import { Router } from 'react-router-dom';
import AriaLiveContext from '../../../AriaLiveContext';
import { mockRSSData, withFeedbackSurveyAccess } from '../../../testHelpers';
import UserContext from '../../../UserContext';
import { filtersToQueryString } from '../../../utils';
import QADashboard from '../index';

const history = createMemoryHistory();
const mockAnnounce = jest.fn();

const defaultUser = {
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

const baseSsdiApi = '/api/ssdi/api/dashboards/qa/';
const noTtaApi = `${baseSsdiApi}no-tta.sql?region.in[]=1&region.in[]=2&dataSetSelection[]=no_tta_widget`;
const feiApi = `${baseSsdiApi}fei.sql?region.in[]=1&region.in[]=2&dataSetSelection[]=with_fei_widget&dataSetSelection[]=with_fei_graph`;
const dashboardApi = `${baseSsdiApi}dashboard.sql?region.in[]=1&region.in[]=2&dataSetSelection[]=delivery_method_graph&dataSetSelection[]=role_graph&dataSetSelection[]=activity_widget`;
const classApi = `${baseSsdiApi}class.sql?region.in[]=1&region.in[]=2&dataSetSelection[]=with_class_widget`;
const RECIPIENTS_WITH_NO_TTA_DATA = [
  {
    data_set: 'no_tta_widget',
    records: '1',
    data: [
      {
        total: 1460,
        'recipients without tta': 794,
        '% recipients without tta': 54.38,
      },
    ],
  },
];

const RECIPIENT_CLASS_DATA = [
  {
    data_set: 'with_class_widget',
    records: '1',
    data: [
      {
        total: 1550,
        'recipients with class': 283,
        '% recipients with class': 18.26,
      },
    ],
    active_filters: ['regionIds', 'currentUserId'],
  },
];

const DASHBOARD_DATA = [
  {
    data_set: 'role_graph',
    records: '8',
    data: [
      {
        role_name: 'TTAC',
        percentage: 0.06,
        role_count: 16,
      },
      {
        role_name: 'SS',
        percentage: 0.24,
        role_count: 66,
      },
      {
        role_name: 'HS',
        percentage: 6.82,
        role_count: 1876,
      },
    ],
  },
  {
    data_set: 'delivery_method_graph',
    records: '48',
    data: [
      {
        month: '2024-01-01',
        hybrid_count: 18,
        virtual_count: 613,
        in_person_count: 310,
        hybrid_percentage: 1.91,
        virtual_percentage: 65.14,
        in_person_percentage: 32.94,
      },
      {
        month: '2024-02-01',
        hybrid_count: 8,
        virtual_count: 581,
        in_person_count: 307,
        hybrid_percentage: 0.89,
        virtual_percentage: 64.84,
        in_person_percentage: 34.26,
      },
      {
        month: '2024-03-01',
        hybrid_count: 22,
        virtual_count: 619,
        in_person_count: 360,
        hybrid_percentage: 2.2,
        virtual_percentage: 61.84,
        in_person_percentage: 35.96,
      },
    ],
  },
  {
    data_set: 'activity_widget',
    records: '1',
    data: [
      {
        filtered_reports: 38462,
      },
    ],
  },
];

const ROOT_CAUSE_FEI_GOALS_DATA = [
  {
    data_set: 'with_fei_graph',
    record: '6',
    data: [
      {
        rootCause: 'Facilities',
        percentage: 9,
        response_count: 335,
      },
      {
        rootCause: 'Workforce',
        percentage: 46,
        response_count: 1656,
      },
      {
        rootCause: 'Community Partnerships',
        percentage: 8,
        response_count: 275,
      },
      {
        rootCause: 'Family Circumstances',
        percentage: 11,
        response_count: 391,
      },
      {
        rootCause: 'Other ECE Care Options',
        percentage: 18,
        response_count: 637,
      },
      {
        rootCause: 'Unavailable',
        percentage: 8,
        response_count: 295,
      },
    ],
    active_filters: ['regionIds', 'currentUserId'],
  },
  {
    data_set: 'with_fei_widget',
    records: '1',
    data: [
      {
        total: 1550,
        'recipients with fei': 858,
        '% recipients with fei': 55.35,
      },
    ],
    active_filters: ['regionIds', 'currentUserId'],
  },
];

describe('QA Dashboard page', () => {
  beforeEach(() => {
    // Filters persist in session storage and the URL; start every test from the default filters.
    window.sessionStorage.clear();
    history.replace({ search: '' });

    // Mock Recipients with no TTA data.
    fetchMock.get(noTtaApi, RECIPIENTS_WITH_NO_TTA_DATA);

    // Mock Recipients with OHS standard FEI goal data.
    fetchMock.get(feiApi, ROOT_CAUSE_FEI_GOALS_DATA);

    // Mock Recipients with OHS standard CLASS data.
    fetchMock.get(classApi, RECIPIENT_CLASS_DATA);

    // Mock Dashboard data.
    fetchMock.get(dashboardApi, DASHBOARD_DATA);

    fetchMock.get('/api/feeds/item?tag=ttahub-qa-dash-filters', mockRSSData());
  });

  afterEach(() => fetchMock.restore());

  const renderQADashboard = (user = defaultUser) => {
    render(
      <UserContext.Provider value={{ user }}>
        <AriaLiveContext.Provider value={{ announce: mockAnnounce }}>
          <Router history={history}>
            <QADashboard user={user} />
          </Router>
        </AriaLiveContext.Provider>
      </UserContext.Provider>
    );
  };

  it('renders correctly', async () => {
    renderQADashboard();

    // Header
    expect(await screen.findByText('Quality assurance dashboard')).toBeVisible();

    // Overview
    expect(await screen.findByText('Recipients with OHS standard FEI goal')).toBeVisible();
    expect(await screen.findByText('Recipients with OHS standard CLASS goal')).toBeVisible();

    // Assert test data.
    await act(async () => {
      await waitFor(() => {
        expect(screen.getByText('18.26%')).toBeVisible();
        expect(screen.getByText('55.35%')).toBeVisible();
      });
    });
  });

  it('hides the feedback survey for non-admins', async () => {
    renderQADashboard();

    expect(await screen.findByText('Quality assurance dashboard')).toBeVisible();
    expect(fetchMock.called('begin:/api/feedback/survey/active')).toBe(false);
    expect(
      screen.queryByRole('button', { name: /was this page helpful\?/i })
    ).not.toBeInTheDocument();
  });

  it('shows the feedback survey for admins', async () => {
    fetchMock.get('/api/feedback/survey/active?pageId=qa-dashboard', {
      pageId: 'qa-dashboard',
      survey: {
        id: 1,
        pageId: 'qa-dashboard',
        endDate: null,
        questions: [{ id: 1, questionText: 'Did you find this page helpful?', order: 1 }],
      },
      completed: false,
    });
    renderQADashboard(withFeedbackSurveyAccess(defaultUser));

    expect(
      await screen.findByRole('button', { name: /was this page helpful\?/i })
    ).toBeInTheDocument();
  });

  it('only offers the supported filters', async () => {
    renderQADashboard();

    expect(await screen.findByText('Quality assurance dashboard')).toBeVisible();

    userEvent.click(await screen.findByRole('button', { name: /open filters for this page/i }));
    userEvent.click(await screen.findByRole('button', { name: /add new filter/i }));

    const selectFilters = screen.queryAllByLabelText(/select a filter/i);
    const select = selectFilters[selectFilters.length - 1];
    const optionValues = Array.from(select.querySelectorAll('option'))
      .map((option) => option.value)
      .filter(Boolean);

    expect(optionValues.sort()).toEqual(
      [
        'activityReportGoalResponse',
        'group',
        'programType',
        'region',
        'standard',
        'stateCode',
        'topic',
        'ttaType',
      ].sort()
    );
  });

  it('removes region filter when user has only one region', async () => {
    const u = {
      homeRegionId: 14,
      permissions: [
        {
          regionId: 2,
          scopeId: SCOPE_IDS.READ_ACTIVITY_REPORTS,
        },
      ],
    };
    renderQADashboard(u);

    // Header
    expect(await screen.findByText('Quality assurance dashboard')).toBeVisible();

    const filters = await screen.findByRole('button', {
      name: /open filters for this page/i,
    });

    act(() => {
      userEvent.click(filters);
    });

    // click the button 'Add new filter'.
    const addFilter = await screen.findByRole('button', { name: /add new filter/i });
    act(() => {
      userEvent.click(addFilter);
    });
    const selectFilters = screen.queryAllByLabelText(/select a filter/i);
    const select = selectFilters[selectFilters.length - 1];

    // expect select not to have "region" as an option
    const option = select.querySelector('option[value="region"]');
    expect(option).toBeNull();
  });

  it('does not send removed date filters that linger in the URL to the SSDI requests', async () => {
    // Simulate a previously-saved AR start date filter still present in the URL/session state.
    // This topic was removed from the QA dashboard filter config, so it is hidden in the UI and
    // must not be forwarded to the SSDI requests.
    const persistedFilters = [
      { id: '1', topic: 'region', condition: 'is', query: 1 },
      { id: '2', topic: 'region', condition: 'is', query: 2 },
      { id: '3', topic: 'startDate', condition: 'is within', query: '2024/01/01-2024/12/31' },
    ];
    history.push({ search: `?${filtersToQueryString(persistedFilters)}` });

    try {
      renderQADashboard();

      // Wait for the overview to render. The mocked SSDI endpoints intentionally omit any
      // startDate param, so data only renders when every request matches a mock; a leaked
      // startDate filter would prevent this from showing.
      expect(await screen.findByText('55.35%')).toBeVisible();

      // Explicitly assert no SSDI request carried the removed startDate filter.
      const requestedStartDate = fetchMock.calls().some(([url]) => url.includes('startDate'));
      expect(requestedStartDate).toBe(false);
    } finally {
      history.push({ search: '' });
    }
  });

  it('requires a region before loading the approval rate widget', async () => {
    history.replace({ search: '', state: { filtersExplicitlyEmptyFor: 'qa-dashboard' } });
    const withoutAllRegions = (script) => (url) =>
      url.startsWith(`${baseSsdiApi}${script}.sql`) && !url.includes('region.in[]=2');
    fetchMock.get(withoutAllRegions('no-tta'), RECIPIENTS_WITH_NO_TTA_DATA);
    fetchMock.get(withoutAllRegions('fei'), ROOT_CAUSE_FEI_GOALS_DATA);
    fetchMock.get(withoutAllRegions('class'), RECIPIENT_CLASS_DATA);
    fetchMock.get(withoutAllRegions('dashboard'), DASHBOARD_DATA);
    fetchMock.get('begin:/api/widgets/approvalRateByDeadline', {
      regions: [1],
      records: [],
    });

    renderQADashboard();

    const heading = await screen.findByRole('heading', { name: 'Approval rate by deadline' });
    const widget = heading.closest('.smart-hub-widget-container');
    expect(within(widget).getByText('Filters not applied')).toBeVisible();
    expect(within(widget).getByRole('button', { name: 'Show filter information' })).toBeVisible();
    expect(within(widget).getByText('Select a Region filter to view this data.')).toBeInTheDocument();
    expect(within(widget).queryByRole('button', { name: /open actions/i })).not.toBeInTheDocument();
    expect(within(widget).queryByText('No results found.')).not.toBeInTheDocument();
    expect(fetchMock.called('begin:/api/widgets/approvalRateByDeadline')).toBe(false);

    userEvent.click(screen.getByRole('button', { name: /open filters for this page/i }));
    userEvent.selectOptions(screen.getByLabelText(/select a filter/i), 'region');
    userEvent.selectOptions(document.querySelector('[name="condition"]'), 'is');
    userEvent.selectOptions(screen.getByRole('combobox', { name: 'Select region to filter by' }), '1');
    userEvent.click(screen.getByRole('button', { name: /apply filters for QA dashboard/i }));

    await waitFor(() => {
      expect(fetchMock.called('begin:/api/widgets/approvalRateByDeadline')).toBe(true);
    });
    expect(fetchMock.lastUrl('begin:/api/widgets/approvalRateByDeadline')).toContain('region.in[]=1');
    const updatedWidget = screen.getByRole('heading', { name: 'Approval rate by deadline' })
      .closest('.smart-hub-widget-container');
    expect(within(updatedWidget).queryByText('Filters not applied')).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /open actions for approval rate by deadline/i }))
      .toBeVisible();
  });

  it('requires a region even when another filter is applied', async () => {
    history.push({
      search: `?${filtersToQueryString([
        { id: '1', topic: 'standard', condition: 'is', query: ['Child Safety'] },
      ])}`,
    });
    fetchMock.get((url) => url.startsWith(`${baseSsdiApi}no-tta.sql?`), RECIPIENTS_WITH_NO_TTA_DATA);
    fetchMock.get((url) => url.startsWith(`${baseSsdiApi}fei.sql?`), ROOT_CAUSE_FEI_GOALS_DATA);
    fetchMock.get((url) => url.startsWith(`${baseSsdiApi}class.sql?`), RECIPIENT_CLASS_DATA);
    fetchMock.get((url) => url.startsWith(`${baseSsdiApi}dashboard.sql?`), DASHBOARD_DATA);

    renderQADashboard();

    const heading = await screen.findByRole('heading', { name: 'Approval rate by deadline' });
    const widget = heading.closest('.smart-hub-widget-container');
    expect(within(widget).getByText('Filters not applied')).toBeVisible();
    expect(within(widget).queryByRole('button', { name: /open actions/i })).not.toBeInTheDocument();
    expect(fetchMock.called('begin:/api/widgets/approvalRateByDeadline')).toBe(false);
  });

  it.each([
    ['multiple', defaultUser],
    ['one', { ...defaultUser, permissions: [defaultUser.permissions[0]] }],
  ])('loads the widget with hidden default filters for %s accessible regions', async (_, user) => {
    fetchMock.get('begin:/api/widgets/approvalRateByDeadline', { regions: [1, 2], records: [] });
    renderQADashboard(user);

    await waitFor(() => {
      expect(fetchMock.called('begin:/api/widgets/approvalRateByDeadline')).toBe(true);
    });
    const widget = screen.getByRole('heading', { name: 'Approval rate by deadline' })
      .closest('.smart-hub-widget-container');
    expect(within(widget).queryByText('Filters not applied')).not.toBeInTheDocument();
  });

  it('applies the goal category filter to the AR widgets but not to approval rate by deadline', async () => {
    const persistedFilters = [
      { id: '1', topic: 'region', condition: 'is', query: 1 },
      { id: '2', topic: 'region', condition: 'is', query: 2 },
      { id: '3', topic: 'standard', condition: 'is', query: ['Child Safety'] },
    ];
    history.push({ search: `?${filtersToQueryString(persistedFilters)}` });

    fetchMock.get(
      (url) => url.startsWith(`${baseSsdiApi}dashboard.sql`) && url.includes('standard.in'),
      DASHBOARD_DATA
    );
    fetchMock.get('begin:/api/widgets/approvalRateByDeadline', {
      regions: [],
      records: [],
      showDashboardFiltersNotApplicable: false,
    });

    try {
      renderQADashboard();

      expect(await screen.findByText('55.35%')).toBeVisible();

      // Goal category is sent to the AR dashboard script only.
      const ssdiCalls = fetchMock.calls().map(([url]) => url);
      const dashboardCall = ssdiCalls.find((url) => url.includes('dashboard.sql'));
      expect(dashboardCall).toContain('standard.in');
      const otherSsdiCalls = ssdiCalls.filter(
        (url) => url.includes('/api/ssdi/') && !url.includes('dashboard.sql')
      );
      expect(otherSsdiCalls.length).toBeGreaterThan(0);
      for (const url of otherSsdiCalls) {
        expect(url).not.toContain('standard');
      }

      // Approval rate only supports region, so it shows the "filters not applied" message.
      const approvalSubtitle = await screen.findByText(
        'Percentage of activity reports approved by the expected deadline.'
      );
      await waitFor(() => {
        expect(approvalSubtitle.closest('.approval-rate-subtitle')).toHaveTextContent(
          'Filters not applied'
        );
      });

      // Delivery method and role widgets apply the filter, so they show no message.
      const deliveryHeading = await screen.findByRole('heading', { name: /delivery method/i });
      expect(deliveryHeading.closest('.smart-hub-widget-container')).not.toHaveTextContent(
        'Filters not applied'
      );
      const roleHeading = await screen.findByRole('heading', {
        name: /percentage of activity reports by role/i,
      });
      expect(roleHeading.closest('.smart-hub-widget-container')).not.toHaveTextContent(
        'Filters not applied'
      );
    } finally {
      history.push({ search: '' });
    }
  });

  it('renders the graphs correctly if the records are null', async () => {
    fetchMock.restore();

    fetchMock.get('/api/feeds/item?tag=ttahub-qa-dash-filters', mockRSSData());
    // Mock Recipients with no TTA data.
    fetchMock.get(noTtaApi, [
      {
        data_set: 'no_tta_widget',
        records: '1',
        data: [
          {
            total: 1460,
            'recipients without tta': 941,
            '% recipients without tta': null,
          },
        ],
      },
    ]);

    // Mock Recipients with OHS standard FEI goal data.
    fetchMock.get(feiApi, [
      {
        data_set: 'with_fei_graph',
        records: '6',
        data: [
          {
            rootCause: 'Facilities',
            percentage: 9,
            response_count: 335,
          },
          {
            rootCause: 'Workforce',
            percentage: 46,
            response_count: 1656,
          },
          {
            rootCause: 'Community Partnerships',
            percentage: 8,
            response_count: 275,
          },
          {
            rootCause: 'Family Circumstances',
            percentage: 11,
            response_count: 393,
          },
          {
            rootCause: 'Other ECE Care Options',
            percentage: 18,
            response_count: 639,
          },
          {
            rootCause: 'Unavailable',
            percentage: 8,
            response_count: 295,
          },
        ],
        active_filters: ['currentUserId'],
      },
      {
        data_set: 'with_fei_widget',
        records: '1',
        data: [
          {
            total: 1550,
            'grants with fei': 1042,
            'recipients with fei': 858,
            '% recipients with fei': null,
          },
        ],
        active_filters: ['currentUserId'],
      },
    ]);

    // Mock Recipients with OHS standard CLASS data.
    fetchMock.get(classApi, [
      {
        data_set: 'with_class_widget',
        records: '1',
        data: [
          {
            total: 1550,
            'grants with class': 327,
            'recipients with class': 267,
            '% recipients with class': null,
          },
        ],
        active_filters: ['currentUserId'],
      },
    ]);

    // Mock Dashboard data.
    fetchMock.get(dashboardApi, [
      {
        data_set: 'activity_widget',
        records: '1',
        data: [
          {
            filtered_reports: 38462,
          },
        ],
      },
      {
        data_set: 'role_graph',
        records: '0',
        data: null,
      },
      {
        data_set: 'delivery_method_graph',
        records: '1',
        data: [
          {
            month: 'Total',
            hybrid_count: null,
            virtual_count: null,
            in_person_count: null,
            hybrid_percentage: 0,
            virtual_percentage: 0,
            in_person_percentage: 0,
          },
        ],
      },
    ]);
    renderQADashboard();

    // Header
    expect(await screen.findByText('Quality assurance dashboard')).toBeVisible();

    // Overview
    expect(await screen.findByText('Recipients with OHS standard FEI goal')).toBeVisible();
    expect(await screen.findByText('Recipients with OHS standard CLASS goal')).toBeVisible();

    // Assert test data.
    await act(async () => {
      await waitFor(() => {
        expect(screen.getByText('Delivery method')).toBeVisible();
        expect(screen.getByText('Percentage of activity reports by role')).toBeVisible();
        expect(screen.getByText('Root cause on FEI goals')).toBeVisible();
      });
    });
  });

  it('renders the graphs correctly with empty data', async () => {
    fetchMock.restore();

    fetchMock.get('/api/feeds/item?tag=ttahub-qa-dash-filters', mockRSSData());

    // Mock Recipients with no TTA data.
    fetchMock.get(noTtaApi, [
      {
        data_set: 'no_tta_widget',
        records: '1',
        data: [],
      },
    ]);

    // Mock Recipients with OHS standard FEI goal data.
    fetchMock.get(feiApi, [
      {
        data_set: 'with_fei_graph',
        records: '6',
        data: [
          {
            rootCause: 'Facilities',
            percentage: 9,
            response_count: 335,
          },
          {
            rootCause: 'Workforce',
            percentage: 46,
            response_count: 1656,
          },
          {
            rootCause: 'Community Partnerships',
            percentage: 8,
            response_count: 275,
          },
          {
            rootCause: 'Family Circumstances',
            percentage: 11,
            response_count: 393,
          },
          {
            rootCause: 'Other ECE Care Options',
            percentage: 18,
            response_count: 639,
          },
          {
            rootCause: 'Unavailable',
            percentage: 8,
            response_count: 295,
          },
        ],
        active_filters: ['currentUserId'],
      },
      {
        data_set: 'with_fei_widget',
        records: '1',
        data: [],
        active_filters: ['currentUserId'],
      },
    ]);

    // Mock Recipients with OHS standard CLASS data.
    fetchMock.get(classApi, [
      {
        data_set: 'with_class_widget',
        records: '1',
        data: [],
        active_filters: ['currentUserId'],
      },
    ]);

    // Mock Dashboard data.
    fetchMock.get(dashboardApi, [
      {
        data_set: 'role_graph',
        records: '0',
        data: null,
      },
      {
        data_set: 'delivery_method_graph',
        records: '1',
        data: [
          {
            month: 'Total',
            hybrid_count: null,
            virtual_count: null,
            in_person_count: null,
            hybrid_percentage: 0,
            virtual_percentage: 0,
            in_person_percentage: 0,
          },
        ],
      },
      {
        data_set: 'activity_widget',
        records: '1',
        data: [
          {
            filtered_reports: 38462,
          },
        ],
      },
    ]);
    renderQADashboard();

    // Header
    expect(await screen.findByText('Quality assurance dashboard')).toBeVisible();

    // Overview
    expect(await screen.findByText('Recipients with OHS standard FEI goal')).toBeVisible();
    expect(await screen.findByText('Recipients with OHS standard CLASS goal')).toBeVisible();

    // Assert test data.
    await act(async () => {
      await waitFor(() => {
        expect(screen.getByText('Delivery method')).toBeVisible();
        expect(screen.getByText('Percentage of activity reports by role')).toBeVisible();
        expect(screen.getByText('Root cause on FEI goals')).toBeVisible();
      });
    });
  });

  it('defaults filtered reports to zero when the activity widget has no data', async () => {
    fetchMock.restore();

    fetchMock.get('/api/feeds/item?tag=ttahub-qa-dash-filters', mockRSSData());

    fetchMock.get(noTtaApi, RECIPIENTS_WITH_NO_TTA_DATA);
    fetchMock.get(feiApi, ROOT_CAUSE_FEI_GOALS_DATA);
    fetchMock.get(classApi, RECIPIENT_CLASS_DATA);

    // Mock Dashboard data with an empty activity_widget data set so the
    // `activityWidgetData.data.length ? ... : 0` fallback branch runs.
    fetchMock.get(dashboardApi, [
      {
        data_set: 'role_graph',
        records: '0',
        data: null,
      },
      {
        data_set: 'delivery_method_graph',
        records: '1',
        data: [
          {
            month: 'Total',
            hybrid_count: null,
            virtual_count: null,
            in_person_count: null,
            hybrid_percentage: 0,
            virtual_percentage: 0,
            in_person_percentage: 0,
          },
        ],
      },
      {
        data_set: 'activity_widget',
        records: '0',
        data: [],
      },
    ]);

    renderQADashboard();

    // Header
    expect(await screen.findByText('Quality assurance dashboard')).toBeVisible();

    // Assert the dashboard still renders its graphs.
    await act(async () => {
      await waitFor(() => {
        expect(screen.getByText('Delivery method')).toBeVisible();
        expect(screen.getByText('Percentage of activity reports by role')).toBeVisible();
      });
    });
  });

  it('shows an error when fetching QA data fails', async () => {
    fetchMock.restore();

    fetchMock.get('/api/feeds/item?tag=ttahub-qa-dash-filters', mockRSSData());

    // Force the SSDI requests to fail so the catch branch runs.
    fetchMock.get(noTtaApi, 500);
    fetchMock.get(feiApi, 500);
    fetchMock.get(classApi, 500);
    fetchMock.get(dashboardApi, 500);

    renderQADashboard();

    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to fetch QA data');
  });
});
