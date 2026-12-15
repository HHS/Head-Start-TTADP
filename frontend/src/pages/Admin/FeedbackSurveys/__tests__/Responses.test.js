import '@testing-library/jest-dom';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fetchMock from 'fetch-mock';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { blobToCsvDownload } from '../../../../utils';
import Responses from '../Responses';

jest.mock('../../../../utils', () => ({
  ...jest.requireActual('../../../../utils'),
  blobToCsvDownload: jest.fn(),
}));

const SURVEY_DEFINITIONS = {
  active: [
    {
      id: 5,
      pageId: 'qa-dashboard',
      startDate: '2026-10-01',
      endDate: '2026-10-31',
      status: 'active',
      questions: [],
    },
  ],
  closed: [
    {
      id: 3,
      pageId: 'activity-reports-landing',
      startDate: '2026-04-01',
      endDate: '2026-04-30',
      status: 'closed',
      questions: [],
    },
  ],
  pages: { 'qa-dashboard': 'QA dashboard', 'activity-reports-landing': 'Activity reports' },
};

const ROWS = [
  {
    id: 'a1b2c3d4-0000-4000-8000-000000000001',
    regionId: 1,
    userRoles: ['Grants Specialist'],
    pageId: 'qa-dashboard',
    response: 'yes',
    comment: 'Great',
    submittedAt: '2026-03-18',
    question: { id: 9, questionText: 'Did you find this page helpful?' },
  },
  {
    id: 'a1b2c3d4-0000-4000-8000-000000000002',
    regionId: null,
    userRoles: [],
    pageId: 'activity-reports-landing',
    response: 'no',
    comment: null,
    submittedAt: '2026-03-18',
    question: null,
  },
];

const SUMMARY = {
  totals: { yes: 1, no: 1 },
  byMonth: [{ month: '2026-03', yes: 1, no: 1 }],
  filterOptions: { regionIds: [1, 4], userRoles: ['Grants Specialist', 'Program Specialist'] },
};

const EMPTY_SUMMARY = {
  totals: { yes: 0, no: 0 },
  byMonth: [],
  filterOptions: { regionIds: [], userRoles: [] },
};

const LIST_DEFAULTS = 'sortBy=submittedAt&sortDir=desc&limit=100&offset=0';

const renderResponses = (initialEntry = '/admin/feedback-surveys/responses') =>
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Responses />
    </MemoryRouter>
  );

const listCalls = () =>
  fetchMock
    .calls()
    .map(([url]) => url)
    .filter((url) => url.startsWith('/api/admin/feedback-surveys?'));

