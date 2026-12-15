/* eslint-disable react/prop-types */
import '@testing-library/jest-dom';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryHistory } from 'history';
import React from 'react';
import { Router } from 'react-router';
import useSanitizedFilters from '../useSanitizedFilters';

const VALID_TOPICS = new Set(['startDate', 'endDate']);

const defaultFilters = [
  {
    id: 'default-1',
    topic: 'startDate',
    condition: 'is within',
    query: '2026/01/01-2026/07/01',
  },
];

const SanitizedFilters = ({ topics = VALID_TOPICS }) => {
  const [filters, setFilters] = useSanitizedFilters('test-key', defaultFilters, topics);
  return (
    <>
      <pre id="filters">{JSON.stringify(filters)}</pre>
      <button type="button" onClick={() => setFilters(defaultFilters)}>
        Change filters
      </button>
    </>
  );
};

const renderWithHistory = (history) =>
  render(
    <Router history={history}>
      <SanitizedFilters />
    </Router>
  );

const readFilters = () => JSON.parse(document.querySelector('#filters').textContent);

describe('useSanitizedFilters', () => {
  afterEach(() => {
    window.sessionStorage.clear();
  });

  it('returns the default filters when the URL has none', () => {
    const history = createMemoryHistory({ initialEntries: ['/history'] });
    act(() => {
      renderWithHistory(history);
    });

    expect(readFilters()).toEqual(defaultFilters);
  });

  it('strips filters whose topic is not allowed', () => {
    const history = createMemoryHistory({
      initialEntries: ['/history?endDate.aft=2026%2F07%2F02&role.nin[]=Specialist'],
    });

    act(() => {
      renderWithHistory(history);
    });

    const filters = readFilters();
    expect(filters).toHaveLength(1);
    expect(filters[0].topic).toBe('endDate');
    expect(filters.some((f) => f.topic === 'role')).toBe(false);
  });

  it('cleans invalid filters out of the URL', async () => {
    const history = createMemoryHistory({
      initialEntries: ['/history?endDate.aft=2026%2F07%2F02&role.nin[]=Specialist'],
    });

    act(() => {
      renderWithHistory(history);
    });

    expect(history.location.search).not.toContain('role.nin');
    expect(history.location.search).toContain('endDate.aft');
  });

  it('does not rewrite the URL when all filters are valid', () => {
    const history = createMemoryHistory({
      initialEntries: ['/history?endDate.aft=2026%2F07%2F02'],
    });

    act(() => {
      renderWithHistory(history);
    });

    // The URL is untouched and no new history entry is pushed when the filters
    // are already valid.
    expect(history.location.search).toBe('?endDate.aft=2026%2F07%2F02');
    expect(history.length).toBe(1);
  });

  it('strips invalid filters restored from session storage', () => {
    const history = createMemoryHistory({ initialEntries: ['/history'] });
    const validFilter = {
      id: '1',
      topic: 'endDate',
      condition: 'is on or after',
      query: '2026/07/02',
    };
    window.sessionStorage.setItem(
      'test-key',
      JSON.stringify([validFilter, { id: '2', topic: 'role', condition: 'is', query: ['Other'] }])
    );

    renderWithHistory(history);

    expect(readFilters()).toEqual([validFilter]);
    expect(JSON.parse(window.sessionStorage.getItem('test-key'))).toEqual([validFilter]);
    expect(history.location.search).toBe('?endDate.aft=2026%2F07%2F02');
  });

  it('leaves the filters empty when every saved filter is invalid', () => {
    const history = createMemoryHistory({ initialEntries: ['/history?role.in[]=Other'] });

    renderWithHistory(history);

    expect(readFilters()).toEqual([]);
    expect(JSON.parse(window.sessionStorage.getItem('test-key'))).toEqual([]);
    expect(history.location.search).toBe('');
  });

  it('does not sanitize when no valid topics are provided', () => {
    const history = createMemoryHistory({ initialEntries: ['/history?role.in[]=Other'] });

    render(
      <Router history={history}>
        <SanitizedFilters topics={null} />
      </Router>
    );

    expect(readFilters()).toEqual([expect.objectContaining({ topic: 'role' })]);
    expect(history.location.search).toBe('?role.in[]=Other');
  });

  it.each([
    ['some filters are kept', '?endDate.aft=2026%2F07%2F02&role.in[]=Other'],
    ['every filter is removed', '?role.in[]=Other'],
    ['the link has encoded brackets', '?endDate.aft=2026%2F07%2F02&role.in%5B%5D=Other'],
    ['every filter is removed from an encoded link', '?role.in%5B%5D=Other'],
  ])('replaces the history entry so Back leaves the page when %s', (_, search) => {
    const history = createMemoryHistory({
      initialEntries: ['/previous', `/history${search}`],
      initialIndex: 1,
    });

    renderWithHistory(history);

    expect(history.location.search).not.toContain('role');
    expect(history.length).toBe(2);

    act(() => {
      history.goBack();
    });

    expect(history.location.pathname).toBe('/previous');
  });

  it('still pushes a history entry when the user changes filters after a cleanup', () => {
    const history = createMemoryHistory({
      initialEntries: ['/history?endDate.aft=2026%2F07%2F02&role.in[]=Other'],
    });

    renderWithHistory(history);
    userEvent.click(screen.getByRole('button', { name: 'Change filters' }));

    expect(history.location.search).toContain('startDate.win');
    expect(history.length).toBe(2);
    expect(history.entries[0].search).toBe('?endDate.aft=2026%2F07%2F02');
  });
});
