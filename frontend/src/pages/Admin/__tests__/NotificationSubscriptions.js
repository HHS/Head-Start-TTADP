import '@testing-library/jest-dom';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EMAIL_NOTIFICATION_SETTING_KEYS, IN_APP_NOTIFICATION_SETTING_KEYS } from '@ttahub/common';
import fetchMock from 'fetch-mock';
import React from 'react';
import selectEvent from 'react-select-event';
import { blobToCsvDownload } from '../../../utils';
import NotificationSubscriptions, { NOTIFICATION_GROUPS } from '../NotificationSubscriptions';

jest.mock('../../../utils', () => ({
  ...jest.requireActual('../../../utils'),
  blobToCsvDownload: jest.fn(),
}));

const readBlob = (blob) =>
  new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsText(blob);
  });

const baseUrl = '/api/admin/notification-subscriptions';

const rolesUrl = '/api/admin/roles';

const ROLES = [
  { id: 3, name: 'ECS', fullName: 'Early Childhood Specialist', deletedAt: null },
  { id: 7, name: 'GS', fullName: 'Grantee Specialist', deletedAt: null },
  { id: 9, name: 'OLD', fullName: 'Retired Role', deletedAt: '2024-01-01T00:00:00.000Z' },
];

// requests for the table, leaving out the roles request
const subscriptionCalls = () => fetchMock.calls(`begin:${baseUrl}`);

const url = ({
  notification = 'WhenReportSubmittedForReview',
  regions = [],
  roles = [],
  emailFrequencies = [],
  inApp = '',
  name = '',
  changedOnly = true,
  offset = 0,
} = {}) => {
  const params = new URLSearchParams({ notification });
  regions.forEach((r) => {
    params.append('region.in', r);
  });
  roles.forEach((r) => {
    params.append('role.in', r);
  });
  emailFrequencies.forEach((e) => {
    params.append('email.in', e);
  });
  if (inApp) {
    params.set('inApp.in', inApp);
  }
  if (name) {
    params.set('name.ctn', name);
  }
  params.set('changedOnly.in', String(changedOnly));
  params.set('offset', String(offset));
  params.set('limit', '10');
  return `${baseUrl}?${params.toString()}`;
};

const ada = {
  id: 1,
  name: 'Ada Lovelace',
  email: 'ada@test.gov',
  hsesUsername: 'ada.l',
  homeRegionId: 1,
  roles: [],
  emailFrequency: 'never',
  emailIsDefault: true,
  inApp: true,
  inAppIsDefault: true,
};

const grace = {
  id: 2,
  name: 'Grace Hopper',
  email: 'grace@test.gov',
  hsesUsername: 'grace.h',
  homeRegionId: 2,
  roles: ['ECS', 'GS'],
  emailFrequency: 'this week',
  emailIsDefault: false,
  inApp: false,
  inAppIsDefault: false,
};

const respond = (users, extra = {}) => ({
  notification: 'WhenReportSubmittedForReview',
  hasEmail: true,
  hasInApp: true,
  count: users.length,
  users,
  ...extra,
});

const openFilters = () =>
  userEvent.click(screen.getByRole('button', { name: /open filters for this page/i }));

const applyFilters = () => userEvent.click(screen.getByRole('button', { name: /apply filters/i }));

