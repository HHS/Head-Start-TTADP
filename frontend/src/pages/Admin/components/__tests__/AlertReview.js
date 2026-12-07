import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fetchMock from 'fetch-mock';
import React from 'react';
import { DEFAULT_ALERT } from '../../SiteAlerts';
import AlertReview from '../AlertReview';

describe('AlertReview', () => {
  afterEach(() => fetchMock.restore());
  const renderAlertReview = (alert, onDelete = jest.fn()) => {
    render(
      <div className="smart-hub-header has-alerts">
        <AlertReview alert={alert} onDelete={onDelete} />
      </div>
    );
  };

  it('renders a new alert', () => {
    renderAlertReview(DEFAULT_ALERT);
    expect(screen.getByRole('checkbox', { name: 'Edit?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
  });

  it('renders an existing alert', () => {
    renderAlertReview({ ...DEFAULT_ALERT, id: 1 });
    expect(screen.getByRole('checkbox', { name: 'Edit?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
  });

  it('calls the create endpoint', async () => {
    const newAlert = {
      title: 'Test Alert',
      message: 'This is a test alert',
      startDate: '01/01/2020',
      endDate: '01/01/2050',
      status: 'Published',
    };

    fetchMock.post('/api/admin/alerts', { ...newAlert, id: 1 });

    renderAlertReview({ ...DEFAULT_ALERT, message: newAlert.message });

    const titleInput = screen.getByLabelText(/Title/i);
    userEvent.type(titleInput, newAlert.title);

    const startDateInput = screen.getByLabelText(/Start date/i);
    userEvent.type(startDateInput, newAlert.startDate);

    const endDateInput = screen.getByLabelText(/End date/i);
    userEvent.type(endDateInput, newAlert.endDate);

    const statusInput = screen.getByRole('combobox', { name: /Status/i });
    userEvent.selectOptions(statusInput, newAlert.status);

    expect(fetchMock.called()).toBe(false);
    const saveButton = screen.getByRole('button', { name: 'Save changes' });
    userEvent.click(saveButton);
    await waitFor(() => expect(fetchMock.called()).toBe(true));
    expect(await screen.findByText('Your alert was created successfully')).toBeVisible();
  });

  it('shows an error when creating fails', async () => {
    fetchMock.post('/api/admin/alerts', 500);

    renderAlertReview({ ...DEFAULT_ALERT, message: 'This is a test alert' });

    userEvent.type(screen.getByLabelText(/Start date/i), '01/01/2020');
    userEvent.type(screen.getByLabelText(/End date/i), '01/01/2050');
    userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(fetchMock.called()).toBe(true));
    expect(await screen.findByText('There was an error creating this alert.')).toBeVisible();
  });

  it('calls the update endpoint', async () => {
    const newAlert = {
      title: 'Test Alert',
      message: 'This is a test alert',
      startDate: '01/01/2020',
      endDate: '01/01/2050',
      status: 'Published',
      id: 1,
    };

    fetchMock.put('/api/admin/alerts/1', { ...newAlert, status: 'Unpublished' });

    renderAlertReview(newAlert);

    const edit = screen.getByRole('checkbox', { name: 'Edit?' });
    userEvent.click(edit);

    const statusInput = screen.getByRole('combobox', { name: /Status/i });
    userEvent.selectOptions(statusInput, 'Unpublished');

    expect(fetchMock.called()).toBe(false);
    const saveButton = screen.getByRole('button', { name: 'Save changes' });
    userEvent.click(saveButton);
    await waitFor(() => expect(fetchMock.called()).toBe(true));
    expect(await screen.findByText('Your alert was saved successfully')).toBeVisible();
  });

  it('shows an error when updating fails', async () => {
    fetchMock.put('/api/admin/alerts/1', 500);

    renderAlertReview({
      title: 'Test Alert',
      message: 'This is a test alert',
      startDate: '01/01/2020',
      endDate: '01/01/2050',
      status: 'Published',
      id: 1,
    });

    userEvent.click(screen.getByRole('checkbox', { name: 'Edit?' }));
    userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('There was an error updating this alert.')).toBeVisible();
  });

  it('calls the delete function', async () => {
    const newAlert = {
      title: 'Test Alert',
      message: 'This is a test alert',
      startDate: '01/01/2020',
      endDate: '01/01/2050',
      status: 'Published',
      id: 1,
    };

    const onDelete = jest.fn();
    renderAlertReview(newAlert, onDelete);

    const edit = screen.getByRole('checkbox', { name: 'Edit?' });
    userEvent.click(edit);

    const deleteButton = screen.getByRole('button', { name: 'Delete' });
    userEvent.click(deleteButton);

    expect(onDelete).toHaveBeenCalledWith(newAlert);
  });
});
