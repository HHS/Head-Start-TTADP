import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { GOAL_STATUS } from '@ttahub/common/src/constants';
import moment from 'moment';
import React from 'react';
import { OBJECTIVE_STATUS } from '../../Constants';
import UserContext from '../../UserContext';
import RecipientsWithOhsStandardFeiGoalWidget from '../RecipientsWithOhsStandardFeiGoalWidget';

const renderRecipientsWithOhsStandardFeiGoalWidget = (data) => {
  render(
    <UserContext.Provider value={{ user: {} }}>
      <RecipientsWithOhsStandardFeiGoalWidget
        data={data}
        loading={false}
        resetPagination={false}
        setResetPagination={() => {}}
        perPageNumber={10}
      />
    </UserContext.Provider>
  );
};

describe('Recipients with ohs standard fei goal widget', () => {
  it('renders correctly with null data', async () => {
    renderRecipientsWithOhsStandardFeiGoalWidget({});
    expect(screen.getByText(/recipients with/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Root causes were identified through self-reported data/i)
    ).toBeInTheDocument();
  });
  it('renders correctly without data', async () => {
    const emptyData = {
      headers: ['Recipient', 'Date of Last TTA', 'Days Since Last TTA'],
      RecipientsWithNoTta: [],
    };
    renderRecipientsWithOhsStandardFeiGoalWidget(emptyData);
    expect(screen.getByText(/recipients with/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Root causes were identified through self-reported data./i)
    ).toBeInTheDocument();
  });

  it('renders correctly with data', async () => {
    const data = {
      widgetData: {
        total: 1550,
        '% recipients with fei': 55.35,
        'grants with fei': 1093,
        'recipients with fei': 858,
      },
      pageData: {
        headers: ['Goal created on', 'Goal number', 'Goal status', 'Root cause'],
        RecipientsWithOhsStandardFeiGoal: [
          {
            heading: 'Recipient 1',
            name: 'Test Recipient 1',
            recipient: 'Test Recipient 1',
            isUrl: true,
            hideLinkIcon: true,
            link: '/recipient-tta-records/376/region/1/profile',
            data: [
              {
                title: 'Goal_created_on',
                value: moment('2021-09-01').format('MM/DD/YYYY'),
              },
              {
                title: 'Goal_number',
                value: 'G-20628',
              },
              {
                title: 'Goal_status',
                value: OBJECTIVE_STATUS.IN_PROGRESS,
              },
              {
                title: 'Root_cause',
                value: 'Community Partnership, Workforce',
              },
            ],
          },
          {
            heading: 'Test Recipient 2',
            name: 'Test Recipient 2',
            recipient: 'Test Recipient 2',
            isUrl: true,
            hideLinkIcon: true,
            link: '/recipient-tta-records/376/region/1/profile',
            data: [
              {
                title: 'Goal_created_on',
                value: moment('2021-09-02').format('MM/DD/YYYY'),
              },
              {
                title: 'Goal_number',
                value: 'G-359813',
              },
              {
                title: 'Goal_status',
                value: GOAL_STATUS.NOT_STARTED,
              },
              {
                title: 'Root_cause',
                value: 'Testing',
              },
            ],
          },
          {
            heading: 'Test Recipient 3',
            name: 'Test Recipient 3',
            recipient: 'Test Recipient 3',
            isUrl: true,
            hideLinkIcon: true,
            link: '/recipient-tta-records/376/region/1/profile',
            data: [
              {
                title: 'Goal_created_on',
                value: moment('2021-09-03').format('MM/DD/YYYY'),
              },
              {
                title: 'Goal_number',
                value: 'G-457825',
              },
              {
                title: 'Goal_status',
                value: 'Unavailable',
              },
              {
                title: 'Root_cause',
                value: 'Facilities',
              },
            ],
          },
        ],
      },
    };
    renderRecipientsWithOhsStandardFeiGoalWidget(data);

    expect(screen.getByText(/recipients with/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Root causes were identified through self-reported data./i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Recipient 1/i)).toBeInTheDocument();
    expect(screen.getByText(/Recipient 2/i)).toBeInTheDocument();
    expect(screen.getByText(/Recipient 3/i)).toBeInTheDocument();

    expect(screen.getByText('09/01/2021')).toBeInTheDocument();
    expect(screen.getByText('09/02/2021')).toBeInTheDocument();
    expect(screen.getByText('09/03/2021')).toBeInTheDocument();

    expect(screen.getByText(/G-20628/i)).toBeInTheDocument();
    expect(screen.getByText(/G-359813/i)).toBeInTheDocument();
    expect(screen.getByText(/G-457825/i)).toBeInTheDocument();

    expect(screen.getByText(/In progress/i)).toBeInTheDocument();
    expect(screen.getByText(/Not started/i)).toBeInTheDocument();
    expect(screen.getByText(/Unavailable/i)).toBeInTheDocument();

    expect(screen.getByText(/Community Partnership, Workforce/i)).toBeInTheDocument();
    expect(screen.getByText(/Testing/i)).toBeInTheDocument();
    expect(screen.getByText(/Facilities/i)).toBeInTheDocument();
  });

  it('sorts rows by recipient name when the Recipient header is clicked', async () => {
    window.sessionStorage.clear();
    const row = (name, extra) => ({
      heading: name,
      name,
      isUrl: true,
      hideLinkIcon: true,
      link: '/recipient-tta-records/376/region/1/profile',
      data: extra,
    });
    renderRecipientsWithOhsStandardFeiGoalWidget({
      widgetData: {},
      pageData: {
        headers: ['Goal created on', 'Goal number', 'Goal status', 'Root cause'],
        RecipientsWithOhsStandardFeiGoal: [
          row('Bravo Recipient', [{ title: 'Goal_status', value: 'In progress' }]),
          row('alpha Recipient', [{ title: 'Goal_status', value: 'In progress' }]),
          row('Charlie Recipient', [{ title: 'Goal_status', value: 'In progress' }]),
        ],
      },
    });

    const recipientOrder = () =>
      screen.getAllByRole('link', { name: /Recipient$/ }).map((link) => link.textContent);

    expect(recipientOrder()).toEqual(['Bravo Recipient', 'alpha Recipient', 'Charlie Recipient']);

    userEvent.click(
      screen.getByRole('button', { name: /^Recipient\. Activate to sort ascending/ })
    );
    expect(recipientOrder()).toEqual(['alpha Recipient', 'Bravo Recipient', 'Charlie Recipient']);

    userEvent.click(
      screen.getByRole('button', { name: /^Recipient\. Activate to sort descending/ })
    );
    expect(recipientOrder()).toEqual(['Charlie Recipient', 'Bravo Recipient', 'alpha Recipient']);
  });

  it('keeps the recipient sort when new rows arrive', async () => {
    window.sessionStorage.clear();
    const row = (name) => ({
      heading: name,
      name,
      isUrl: true,
      hideLinkIcon: true,
      link: '/recipient-tta-records/376/region/1/profile',
      data: [{ title: 'Goal_status', value: 'In progress' }],
    });
    const pageData = (names) => ({
      widgetData: {},
      pageData: {
        headers: ['Goal created on', 'Goal number', 'Goal status', 'Root cause'],
        RecipientsWithOhsStandardFeiGoal: names.map(row),
      },
    });
    const ui = (data) => (
      <UserContext.Provider value={{ user: {} }}>
        <RecipientsWithOhsStandardFeiGoalWidget
          data={data}
          loading={false}
          resetPagination={false}
          setResetPagination={() => {}}
          perPageNumber={10}
        />
      </UserContext.Provider>
    );
    const recipientOrder = () =>
      screen.getAllByRole('link', { name: /Recipient$/ }).map((link) => link.textContent);

    const { rerender } = render(ui(pageData(['Bravo Recipient', 'alpha Recipient'])));
    userEvent.click(
      screen.getByRole('button', { name: /^Recipient\. Activate to sort ascending/ })
    );
    userEvent.click(
      screen.getByRole('button', { name: /^Recipient\. Activate to sort descending/ })
    );
    expect(recipientOrder()).toEqual(['Bravo Recipient', 'alpha Recipient']);

    // A filter change sends fresh rows in the default order.
    rerender(ui(pageData(['alpha Recipient', 'Delta Recipient', 'Charlie Recipient'])));

    expect(recipientOrder()).toEqual(['Delta Recipient', 'Charlie Recipient', 'alpha Recipient']);
    expect(
      screen.getByRole('button', { name: /^Recipient\. Activate to sort ascending/ })
    ).toBeInTheDocument();
  });
});
