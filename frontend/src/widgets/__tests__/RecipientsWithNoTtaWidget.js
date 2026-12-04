import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import RecipientsWithNoTtaWidget from '../RecipientsWithNoTtaWidget';

const rendersRecipientsWithNoTta = (data) => {
  render(
    <RecipientsWithNoTtaWidget
      data={data}
      loading={false}
      resetPagination={false}
      setResetPagination={() => {}}
      perPageNumber={10}
    />
  );
};

describe('Recipients with no tta Widget', () => {
  it('renders correctly with  null data', async () => {
    rendersRecipientsWithNoTta({});
    expect(screen.getByText(/recipients with no tta/i)).toBeInTheDocument();
    expect(
      screen.getByText(
        /Recipients without Activity Reports or Training Reports for more than 90 days./i
      )
    ).toBeInTheDocument();
  });
  it('renders correctly without data', async () => {
    const emptyData = {
      headers: ['Recipient', 'Date of Last TTA', 'Days Since Last TTA'],
      RecipientsWithNoTta: [],
    };
    rendersRecipientsWithNoTta(emptyData);
    expect(screen.getByText(/recipients with no tta/i)).toBeInTheDocument();
    expect(
      screen.getByText(
        /Recipients without Activity Reports or Training Reports for more than 90 days./i
      )
    ).toBeInTheDocument();
  });

  it('renders correctly with data', async () => {
    const data = {
      widgetData: {
        total: 1460,
        'recipients without tta': 794,
        '% recipients without tta': 54.38,
      },
      pageData: {
        headers: ['Date of Last TTA', 'Days Since Last TTA'],
        RecipientsWithNoTta: [
          {
            heading: 'Test Recipient 1',
            name: 'Test Recipient 1',
            recipient: 'Test Recipient 1',
            isUrl: true,
            hideLinkIcon: true,
            link: '/recipient-tta-records/376/region/1/profile',
            data: [
              {
                title: 'Date of Last TTA',
                value: '2021-09-01',
              },
              {
                title: 'Days Since Last TTA',
                value: '90',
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
                title: 'Date of Last TTA',
                value: '2021-09-02',
              },
              {
                title: 'Days Since Last TTA',
                value: '91',
              },
            ],
          },
        ],
      },
    };
    rendersRecipientsWithNoTta(data);

    expect(screen.getByText(/recipients with no tta/i)).toBeInTheDocument();
    expect(
      screen.getByText(
        /Recipients without Activity Reports or Training Reports for more than 90 days./i
      )
    ).toBeInTheDocument();
    expect(screen.getByText(/Recipient 1/i)).toBeInTheDocument();
    expect(screen.getByText(/Recipient 2/i)).toBeInTheDocument();

    expect(screen.getByText(/2021-09-01/i)).toBeInTheDocument();
    expect(screen.getByText(/2021-09-02/i)).toBeInTheDocument();

    expect(screen.getByRole('cell', { name: /90/i })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: /91/i })).toBeInTheDocument();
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
    rendersRecipientsWithNoTta({
      widgetData: {},
      pageData: {
        headers: ['Date of Last TTA', 'Days Since Last TTA'],
        RecipientsWithNoTta: [
          row('Bravo Recipient', [{ title: 'Days_Since_Last_TTA', value: 100 }]),
          row('alpha Recipient', [{ title: 'Days_Since_Last_TTA', value: 100 }]),
          row('Charlie Recipient', [{ title: 'Days_Since_Last_TTA', value: 100 }]),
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
      data: [{ title: 'Days_Since_Last_TTA', value: 100 }],
    });
    const pageData = (names) => ({
      widgetData: {},
      pageData: {
        headers: ['Date of Last TTA', 'Days Since Last TTA'],
        RecipientsWithNoTta: names.map(row),
      },
    });
    const ui = (data) => (
      <RecipientsWithNoTtaWidget
        data={data}
        loading={false}
        resetPagination={false}
        setResetPagination={() => {}}
        perPageNumber={10}
      />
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
