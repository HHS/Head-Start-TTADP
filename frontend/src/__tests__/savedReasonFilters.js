import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import { SCOPE_IDS } from '@ttahub/common';
import fetchMock from 'fetch-mock';
import { createMemoryHistory } from 'history';
import React from 'react';
import { Router } from 'react-router-dom';
import AppLoadingContext from '../AppLoadingContext';
import AriaLiveContext from '../AriaLiveContext';
import { REGIONAL_RESOURCE_DASHBOARD_FILTER_KEY } from '../Constants';
import CourseDashboard from '../pages/CourseDashboard';
import Landing from '../pages/Landing';
import { GOALS_OBJECTIVES_FILTER_KEY } from '../pages/RecipientRecord/pages/constants';
import GoalsObjectives from '../pages/RecipientRecord/pages/GoalsObjectives';
import RegionalDashboard from '../pages/RegionalDashboard';
import ResourcesDashboard from '../pages/ResourcesDashboard';
import UserContext from '../UserContext';

// The "Reasons" filter was removed (TTAHUB-6130), but bookmarked URLs and open
// browser sessions can still contain it.
const REASON = 'Monitoring | Deficiency';

const regionFilter = { id: 'region-1', topic: 'region', condition: 'is', query: ['1'] };
const topicFilter = { id: 'topic-1', topic: 'topic', condition: 'is', query: ['CLASS'] };
const reasonFilter = { id: 'reason-1', topic: 'reason', condition: 'is', query: [REASON] };
const reasonQuery = `reason.in[]=${encodeURIComponent(REASON)}`;

const user = {
  name: 'test@test.com',
  homeRegionId: 1,
  permissions: [1, 2].map((regionId) => ({
    regionId,
    scopeId: SCOPE_IDS.READ_ACTIVITY_REPORTS,
  })),
};

const pages = [
  {
    name: 'Landing',
    filterKey: 'landing-filters',
    api: '/api/activity-reports/alerts',
    keptFilter: regionFilter,
    keptQuery: 'region.in[]=1',
    page: <Landing />,
  },
  {
    name: 'Regional dashboard',
    filterKey: 'regional-dashboard-filters-activity-reports-1',
    api: '/api/widgets/overview',
    keptFilter: regionFilter,
    keptQuery: 'region.in[]=1',
    page: (
      <RegionalDashboard
        match={{ params: { reportType: 'activity-reports' }, path: '', url: '' }}
      />
    ),
  },
  {
    name: 'Resources dashboard',
    filterKey: REGIONAL_RESOURCE_DASHBOARD_FILTER_KEY,
    api: '/api/resources/flat',
    keptFilter: regionFilter,
    keptQuery: 'region.in[]=1',
    page: <ResourcesDashboard />,
  },
  {
    name: 'Course dashboard',
    filterKey: REGIONAL_RESOURCE_DASHBOARD_FILTER_KEY,
    api: '/api/courses/dashboard',
    keptFilter: regionFilter,
    keptQuery: 'region.in[]=1',
    page: <CourseDashboard />,
  },
  {
    name: 'Recipient goals',
    filterKey: GOALS_OBJECTIVES_FILTER_KEY('401'),
    api: '/api/recipient/401/region/1/goals',
    keptFilter: topicFilter,
    keptQuery: 'topic.in[]=CLASS',
    page: (
      <GoalsObjectives
        recipientId="401"
        regionId="1"
        recipient={{ grants: [], missingStandardGoals: [] }}
        location={{ state: {}, hash: '', pathname: '', search: '' }}
      />
    ),
  },
];

const cases = pages.flatMap((page) => [
  { ...page, source: 'URL' },
  { ...page, source: 'session storage' },
]);

describe('saved reason filters', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    fetchMock.get('/api/topic', []);
    // Page content is irrelevant here, only which queries are sent. Pages render
    // their error/loading states.
    fetchMock.mock('*', 500);
  });

  afterEach(() => {
    fetchMock.restore();
    window.sessionStorage.clear();
  });

  it.each(cases)(
    'are removed from $name when restored from $source',
    async ({ filterKey, api, keptFilter, keptQuery, page, source }) => {
      const fromUrl = source === 'URL';
      if (!fromUrl) {
        window.sessionStorage.setItem(filterKey, JSON.stringify([keptFilter, reasonFilter]));
      }
      const history = createMemoryHistory({
        initialEntries: [fromUrl ? `/?${keptQuery}&${reasonQuery}` : '/'],
      });

      render(
        <AppLoadingContext.Provider value={{ setIsAppLoading: jest.fn(), isAppLoading: false }}>
          <AriaLiveContext.Provider value={{ announce: jest.fn() }}>
            <UserContext.Provider value={{ user }}>
              <Router history={history}>{page}</Router>
            </UserContext.Provider>
          </AriaLiveContext.Provider>
        </AppLoadingContext.Provider>
      );

      const calledUrls = () => fetchMock.calls().map(([url]) => url);
      await waitFor(() =>
        expect(calledUrls().some((url) => url.startsWith(api) && url.includes(keptQuery))).toBe(
          true
        )
      );

      // never queried, even on the first render
      expect(calledUrls().filter((url) => url.includes('reason.'))).toEqual([]);

      // the other saved filter is kept, and the cleaned filters are persisted
      expect(history.location.search).toBe(`?${keptQuery}`);
      expect(JSON.parse(window.sessionStorage.getItem(filterKey))).toEqual([
        expect.objectContaining({ topic: keptFilter.topic, query: keptFilter.query }),
      ]);

      // no pill is shown for the removed filter
      expect(
        screen.getAllByRole('button', { name: /this button removes the filter/i })
      ).toHaveLength(1);
    }
  );
});
