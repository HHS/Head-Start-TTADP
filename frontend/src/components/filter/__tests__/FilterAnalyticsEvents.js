import '@testing-library/jest-dom';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SCOPE_IDS } from '@ttahub/common';
import React from 'react';
import { LANDING_FILTER_CONFIG } from '../../../pages/Landing/constants';
import UserContext from '../../../UserContext';
import FilterPanel from '../FilterPanel';

const { READ_ACTIVITY_REPORTS } = SCOPE_IDS;

const START_DATE_QUERY = '2021/01/01-2021/11/05';

const FILTERS = [
  { id: 'filter-1', topic: 'region', condition: 'is', query: 1 },
  { id: 'filter-2', topic: 'startDate', condition: 'is within', query: START_DATE_QUERY },
];

const events = () => window.dataLayer.map((e) => e.event);
const lastEvent = () => window.dataLayer[window.dataLayer.length - 1];

describe('Filter analytics events', () => {
  beforeEach(() => {
    window.dataLayer = [];
  });

  afterEach(() => {
    delete window.dataLayer;
  });

  const renderFilterPanel = (filters = FILTERS) => {
    const user = { permissions: [{ regionId: 1, scopeId: READ_ACTIVITY_REPORTS }] };

    render(
      <UserContext.Provider value={{ user }}>
        <FilterPanel
          applyButtonAria="apply test filters"
          filters={filters}
          onApplyFilters={jest.fn()}
          onRemoveFilter={jest.fn()}
          filterConfig={LANDING_FILTER_CONFIG(true)}
          allUserRegions={[1, 2]}
        />
      </UserContext.Provider>
    );
  };

  const openMenu = () => userEvent.click(screen.getByRole('button', { name: /open filters/i }));

  it('tracks opening the menu with the number of active filters', () => {
    renderFilterPanel();
    openMenu();

    expect(lastEvent()).toMatchObject({ event: 'filter_menu_open', active_filter_count: 2 });
  });

  it('tracks cancel', async () => {
    renderFilterPanel();
    openMenu();

    userEvent.click(
      await screen.findByRole('button', { name: /discard changes and close filter menu/i })
    );

    expect(lastEvent().event).toBe('filter_cancel');
  });

  it('tracks clear all', async () => {
    renderFilterPanel();
    openMenu();

    act(() => userEvent.click(screen.getByRole('button', { name: /clear all filters/i })));

    expect(lastEvent().event).toBe('filter_clear_all');
  });

  it('tracks apply and the changed filter without sending its value', async () => {
    renderFilterPanel();
    openMenu();

    const [condition] = screen.getAllByRole('combobox', { name: 'condition' }).slice(-1);
    userEvent.selectOptions(condition, 'is on or after');
    userEvent.click(screen.getByRole('button', { name: /apply test filters/i }));

    expect(events()).toEqual(['filter_menu_open', 'filter_apply', 'filter_topic_used']);
    expect(lastEvent()).toMatchObject({ topic: 'startDate', condition: 'is on or after' });
    expect(JSON.stringify(window.dataLayer)).not.toContain('2021/01/01');
  });

  it('tracks removing a single filter pill', async () => {
    renderFilterPanel();

    userEvent.click(
      await screen.findByRole('button', { name: /this button removes the filter: region is 1/i })
    );

    expect(lastEvent()).toMatchObject({ event: 'filter_pill_remove', topic: 'region' });
  });

  it('does not send a pill topic that is not a configured filter', async () => {
    renderFilterPanel([
      ...FILTERS,
      { id: 'filter-3', topic: 'Secret Recipient Name', condition: 'is', query: 'x' },
    ]);

    userEvent.click(
      await screen.findByRole('button', { name: /this button removes the filter: .* is x/i })
    );

    expect(lastEvent()).toMatchObject({ event: 'filter_pill_remove', topic: undefined });
    expect(JSON.stringify(window.dataLayer)).not.toContain('Secret Recipient Name');
  });

  it('does not break filters when GTM is not loaded', async () => {
    delete window.dataLayer;
    renderFilterPanel();
    openMenu();

    expect(await screen.findByText('Show results for the following filters.')).toBeVisible();
  });
});
