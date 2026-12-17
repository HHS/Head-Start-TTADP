import { act, render, screen, waitFor } from '@testing-library/react';
import fetchMock from 'fetch-mock';
import { createMemoryHistory } from 'history';
import React from 'react';
import { Router } from 'react-router';
import join from 'url-join';
import AppLoadingContext from '../../../../../AppLoadingContext';
import { COMPLETE, NOT_STARTED } from '../../../../../components/Navigator/constants';
import UserContext from '../../../../../UserContext';
import ViewCommunicationForm from '../index';

const RECIPIENT_ID = 1;
const REGION_ID = 1;
const RECIPIENT_NAME = 'Little Lord Wigglytoes';

const communicationLogUrl = join('/', 'api', 'communication-logs');

describe('ViewCommunicationForm', () => {
  const history = createMemoryHistory();

  const renderTest = (communicationLogId = '1') =>
    render(
      <Router history={history}>
        <AppLoadingContext.Provider value={{ isAppLoading: false, setIsAppLoading: jest.fn() }}>
          <UserContext.Provider value={{ user: { id: 1, permissions: [], name: 'Ted User' } }}>
            <ViewCommunicationForm
              recipientName={RECIPIENT_NAME}
              match={{
                params: {
                  communicationLogId,
                  recipientId: RECIPIENT_ID,
                  regionId: REGION_ID,
                },
                path: '',
                url: '',
              }}
            />
          </UserContext.Provider>
        </AppLoadingContext.Provider>
      </Router>
    );

  beforeEach(() => {
    jest.clearAllMocks();
    fetchMock.reset();
  });

  it('should render the view', async () => {
    const formData = {
      id: 1,
      recipients: [
        {
          id: 1,
          name: 'Little Lord Wigglytoes',
        },
      ],
      userId: '1',
      updatedAt: new Date(),
      author: {
        id: 1,
        name: 'Ted User',
      },
      data: {
        communicationDate: '11/01/2023',
        result: 'Next Steps identified',
        method: 'Phone',
        purpose: 'Monitoring',
        duration: '1',
        notes: '<p>This is a note</p>',
        specialistNextSteps: [
          {
            note: 'next step 1',
            completeDate: '11/23/2023',
          },
        ],
        recipientNextSteps: [
          {
            note: 'next step 2',
            completeDate: '11/16/2023',
          },
        ],
        pageState: {
          1: COMPLETE,
          2: NOT_STARTED,
          3: NOT_STARTED,
        },
        otherStaff: [{ label: 'Me', value: 1 }],
        goals: [{ label: 'Goal', value: 1 }],
      },
      files: [
        {
          id: 1,
          originalFileName: 'cat.png',
          url: {
            url: 'https://wikipedia.com/cats',
            error: null,
          },
        },
      ],
    };

    const url = `${communicationLogUrl}/region/${REGION_ID}/log/1`;
    fetchMock.get(url, formData);

    await act(() =>
      waitFor(() => {
        renderTest();
      })
    );

    expect(await screen.findByText('Little Lord Wigglytoes')).toBeInTheDocument();
    const edit = await screen.findByRole('link', { name: 'Edit' });
    expect(edit).toBeInTheDocument();
    expect(edit).toHaveAttribute(
      'href',
      `/recipient-tta-records/${RECIPIENT_ID}/region/${REGION_ID}/communication/1/log`
    );
    expect(screen.getByText('Supporting goals')).toBeInTheDocument();
    expect(screen.getByText('Goal')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Little Lord Wigglytoes' })
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/You are viewing a Communication log for multiple recipients/i)
    ).toBeNull();
    expect(screen.queryByText('Recipients')).toBeNull();
  });

  it('should render the view & edit button for regional logs', async () => {
    const formData = {
      id: 1,
      displayId: 'R01-CL-00001',
      recipients: [
        {
          id: 1,
          name: 'Little Lord Wigglytoes',
        },
        {
          id: 2,
          name: 'Recipient Two',
        },
      ],
      userId: '1',
      updatedAt: new Date(),
      author: {
        id: 1,
        name: 'Ted User',
      },
      data: {
        communicationDate: '11/01/2023',
        result: 'Next Steps identified',
        method: 'Phone',
        purpose: 'Monitoring',
        duration: '1',
        notes: '<p>This is a note</p>',
        specialistNextSteps: [
          {
            note: 'next step 1',
            completeDate: '11/23/2023',
          },
        ],
        recipientNextSteps: [
          {
            note: 'next step 2',
            completeDate: '11/16/2023',
          },
        ],
        pageState: {
          1: COMPLETE,
          2: NOT_STARTED,
          3: NOT_STARTED,
        },
        otherStaff: [{ label: 'Me', value: 1 }],
        goals: [{ label: 'Goal', value: 1 }],
      },
      files: [
        {
          id: 1,
          originalFileName: 'cat.png',
          url: {
            url: 'https://wikipedia.com/cats',
            error: null,
          },
        },
      ],
    };

    const url = `${communicationLogUrl}/region/${REGION_ID}/log/1`;
    fetchMock.get(url, formData);

    await act(() =>
      waitFor(() => {
        renderTest();
      })
    );

    expect(await screen.findByText('Little Lord Wigglytoes')).toBeInTheDocument();
    const edit = await screen.findByRole('link', { name: 'Edit' });
    expect(edit).toBeInTheDocument();
    expect(edit).toHaveAttribute('href', '/communication-log/region/1/log/1/log');
  });

  it('shows the multi-recipient banner, heading, and recipients to the author', async () => {
    const formData = {
      id: 1,
      displayId: 'R01-CL-00001',
      recipients: [
        { id: 1, name: 'Little Lord Wigglytoes' },
        { id: 2, name: 'Recipient Two' },
      ],
      userId: '1',
      updatedAt: new Date(),
      author: { id: 1, name: 'Ted User' },
      data: {
        communicationDate: '11/01/2023',
        method: 'Phone',
        purpose: 'Monitoring',
        duration: '1',
        notes: '',
        specialistNextSteps: [],
        recipientNextSteps: [],
        goals: [],
      },
      otherStaff: [],
      files: [],
    };

    const url = `${communicationLogUrl}/region/${REGION_ID}/log/1`;
    fetchMock.get(url, formData);

    await act(() =>
      waitFor(() => {
        renderTest();
      })
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Communication log R01-CL-00001' })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/You are viewing a Communication log for multiple recipients/i)
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Regional communication log' })).toHaveAttribute(
      'href',
      '/communication-log'
    );
    expect(screen.getByText('Recipients')).toBeInTheDocument();
    expect(screen.getByText('Little Lord Wigglytoes')).toBeInTheDocument();
    expect(screen.getByText('Recipient Two')).toBeInTheDocument();
  });

  it('shows the heading and recipients but no banner to non-authors of multi-recipient logs', async () => {
    const formData = {
      id: 1,
      displayId: 'R01-CL-00001',
      recipients: [
        { id: 1, name: 'Little Lord Wigglytoes' },
        { id: 2, name: 'Recipient Two' },
      ],
      userId: '1',
      updatedAt: new Date(),
      author: { id: 2, name: 'Tedwina User' },
      data: {
        communicationDate: '11/01/2023',
        method: 'Phone',
        purpose: 'Monitoring',
        duration: '1',
        notes: '',
        specialistNextSteps: [],
        recipientNextSteps: [],
        goals: [],
      },
      otherStaff: [],
      files: [],
    };

    const url = `${communicationLogUrl}/region/${REGION_ID}/log/1`;
    fetchMock.get(url, formData);

    await act(() =>
      waitFor(() => {
        renderTest();
      })
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Communication log R01-CL-00001' })
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/You are viewing a Communication log for multiple recipients/i)
    ).toBeNull();
    expect(screen.getByText('Recipients')).toBeInTheDocument();
    expect(screen.getByText('Little Lord Wigglytoes')).toBeInTheDocument();
    expect(screen.getByText('Recipient Two')).toBeInTheDocument();
  });

  it('hides notes section when empty', async () => {
    const formData = {
      id: 1,
      recipients: [
        {
          id: 1,
          name: 'Little Lord Wigglytoes',
        },
      ],
      userId: '1',
      updatedAt: new Date(),
      author: {
        id: 1,
        name: 'Ted User',
      },
      data: {
        communicationDate: '11/01/2023',
        result: 'Next Steps identified',
        method: 'Phone',
        purpose: 'Monitoring',
        duration: '1',
        notes: '',
        specialistNextSteps: [],
        recipientNextSteps: [],
        pageState: {
          1: COMPLETE,
          2: NOT_STARTED,
          3: NOT_STARTED,
        },
        otherStaff: [],
        goals: [],
      },
      otherStaff: [],
      files: [],
    };

    const url = `${communicationLogUrl}/region/${REGION_ID}/log/1`;
    fetchMock.get(url, formData);

    await act(() =>
      waitFor(() => {
        renderTest();
      })
    );

    expect(await screen.findByText('Little Lord Wigglytoes')).toBeInTheDocument();
    expect(screen.queryByText('Notes')).toBeNull();
    expect(screen.queryByText('Supporting goals')).toBeNull();
    expect(screen.queryByText('Other TTA staff')).toBeNull();
    expect(screen.queryByText('Supporting attachments')).toBeNull();
  });

  it('shows error message', async () => {
    const url = `${communicationLogUrl}/region/${REGION_ID}/log/1`;
    const spy = jest.spyOn(history, 'push');
    fetchMock.get(url, 500);
    await act(async () => {
      renderTest('1');
    });

    expect(spy).toHaveBeenCalledWith('/something-went-wrong/500');
  });

  it('should render the view without edit button', async () => {
    const formData = {
      id: 1,
      recipients: [
        {
          id: 1,
          name: 'Little Lord Wigglytoes',
        },
      ],
      userId: '1',
      updatedAt: new Date(),
      files: [],
      author: {
        id: 2,
        name: 'Tedwina User',
      },
      data: {
        communicationDate: '11/01/2023',
        result: 'Next Steps identified',
        method: 'Phone',
        purpose: 'Monitoring',
        duration: '1',
        notes: '<p>This is a note</p>',
        specialistNextSteps: [
          {
            note: 'next step 1',
            completeDate: '11/23/2023',
          },
        ],
        recipientNextSteps: [
          {
            note: 'next step 2',
            completeDate: '11/16/2023',
          },
        ],
        pageState: {
          1: COMPLETE,
          2: NOT_STARTED,
          3: NOT_STARTED,
        },
        otherStaff: [],
        goals: [],
      },
    };

    const url = `${communicationLogUrl}/region/${REGION_ID}/log/1`;
    fetchMock.get(url, formData);

    await act(() =>
      waitFor(() => {
        renderTest();
      })
    );

    expect(await screen.findByText('Little Lord Wigglytoes')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit' })).not.toBeInTheDocument();
  });
});
