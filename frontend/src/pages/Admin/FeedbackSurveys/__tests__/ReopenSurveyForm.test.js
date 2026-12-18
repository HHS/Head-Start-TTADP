import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fetchMock from 'fetch-mock';
import moment from 'moment';
import React from 'react';
import ReopenSurveyForm from '../components/ReopenSurveyForm';

const day = (offset) => moment().add(offset, 'days');

const closedSurvey = (overrides = {}) => ({
  id: 4,
  pageId: 'qa-dashboard',
  startDate: day(-30).format('YYYY-MM-DD'),
  endDate: day(-10).format('YYYY-MM-DD'),
  status: 'closed',
  closedAt: day(-10).toISOString(),
  createdAt: day(-31).toISOString(),
  responseCount: 0,
  questions: [{ id: 1, questionText: 'Helpful?', order: 1 }],
  ...overrides,
});

const renderForm = (survey, onReopened = jest.fn()) => {
  const modalRef = { current: { toggleModal: jest.fn() } };
  render(<ReopenSurveyForm survey={survey} modalRef={modalRef} onReopened={onReopened} />);
  return { modalRef, onReopened };
};

describe('ReopenSurveyForm', () => {
  afterEach(() => fetchMock.restore());

  it('defaults a past window to start today', () => {
    renderForm(closedSurvey());

    expect(screen.getByRole('textbox', { name: /start date/i })).toHaveValue(
      day(0).format('MM/DD/YYYY')
    );
    expect(screen.getByRole('textbox', { name: /end date/i })).toHaveValue('');
    expect(screen.getByRole('checkbox', { name: /manually close survey/i })).not.toBeChecked();
  });

  it('starts today but keeps the end date when the survey was closed mid-window', () => {
    renderForm(
      closedSurvey({
        startDate: day(-5).format('YYYY-MM-DD'),
        endDate: day(9).format('YYYY-MM-DD'),
      })
    );

    expect(screen.getByRole('textbox', { name: /start date/i })).toHaveValue(
      day(0).format('MM/DD/YYYY')
    );
    expect(screen.getByRole('textbox', { name: /end date/i })).toHaveValue(
      day(9).format('MM/DD/YYYY')
    );
  });

  it('keeps a future window', () => {
    renderForm(
      closedSurvey({
        startDate: day(2).format('YYYY-MM-DD'),
        endDate: day(9).format('YYYY-MM-DD'),
      })
    );

    expect(screen.getByRole('textbox', { name: /start date/i })).toHaveValue(
      day(2).format('MM/DD/YYYY')
    );
    expect(screen.getByRole('textbox', { name: /end date/i })).toHaveValue(
      day(9).format('MM/DD/YYYY')
    );
  });

  it('disables the date pickers and explains manual close when it is checked', async () => {
    renderForm(closedSurvey());

    await userEvent.click(screen.getByRole('checkbox', { name: /manually close survey/i }));

    expect(screen.getByRole('textbox', { name: /start date/i })).toBeDisabled();
    expect(screen.getByRole('textbox', { name: /end date/i })).toBeDisabled();
    expect(screen.getByText(/stay open until you close it/i)).toBeVisible();
  });

  it('reopens a manually closed survey as manual close', async () => {
    const reopened = closedSurvey({ status: 'active', endDate: null });
    fetchMock.put('/api/admin/feedback-survey-definitions/4/reopen', reopened);
    const { modalRef, onReopened } = renderForm(closedSurvey({ endDate: null }));

    expect(screen.getByRole('checkbox', { name: /manually close survey/i })).toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: /reopen survey/i }));

    await waitFor(() => expect(onReopened).toHaveBeenCalledWith(reopened));
    expect(JSON.parse(fetchMock.lastOptions().body)).toEqual({ manualClose: true });
    expect(modalRef.current.toggleModal).toHaveBeenCalledWith(undefined, false);
  });

  it('shows the API error when reopening fails', async () => {
    fetchMock.put('/api/admin/feedback-survey-definitions/4/reopen', {
      status: 400,
      body: { error: 'Another survey is scheduled for this page during those dates' },
    });
    const { onReopened } = renderForm(closedSurvey({ endDate: null }));

    await userEvent.click(screen.getByRole('button', { name: /reopen survey/i }));

    expect(
      await screen.findByText('Another survey is scheduled for this page during those dates')
    ).toBeVisible();
    expect(onReopened).not.toHaveBeenCalled();
  });
});
