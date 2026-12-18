import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import moment from 'moment';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import SurveyTable from '../components/SurveyTable';

const PAGES = { 'qa-dashboard': 'QA dashboard' };
const day = (offset) => moment().add(offset, 'days').format('YYYY-MM-DD');

const survey = (overrides = {}) => ({
  id: 1,
  pageId: 'qa-dashboard',
  startDate: day(-1),
  endDate: day(5),
  status: 'active',
  closedAt: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  responseCount: 4,
  questions: [{ id: 1, questionText: 'Helpful?', order: 1 }],
  ...overrides,
});

const renderTable = (props) =>
  render(
    <MemoryRouter>
      <SurveyTable
        caption="Surveys"
        pages={PAGES}
        emptyMessage="No surveys"
        actionLabel="Close"
        onAction={jest.fn()}
        surveys={[]}
        {...props}
      />
    </MemoryRouter>
  );

describe('SurveyTable', () => {
  it('shows the empty message when there are no surveys', () => {
    renderTable();
    expect(screen.getByText('No surveys')).toBeVisible();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('renders active, scheduled, and closed statuses', () => {
    renderTable({
      showClosedOn: true,
      surveys: [
        survey({ id: 1 }),
        survey({ id: 2, startDate: day(3), endDate: null }),
        survey({ id: 3, status: 'closed', closedAt: '2026-11-20T15:00:00.000Z' }),
      ],
    });

    expect(screen.getByText('Active')).toBeVisible();
    expect(screen.getByText('Scheduled')).toBeVisible();
    expect(screen.getByText('Closed')).toBeVisible();
    expect(screen.getByText('Until closed')).toBeVisible();
    expect(screen.getByText('11/20/2026')).toBeVisible();
    expect(screen.getByRole('columnheader', { name: 'Closed on' })).toBeVisible();
  });

  it('links the response count to the filtered responses tab', () => {
    renderTable({ surveys: [survey({ id: 7, responseCount: 12 })] });

    expect(screen.getByRole('link', { name: '12' })).toHaveAttribute(
      'href',
      '/admin/feedback-surveys/responses?surveyId=7'
    );
  });

  it('calls onAction with the survey', async () => {
    const onAction = jest.fn();
    const row = survey();
    renderTable({ surveys: [row], onAction });

    await userEvent.click(screen.getByRole('button', { name: /close survey for qa dashboard/i }));

    expect(onAction).toHaveBeenCalledWith(row);
  });
});
