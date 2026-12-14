import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fetchMock from 'jest-fetch-mock';
import React from 'react';
import HeatmapDemo from './HeatmapDemo';

beforeEach(() => {
  fetchMock.enableMocks();
  fetchMock.resetMocks();
});
afterEach(() => fetchMock.disableMocks());

it('sends only one bounded summary, retaining peak scroll after backtracking', async () => {
  fetchMock.mockResponseOnce('', { status: 204 });
  render(<HeatmapDemo admin={false} />);
  expect(screen.queryByText('Refresh totals')).not.toBeInTheDocument();
  const panel = screen.getByRole('region', { name: 'Sample dashboard' });
  Object.defineProperties(panel, { scrollHeight: { value: 500 }, clientHeight: { value: 100 } });
  for (const scrollTop of [100, 310, 200, 310]) fireEvent.scroll(panel, { target: { scrollTop } });
  userEvent.click(screen.getByText('Sample trends'));
  userEvent.click(screen.getByText('Sample trends'));
  expect(fetchMock).not.toHaveBeenCalled();
  userEvent.click(screen.getByText('Submit view'));
  await screen.findByRole('status');
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock).toHaveBeenCalledWith(
    '/api/heatmap-demo',
    expect.objectContaining({
      method: 'POST',
      mode: 'same-origin',
      referrerPolicy: 'no-referrer',
      body: JSON.stringify({ overview: 0, trends: 2, resources: 0, depth: 75 }),
    })
  );
  expect(screen.getByText('Submit view')).toBeDisabled();
});

it('shows admin reach using submitted views as the denominator', async () => {
  fetchMock.mockResponseOnce(
    JSON.stringify({
      views: 4,
      overview: 3,
      trends: 1,
      resources: 0,
      reach25: 4,
      reach50: 3,
      reach75: 2,
      reach100: 0,
    })
  );
  render(<HeatmapDemo admin />);
  userEvent.click(screen.getByText('Refresh totals'));
  const table = await screen.findByRole('table', { name: 'Aggregate dashboard activity' });
  expect(within(table).getByRole('row', { name: 'Scrolled 75% 2 50%' })).toBeInTheDocument();
});

it('discards unsent clicks and aborts outstanding requests on navigation', () => {
  fetchMock.mockReturnValueOnce(new Promise(() => {}));
  const { unmount } = render(<HeatmapDemo admin />);
  userEvent.click(screen.getByText('Sample overview'));
  userEvent.click(screen.getByText('Refresh totals'));
  unmount();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true);
});
