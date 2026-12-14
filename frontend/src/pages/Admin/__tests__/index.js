import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fetchMock from 'fetch-mock';
import { createMemoryHistory } from 'history';
import React from 'react';
import { Router } from 'react-router';
import join from 'url-join';

import { isNonProductionEnvironment } from '../../../utils/environment';
import Admin from '../index';

jest.mock('../../../utils/environment', () => ({
  isNonProductionEnvironment: jest.fn(() => true),
}));

const recipientsUrl = join('/', 'api', 'admin', 'recipients');
const usersUrl = join('/', 'api', 'admin', 'users');
const featuresUrl = join('/api', 'admin', 'users', 'features');
const buildInfoUrl = '/api/admin/buildInfo';

describe('Admin landing page', () => {
  const history = createMemoryHistory();

  afterEach(() => {
    fetchMock.restore();
    isNonProductionEnvironment.mockReturnValue(true);
  });

  beforeEach(() => {
    fetchMock.get(recipientsUrl, []);
    fetchMock.get(usersUrl, []);
    fetchMock.get(featuresUrl, []);
    fetchMock.get(buildInfoUrl, {
      branch: 'main',
      commit: 'abcdef12345',
      buildNumber: '123',
      releaseTag: 'prod-abcdef1234',
      timestamp: '2024-11-13 12:34:56',
    });
  });

  it('displays grouped tools on the landing page', async () => {
    history.push('/admin');
    render(
      <Router history={history}>
        <Admin />
      </Router>
    );

    const nav = screen.getByRole('navigation', { name: 'Admin tools' });
    expect(nav).toBeVisible();
    ['People & access', 'Content', 'Communications', 'System'].forEach((heading) => {
      expect(screen.getAllByRole('heading', { name: heading })).toHaveLength(2);
    });
    expect(screen.getAllByRole('link', { name: 'Redis info' })).toHaveLength(2);
  });

  it('shows a back link on tool pages, even with the menu collapsed', async () => {
    fetchMock.get('/api/admin/ss', { data: [] });
    history.push('/admin/ss');
    render(
      <Router history={history}>
        <Admin />
      </Router>
    );

    expect(screen.getByRole('button', { name: 'Show menu' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to Admin Home' })).toHaveAttribute(
      'href',
      '/admin'
    );
  });

  it('does not show a back link on the admin home page', () => {
    history.push('/admin');
    render(
      <Router history={history}>
        <Admin />
      </Router>
    );

    expect(screen.queryByRole('link', { name: 'Back to Admin Home' })).not.toBeInTheDocument();
  });

  it('collapses a landing page section', async () => {
    history.push('/admin');
    render(
      <Router history={history}>
        <Admin />
      </Router>
    );

    const section = screen.getByText('System', { selector: 'summary h2' }).closest('details');
    expect(section).toHaveAttribute('open');
    await userEvent.click(screen.getByText('System', { selector: 'summary h2' }));
    expect(section).not.toHaveAttribute('open');
  });

  it('marks the current tool in the side nav', async () => {
    history.push('/admin/course/1');
    fetchMock.get('/api/courses/1', { id: 1, name: 'Course' });
    render(
      <Router history={history}>
        <Admin />
      </Router>
    );

    const nav = screen.getByRole('navigation', { name: 'Admin tools' });
    const courses = Array.from(nav.querySelectorAll('a')).find((a) => a.textContent === 'Courses');
    expect(courses).toHaveClass('usa-current');
  });

  it('collapses and expands the side nav on demand', async () => {
    history.push('/admin/flags');
    render(
      <Router history={history}>
        <Admin />
      </Router>
    );

    const layout = () =>
      screen.getByRole('navigation', { name: 'Admin tools' }).closest('.ttahub-admin-layout');
    const hide = screen.getByRole('button', { name: 'Hide menu' });
    expect(hide).toHaveAttribute('aria-expanded', 'true');
    expect(layout()).not.toHaveClass('ttahub-admin-layout--collapsed');

    await userEvent.click(hide);
    const show = screen.getByRole('button', { name: 'Show menu' });
    expect(show).toHaveAttribute('aria-expanded', 'false');
    expect(layout()).toHaveClass('ttahub-admin-layout--collapsed');

    await userEvent.click(show);
    expect(screen.getByRole('button', { name: 'Hide menu' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
    expect(layout()).not.toHaveClass('ttahub-admin-layout--collapsed');
  });

  it.each(['/admin/diag', '/admin/ss'])('collapses the side nav by default on %s', (path) => {
    fetchMock.get(
      '/api/admin/requestErrors?filter=%7B%7D&range=%5B0%2C9%5D&sort=%5B%22id%22%2C%22ASC%22%5D',
      []
    );
    fetchMock.get('/api/admin/ss', { data: [] });
    history.push(path);
    render(
      <Router history={history}>
        <Admin />
      </Router>
    );

    expect(screen.getByRole('button', { name: 'Show menu' })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
    expect(
      screen.getByRole('navigation', { name: 'Admin tools' }).closest('.ttahub-admin-layout')
    ).toHaveClass('ttahub-admin-layout--collapsed');
  });

  it('displays the user page', async () => {
    history.push('/admin/users');
    render(
      <Router history={history}>
        <Admin />
      </Router>
    );
    const grantView = await screen.findByText('Select a user...');
    expect(grantView).toBeVisible();
  });

  it('displays the flags page', async () => {
    history.push('/admin/flags');
    render(
      <Router history={history}>
        <Admin />
      </Router>
    );
    const flagsHeading = await screen.findByText('Active feature flags');
    expect(flagsHeading).toBeVisible();
  });

  it('displays the diag page', async () => {
    fetchMock.get(
      '/api/admin/requestErrors?filter=%7B%7D&range=%5B0%2C9%5D&sort=%5B%22id%22%2C%22ASC%22%5D',
      []
    );
    history.push('/admin/diag');
    render(
      <Router history={history}>
        <Admin />
      </Router>
    );

    const requestErrors = await screen.findByRole('heading', { name: /request errors/i });
    expect(requestErrors).toBeVisible();
  });

  it('displays the site alerts page', async () => {
    fetchMock.get('/api/admin/alerts', []);
    history.push('/admin/site-alerts');
    render(
      <Router history={history}>
        <Admin />
      </Router>
    );

    const heading = await screen.findByRole('heading', { name: /site alerts/i });
    expect(heading).toBeVisible();
  });

  it('displays the national centers page', async () => {
    fetchMock.get('/api/national-center', { centers: [], users: [] });
    history.push('/admin/national-centers');
    render(
      <Router history={history}>
        <Admin />
      </Router>
    );

    const heading = await screen.findByRole('heading', { name: /national centers/i });
    expect(heading).toBeVisible();
  });

  it('displays the feed preview page', async () => {
    history.push('/admin/feed-preview');
    render(
      <Router history={history}>
        <Admin />
      </Router>
    );

    const heading = await screen.findByRole('heading', { name: /Preview confluence RSS feed/i });
    expect(heading).toBeVisible();
  });

  it('displays the feedback surveys page on the manage surveys tab', async () => {
    fetchMock.get('/api/admin/feedback-survey-definitions', { active: [], closed: [], pages: {} });
    history.push('/admin/feedback-surveys');
    render(
      <Router history={history}>
        <Admin />
      </Router>,
    );

    const heading = await screen.findByRole('heading', { name: /manage surveys/i });
    expect(heading).toBeVisible();
    expect(history.location.pathname).toBe('/admin/feedback-surveys/manage');
  });

  it('shows email testing outside production', async () => {
    history.push('/admin/email-testing');
    render(
      <Router history={history}>
        <Admin />
      </Router>
    );

    expect(screen.getByRole('link', { name: 'Email testing' })).toBeVisible();
    expect(await screen.findByRole('heading', { name: 'Email testing' })).toBeVisible();
  });

  it('hides email testing in production', () => {
    isNonProductionEnvironment.mockReturnValue(false);
    history.push('/admin/email-testing');
    render(
      <Router history={history}>
        <Admin />
      </Router>
    );

    expect(screen.queryByRole('link', { name: 'Email testing' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Email testing' })).not.toBeInTheDocument();
  });
});