describe('Feedback survey Responses', () => {
  beforeEach(() => {
    fetchMock.get('/api/admin/feedback-survey-definitions', SURVEY_DEFINITIONS);
    fetchMock.get('begin:/api/admin/feedback-surveys/summary', SUMMARY);
    fetchMock.get('begin:/api/admin/feedback-surveys?', { rows: ROWS, total: 2 });
  });

  afterEach(() => {
    fetchMock.restore();
    jest.clearAllMocks();
  });

  it('renders rows, charts, and filter options from the API', async () => {
    renderResponses();

    expect(await screen.findByRole('cell', { name: 'Region 1' })).toBeVisible();
    expect(screen.getByRole('cell', { name: 'Grants Specialist' })).toBeVisible();
    expect(screen.getByRole('cell', { name: 'Did you find this page helpful?' })).toBeVisible();
    expect(screen.getByText('Great')).toBeVisible();

    const secondRow = screen.getByRole('cell', { name: 'activity-reports-landing' }).closest('tr');
    expect(within(secondRow).getAllByText('--')).toHaveLength(4);
    expect(within(secondRow).getByText('No')).toBeVisible();

    expect(screen.getByRole('heading', { name: /yes and no responses$/i })).toBeVisible();
    expect(screen.getByRole('heading', { name: /yes and no responses by month/i })).toBeVisible();

    const region = screen.getByLabelText('Region');
    expect(within(region).getByRole('option', { name: 'Region 4' })).toBeInTheDocument();
    const role = screen.getByLabelText('User role');
    expect(within(role).getByRole('option', { name: 'Program Specialist' })).toBeInTheDocument();
    const pageSelect = screen.getByLabelText('Page');
    expect(within(pageSelect).getByRole('option', { name: 'QA dashboard' })).toBeInTheDocument();
    const survey = screen.getByLabelText('Survey');
    expect(
      within(survey).getByRole('option', {
        name: 'Activity reports: 04/01/2026 - 04/30/2026 (closed)',
      })
    ).toBeInTheDocument();

    expect(listCalls()).toContain(`/api/admin/feedback-surveys?${LIST_DEFAULTS}`);
  });

  it('shows the monthly chart data as a table', async () => {
    renderResponses();

    await userEvent.click(
      await screen.findByRole('button', { name: /open actions for yes and no responses by month/i })
    );
    await userEvent.click(screen.getByRole('button', { name: 'Display table' }));

    const table = screen.getByRole('table', {
      name: /yes and no feedback survey responses by month/i,
    });
    expect(within(table).getAllByText('Mar 2026').length).toBeGreaterThan(0);
    const yesRow = within(table).getByText('Yes').closest('tr');
    expect(within(yesRow).getByText('1')).toBeInTheDocument();
  });

  it('sends filters to the list and summary endpoints', async () => {
    renderResponses();
    await screen.findByRole('cell', { name: 'Region 1' });

    await userEvent.selectOptions(screen.getByLabelText('Response'), 'no');
    await userEvent.selectOptions(screen.getByLabelText('Region'), '4');

    await waitFor(() => {
      expect(fetchMock.called('/api/admin/feedback-surveys/summary?response=no&regionId=4')).toBe(
        true
      );
      expect(
        fetchMock.called(`/api/admin/feedback-surveys?response=no&regionId=4&${LIST_DEFAULTS}`)
      ).toBe(true);
    });
  });

  it('starts filtered to the survey in the URL', async () => {
    renderResponses('/admin/feedback-surveys/responses?surveyId=3');

    await waitFor(() => {
      expect(fetchMock.called(`/api/admin/feedback-surveys?surveyId=3&${LIST_DEFAULTS}`)).toBe(
        true
      );
    });
    expect(screen.getByLabelText('Survey')).toHaveValue('3');
  });

  it('sorts on the server when a column header is clicked', async () => {
    renderResponses();
    await screen.findByRole('cell', { name: 'Region 1' });

    await userEvent.click(screen.getByRole('button', { name: /^region\. activate to sort/i }));
    await waitFor(() => {
      expect(
        fetchMock.called(
          '/api/admin/feedback-surveys?sortBy=regionId&sortDir=asc&limit=100&offset=0'
        )
      ).toBe(true);
    });

    await userEvent.click(screen.getByRole('button', { name: /^region\. activate to sort/i }));
    await waitFor(() => {
      expect(
        fetchMock.called(
          '/api/admin/feedback-surveys?sortBy=regionId&sortDir=desc&limit=100&offset=0'
        )
      ).toBe(true);
    });
  });

  it('resets filters and sort to defaults', async () => {
    renderResponses();
    await screen.findByRole('cell', { name: 'Region 1' });

    await userEvent.type(screen.getByLabelText('Search'), 'x');
    await userEvent.click(screen.getByRole('button', { name: /^submitted\. activate to sort/i }));
    await userEvent.click(screen.getByRole('button', { name: /reset filters/i }));

    expect(screen.getByLabelText('Search')).toHaveValue('');
    await waitFor(() => {
      expect(listCalls()[listCalls().length - 1]).toBe(
        `/api/admin/feedback-surveys?${LIST_DEFAULTS}`
      );
    });
  });

  it('exports the filtered responses as CSV from the server', async () => {
    fetchMock.get(
      '/api/admin/feedback-surveys?response=yes&sortBy=submittedAt&sortDir=desc&format=csv',
      {
        body: '"Submitted"',
        headers: { 'Content-Type': 'text/csv' },
      }
    );
    renderResponses();
    await screen.findByRole('cell', { name: 'Region 1' });

    await userEvent.selectOptions(screen.getByLabelText('Response'), 'yes');
    await userEvent.click(screen.getByRole('button', { name: /export table/i }));

    await waitFor(() => expect(blobToCsvDownload).toHaveBeenCalled());
    expect(blobToCsvDownload.mock.calls[0][1]).toMatch(/^feedback-surveys-\d{4}-\d{2}-\d{2}\.csv$/);
  });

  it('shows an error when the CSV export fails', async () => {
    // Routes match in order, so register the failing CSV route before the list route
    fetchMock.restore();
    fetchMock.get('/api/admin/feedback-survey-definitions', SURVEY_DEFINITIONS);
    fetchMock.get('begin:/api/admin/feedback-surveys/summary', SUMMARY);
    fetchMock.get('/api/admin/feedback-surveys?sortBy=submittedAt&sortDir=desc&format=csv', 500);
    fetchMock.get('begin:/api/admin/feedback-surveys?', { rows: ROWS, total: 2 });
    renderResponses();
    await screen.findByRole('cell', { name: 'Region 1' });

    await userEvent.click(screen.getByRole('button', { name: /export table/i }));

    expect(await screen.findByText('There was an error exporting responses.')).toBeVisible();
  });

  it('lists the applied filters in the print summary', async () => {
    renderResponses();
    await screen.findByRole('cell', { name: 'Region 1' });

    await userEvent.selectOptions(screen.getByLabelText('Page'), 'qa-dashboard');

    const summary = screen.getByRole('region', {
      name: /applied filters for exported feedback survey report/i,
    });
    const pageRow = within(summary).getByRole('cell', { name: 'Page' }).closest('tr');
    expect(pageRow).toHaveTextContent('QA dashboard');
    const responseRow = within(summary).getByRole('cell', { name: 'Response' }).closest('tr');
    expect(responseRow).toHaveTextContent('All');
  });

  it('shows an empty state and hides charts when nothing matches', async () => {
    fetchMock.restore();
    fetchMock.get('/api/admin/feedback-survey-definitions', SURVEY_DEFINITIONS);
    fetchMock.get('begin:/api/admin/feedback-surveys/summary', EMPTY_SUMMARY);
    fetchMock.get('begin:/api/admin/feedback-surveys?', { rows: [], total: 0 });

    renderResponses();

    expect(
      await screen.findByText('No feedback survey responses matched your filters.')
    ).toBeVisible();
    expect(screen.queryByRole('heading', { name: /feedback trends/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Feedback survey responses' })).toBeNull();
  });

  it('shows an error alert when fetching responses fails', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    fetchMock.restore();
    fetchMock.get('/api/admin/feedback-survey-definitions', SURVEY_DEFINITIONS);
    fetchMock.get('begin:/api/admin/feedback-surveys/summary', EMPTY_SUMMARY);
    fetchMock.get('begin:/api/admin/feedback-surveys?', 500);

    renderResponses();

    expect(
      await screen.findByText('There was an error fetching feedback survey responses.')
    ).toBeVisible();
    // eslint-disable-next-line no-console
    console.error.mockRestore();
  });

  it.each([
    ['summary', 'begin:/api/admin/feedback-surveys/summary?regionId=4'],
    ['list', 'begin:/api/admin/feedback-surveys?regionId=4'],
  ])(
    'hides the previous results and disables printing when the %s request fails for new filters',
    async (_name, failingUrl) => {
      jest.spyOn(console, 'error').mockImplementation(() => {});
      // fetch-mock uses the first matching route, so the failing one goes ahead of the defaults
      fetchMock.restore();
      fetchMock.get(failingUrl, 500);
      fetchMock.get('/api/admin/feedback-survey-definitions', SURVEY_DEFINITIONS);
      fetchMock.get('begin:/api/admin/feedback-surveys/summary', SUMMARY);
      fetchMock.get('begin:/api/admin/feedback-surveys?', { rows: ROWS, total: 2 });

      renderResponses();
      expect(await screen.findByRole('cell', { name: 'Region 1' })).toBeVisible();
      expect(screen.getByRole('heading', { name: /feedback trends/i })).toBeVisible();
      expect(screen.getByRole('button', { name: 'Print to PDF' })).toBeEnabled();

      await userEvent.selectOptions(screen.getByLabelText('Region'), '4');

      expect(await screen.findByRole('alert')).toBeVisible();
      expect(screen.queryByRole('cell', { name: 'Region 1' })).not.toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: /feedback trends/i })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Print to PDF' })).toBeDisabled();
      // eslint-disable-next-line no-console
      console.error.mockRestore();
    }
  );
});