describe('NotificationSubscriptions', () => {
  beforeEach(() => fetchMock.get(rolesUrl, ROLES));
  afterEach(() => fetchMock.restore());

  it('lists every notification setting from the shared constants', () => {
    const ids = NOTIFICATION_GROUPS.flatMap((g) => g.items.map((i) => i.id));
    const expected = new Set([
      ...EMAIL_NOTIFICATION_SETTING_KEYS.map((k) => k.replace(/^email/, '')),
      ...IN_APP_NOTIFICATION_SETTING_KEYS.map((k) => k.replace(/^inApp/, '')),
    ]);
    expect(new Set(ids)).toEqual(expected);
  });

  it('shows only changed settings by default, and every subscriber when unchecked', async () => {
    fetchMock.get(url(), respond([grace]));
    fetchMock.get(url({ changedOnly: false }), respond([ada, grace]));
    render(<NotificationSubscriptions />);

    expect(await screen.findByText('1 user')).toBeInTheDocument();
    const graceRow = screen.getByRole('row', { name: /Grace Hopper/ });
    expect(within(graceRow).getByText('Weekly digest')).toBeInTheDocument();
    expect(within(graceRow).queryByText('Default')).not.toBeInTheDocument();
    expect(screen.getByText('Changed from default')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /open filters for this page , 1 currently applied/i })
    ).toBeInTheDocument();

    await openFilters();
    const checkbox = screen.getByLabelText('Only show settings changed from the default');
    expect(checkbox).toBeChecked();
    await userEvent.click(checkbox);

    // the checkbox waits for apply too
    expect(subscriptionCalls()).toHaveLength(1);
    await applyFilters();

    expect(await screen.findByText('2 users')).toBeInTheDocument();
    const adaRow = screen.getByRole('row', { name: /Ada Lovelace/ });
    expect(within(adaRow).getByText('ada@test.gov')).toBeInTheDocument();
    expect(within(adaRow).getAllByText('Default')).toHaveLength(2);
    expect(within(adaRow).getByText('On')).toBeInTheDocument();
    expect(screen.queryByText('Changed from default')).not.toBeInTheDocument();
  });

  it('exports every filtered user, not just the current page', async () => {
    fetchMock.get(url(), respond([grace], { count: 2 }));
    fetchMock.get(`${url()}&all=true`, respond([ada, grace]));

    render(<NotificationSubscriptions />);
    await screen.findByText('2 users');

    await userEvent.click(screen.getByRole('button', { name: /open actions/i }));
    await userEvent.click(screen.getByRole('button', { name: 'Export table' }));

    await waitFor(() => expect(blobToCsvDownload).toHaveBeenCalled());
    const [blob, fileName] = blobToCsvDownload.mock.calls[0];
    expect(fileName).toBe('notification-subscriptions-WhenReportSubmittedForReview.csv');
    expect(await readBlob(blob)).toBe(
      [
        'Name,Email address,Home region,Roles,Email,In-app',
        'Ada Lovelace,ada@test.gov,1,,Off (default),On (default)',
        'Grace Hopper,grace@test.gov,2,"ECS, GS",Weekly digest,Off',
      ].join('\n')
    );
  });

  it('shows an error when the export fails', async () => {
    fetchMock.get(url(), respond([grace]));
    fetchMock.get(`${url()}&all=true`, 500);

    render(<NotificationSubscriptions />);
    await screen.findByText('1 user');

    await userEvent.click(screen.getByRole('button', { name: /open actions/i }));
    await userEvent.click(screen.getByRole('button', { name: 'Export table' }));

    expect(
      await screen.findByText('There was an error exporting notification subscriptions.')
    ).toBeInTheDocument();
  });

  it('filters by email frequency and in-app value', async () => {
    fetchMock.get(url(), respond([ada, grace]));
    fetchMock.get(
      url({ emailFrequencies: ['immediately', 'this week'], inApp: 'false' }),
      respond([grace])
    );

    render(<NotificationSubscriptions />);
    await screen.findByText('2 users');

    await openFilters();
    await selectEvent.select(screen.getByLabelText('Email'), ['Immediately', 'Weekly digest']);
    await userEvent.selectOptions(screen.getByLabelText('In-app'), 'false');
    await applyFilters();

    expect(await screen.findByText('1 user')).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: /removes the filter: Email is Immediately, Weekly digest/i,
      })
    ).toBeInTheDocument();
    const inAppPill = screen.getByRole('button', { name: /removes the filter: In-app is Off/i });

    // removing a pill clears just that filter
    fetchMock.get(url({ emailFrequencies: ['immediately', 'this week'] }), respond([grace]));
    await userEvent.click(inAppPill);
    expect(fetchMock.called(url({ emailFrequencies: ['immediately', 'this week'] }))).toBe(true);
  });

  it("filters by role and shows each user's roles", async () => {
    fetchMock.get(url(), respond([ada, grace]));
    fetchMock.get(url({ roles: ['3', '7'] }), respond([grace]));

    render(<NotificationSubscriptions />);
    await screen.findByText('2 users');
    const graceRow = screen.getByRole('row', { name: /Grace Hopper/ });
    expect(within(graceRow).getByText('ECS, GS')).toBeInTheDocument();

    await openFilters();
    // deleted roles aren't offered
    selectEvent.openMenu(screen.getByLabelText('Role'));
    expect(screen.queryByText('Retired Role')).not.toBeInTheDocument();
    await selectEvent.select(screen.getByLabelText('Role'), [
      'Early Childhood Specialist',
      'Grantee Specialist',
    ]);
    await applyFilters();

    expect(await screen.findByText('1 user')).toBeInTheDocument();
    const rolePill = screen.getByRole('button', {
      name: /removes the filter: Role is Early Childhood Specialist, Grantee Specialist/i,
    });

    await userEvent.click(rolePill);
    expect(await screen.findByText('2 users')).toBeInTheDocument();
  });

  it('filters by Central Office', async () => {
    fetchMock.get(url(), respond([grace]));
    fetchMock.get(url({ regions: ['14'] }), respond([{ ...grace, homeRegionId: 14 }]));

    render(<NotificationSubscriptions />);
    await screen.findByText('1 user');

    await openFilters();
    await selectEvent.select(screen.getByLabelText('Home region'), ['Central Office']);
    await applyFilters();

    expect(
      await screen.findByRole('button', {
        name: /removes the filter: Home region is Central Office/i,
      })
    ).toBeInTheDocument();
    expect(fetchMock.called(url({ regions: ['14'] }))).toBe(true);
  });

  it('applies the notification, region and name filters from the filter menu', async () => {
    fetchMock.get(url(), respond([grace]));
    fetchMock.get(
      url({ notification: 'WhenUnplannedOutage', regions: ['2'], name: 'grace' }),
      respond([{ ...grace, inApp: null, inAppIsDefault: true }], { hasInApp: false })
    );

    render(<NotificationSubscriptions />);
    await screen.findByText('1 user');
    expect(
      screen.getByRole('heading', { name: 'Someone submits an Activity Report for my approval.' })
    ).toBeInTheDocument();

    await openFilters();
    await userEvent.selectOptions(screen.getByLabelText('Notification'), 'WhenUnplannedOutage');
    await selectEvent.select(screen.getByLabelText('Home region'), ['Region 2']);
    await userEvent.type(screen.getByLabelText('User name, email or HSES username'), ' grace ');

    // nothing is requested until the filters are applied
    expect(subscriptionCalls()).toHaveLength(1);
    await applyFilters();

    expect(
      await screen.findByRole('heading', { name: 'Unplanned system outage alerts.' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /open filters for this page , 3 currently applied/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /removes the filter: Home region is Region 2/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /removes the filter: User contains grace/i })
    ).toBeInTheDocument();

    // no in-app channel, so the cell shows a dash and no "Default" tag
    const graceRow = screen.getByRole('row', { name: /Grace Hopper/ });
    expect(within(graceRow).getByText('-')).toBeInTheDocument();
    expect(within(graceRow).queryByText('Default')).not.toBeInTheDocument();
  });

  it('removes a filter from its pill', async () => {
    fetchMock.get(url(), respond([grace]));
    fetchMock.get(url({ changedOnly: false }), respond([ada, grace]));
    render(<NotificationSubscriptions />);
    await screen.findByText('1 user');

    await userEvent.click(
      screen.getByRole('button', { name: /removes the filter: Settings are Changed from default/i })
    );

    expect(await screen.findByText('2 users')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'open filters for this page' })).toBeInTheDocument();
  });

  it('discards filter changes on cancel', async () => {
    fetchMock.get(url(), respond([grace]));
    render(<NotificationSubscriptions />);
    await screen.findByText('1 user');

    await openFilters();
    await userEvent.selectOptions(screen.getByLabelText('Notification'), 'WhenUnplannedOutage');
    await userEvent.click(screen.getByRole('button', { name: /discard changes/i }));

    await openFilters();
    expect(screen.getByLabelText('Notification')).toHaveValue('WhenReportSubmittedForReview');
    expect(subscriptionCalls()).toHaveLength(1);
  });

  it('requests each page from the server and only pages below the table', async () => {
    const page = (start, length) =>
      Array.from({ length }, (_, i) => ({
        ...grace,
        id: start + i,
        name: `User ${String(start + i).padStart(2, '0')}`,
      }));
    fetchMock.get(url(), { ...respond(page(1, 10)), count: 25 });
    fetchMock.get(url({ offset: 20 }), { ...respond(page(21, 5)), count: 25 });
    render(<NotificationSubscriptions />);

    expect(await screen.findByText('25 users')).toBeInTheDocument();
    // header row plus 10 users
    expect(screen.getAllByRole('row')).toHaveLength(11);

    const pageThree = screen.getAllByRole('button', { name: 'Page 3' });
    expect(pageThree).toHaveLength(1);
    await userEvent.click(pageThree[0]);

    expect(await screen.findByRole('row', { name: /User 25/ })).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(6);
    expect(fetchMock.called(url({ offset: 20 }))).toBe(true);
  });

  it('shows an error when the request fails', async () => {
    fetchMock.get(url(), 500);
    render(<NotificationSubscriptions />);
    expect(
      await screen.findByText('There was an error loading notification subscriptions.')
    ).toBeInTheDocument();
  });
});
