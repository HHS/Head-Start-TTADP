import '@testing-library/jest-dom';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SCOPE_IDS } from '@ttahub/common';
import fetchMock from 'fetch-mock';
import { createMemoryHistory } from 'history';
import React from 'react';
import { Route, Router } from 'react-router-dom';
import selectEvent from 'react-select-event';
import AppLoadingContext from '../../../AppLoadingContext';
import UserContext from '../../../UserContext';
import ViewTtaRequest from '..';

// a field's own error, as opposed to the form's error summary that lists it again
const INLINE_ERROR = { selector: '.usa-error-message' };

const URL = '/api/tta-requests/14322';
const REVIEW_URL = '/api/tta-requests/14322/review';
const APPROVE_URL = '/api/tta-requests/14322/approve';
const STAFF_URL = '/api/tta-requests/region/14/assignable-staff';
const APPROVERS_URL = '/api/tta-requests/region/14/approvers';
const FEED_URL = 'begin:/api/feeds/item';

const CREATOR = {
  id: 1,
  name: 'Avery Example',
  fullName: 'Avery Example, GS',
  roles: [{ name: 'GS' }],
};
const REVIEWER = {
  id: 2,
  name: 'Jordan Sample',
  fullName: 'Jordan Sample, TTAC',
  permissions: [{ regionId: 14, scopeId: SCOPE_IDS.REVIEW_TTA_REQUESTS }],
};

const COR = {
  id: 21,
  name: 'Chandler Bing',
  fullName: 'Chandler Bing, COR',
  permissions: [{ regionId: 14, scopeId: SCOPE_IDS.BACKUP_APPROVE_TTA_REQUESTS }],
};

const STAFF = [
  { id: 2, name: 'Jordan Sample', fullName: 'Jordan Sample, TTAC' },
  { id: 7, name: 'Monica Geller', fullName: 'Monica Geller, ECS' },
  { id: 8, name: 'Phoebe Buffay', fullName: 'Phoebe Buffay, HS' },
  { id: 9, name: 'Joey Tribbiani', fullName: 'Joey Tribbiani, FES' },
  { id: 10, name: 'Ross Geller', fullName: 'Ross Geller, GS' },
  { id: 11, name: 'Gunther Central', fullName: 'Gunther Central, SS' },
];

const APPROVERS = [
  { id: 20, name: 'Rachel Green', isBackup: false },
  { id: 21, name: 'Chandler Bing', isBackup: true },
];

// the reviewer's form loads who they can assign and send the request to
const mockReviewerFetches = (request = SUBMITTED_REQUEST) => {
  fetchMock.get(URL, request);
  fetchMock.get(STAFF_URL, STAFF);
  fetchMock.get(APPROVERS_URL, APPROVERS);
  // the review status guidance in the help drawer
  fetchMock.get(FEED_URL, '');
};

const assignStaff = async (...names) => {
  // eslint-disable-next-line no-restricted-syntax
  for (const name of names) {
    // eslint-disable-next-line no-await-in-loop
    await selectEvent.select(await screen.findByLabelText(/assign staff/i), name);
  }
};

const creatorSubmission = (id, note, createdAt = '2026-06-23T17:00:00.000Z') => ({
  id,
  step: 'creator',
  action: 'submitted',
  note,
  createdAt,
  user: CREATOR,
});

const SUBMITTED_REQUEST = {
  id: 14322,
  displayId: 'R14-REQ-14322',
  regionId: 14,
  status: 'submitted',
  recipientAware: true,
  originator: 'TTA Staff',
  context: '<p>Lorem ipsum dolor sit amet</p>',
  creatorNotes: '',
  // midday UTC, so the dates read the same in every US time zone
  createdAt: '2026-06-23T16:00:00.000Z',
  submittedAt: '2026-06-23T17:00:00.000Z',
  creator: CREATOR,
  reviewer: REVIEWER,
  recipient: { id: 3, name: 'Sample Recipient Agency' },
  grants: [
    {
      id: 4,
      regionId: 14,
      numberWithProgramTypes: '14HP1234 - EHS',
      name: 'Sample Recipient Agency - 14HP1234 - EHS',
    },
  ],
  goalTemplate: {
    id: 5,
    templateName: '(Monitoring) The recipient will develop and implement a QIP/CAP',
    standard: 'Monitoring',
  },
  citations: [
    { citation: '1302.91(e)(1)', findingType: 'ANC' },
    { citation: '1302.91(e)(2)(ii)', findingType: null },
  ],
  notes: [creatorSubmission(1, null)],
};

const renderView = (props = {}, user = CREATOR) => {
  const history = createMemoryHistory({ initialEntries: ['/tta-requests/view/14322'] });
  render(
    <UserContext.Provider value={{ user }}>
      <AppLoadingContext.Provider
        value={{ setIsAppLoading: jest.fn(), setAppLoadingText: jest.fn() }}
      >
        <Router history={history}>
          <Route path="/tta-requests/view/:ttaRequestId">
            <ViewTtaRequest {...props} />
          </Route>
        </Router>
      </AppLoadingContext.Provider>
    </UserContext.Provider>
  );
  return history;
};

describe('ViewTtaRequest', () => {
  afterEach(() => {
    fetchMock.restore();
  });

  it('goes back to the list it was opened from', async () => {
    fetchMock.get(URL, SUBMITTED_REQUEST);
    renderView({ backLinkTo: '/recipient-tta-records/3/region/14/tta-request' });

    expect(await screen.findByRole('link', { name: /back to tta requests/i })).toHaveAttribute(
      'href',
      '/recipient-tta-records/3/region/14/tta-request'
    );
  });

  it('shows the submitted request', async () => {
    fetchMock.get(URL, SUBMITTED_REQUEST);
    renderView();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'TTA Request R14-REQ-14322' })
    ).toBeVisible();
    expect(screen.getByRole('link', { name: /back to tta requests/i })).toHaveAttribute(
      'href',
      '/tta-requests'
    );

    // the header reads as the activity report's does
    expect(screen.getByText('Creator:').parentElement).toHaveTextContent(
      'Creator: Avery Example, GS'
    );
    expect(screen.getByText('Reviewer:').parentElement).toHaveTextContent(
      'Reviewer: Jordan Sample, TTAC'
    );
    expect(screen.getByText('Date created:').parentElement).toHaveTextContent(
      'Date created: 06/23/2026'
    );
    expect(screen.getByText('Date created:').parentElement).toHaveClass('no-print');
    expect(screen.getByText('Date submitted:').parentElement).toHaveTextContent(
      'Date submitted: 06/23/2026'
    );
    // not yet sent to a COR
    expect(screen.queryByText('Approver:')).toBeNull();

    expect(screen.queryByRole('heading', { name: 'TTA Request summary' })).toBeNull();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Who is this request for?' })
    ).toBeVisible();
    const grant = screen.getByText('Sample Recipient Agency - 14HP1234 - EHS');
    expect(grant).toBeVisible();
    // the grants are not bulleted
    expect(grant.closest('li')).toBeNull();
    expect(screen.getByText('Yes')).toBeVisible();
    expect(screen.getByText('TTA Staff')).toBeVisible();

    expect(screen.getByRole('heading', { level: 2, name: 'Goal and context' })).toBeVisible();
    const context = screen.getByText('Lorem ipsum dolor sit amet');
    expect(context).toBeVisible();
    // the template name already carries the standard, so it isn't prefixed again
    const goal = screen.getByText(
      '(Monitoring) The recipient will develop and implement a QIP/CAP'
    );
    expect(goal).toBeVisible();
    // the goal comes before the background or context
    expect(goal.compareDocumentPosition(context) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const citation = screen.getByText('ANC - 1302.91(e)(1)');
    expect(citation).toBeVisible();
    // the citations are bulleted
    expect(citation.closest('ul')).toHaveClass('usa-list');
    expect(screen.getByText('1302.91(e)(2)(ii)')).toBeVisible();
  });

  it('says no citations were available for a monitoring request without any', async () => {
    fetchMock.get(URL, { ...SUBMITTED_REQUEST, citations: [] });
    renderView();

    await screen.findByRole('heading', { name: 'Goal and context' });
    expect(screen.getByText('Citations addressed')).toBeVisible();
    expect(screen.getByText('Not available at the time of this request')).toBeVisible();
  });

  it('leaves out the citations when the goal does not take them', async () => {
    fetchMock.get(URL, {
      ...SUBMITTED_REQUEST,
      goalTemplate: { id: 6, templateName: '(FEI) The recipient will', standard: 'FEI' },
      citations: [],
    });
    renderView();

    await screen.findByRole('heading', { name: 'Goal and context' });
    expect(screen.queryByText('Citations addressed')).toBeNull();
    expect(screen.queryByText('Not available at the time of this request')).toBeNull();
  });

  it('shows the creator notes in the notes summary', async () => {
    fetchMock.get(URL, {
      ...SUBMITTED_REQUEST,
      notes: [creatorSubmission(1, 'First line <b>not bold</b>\nSecond line')],
    });
    renderView();

    const heading = await screen.findByRole('heading', { level: 2, name: 'Notes summary' });
    const summary = heading.closest('section');
    expect(within(summary).getByText('Draft TTA Request')).toBeVisible();
    expect(within(summary).getByText('Avery Example, GS')).toBeVisible();
    expect(within(summary).getByText('Creator')).toBeVisible();
    expect(within(summary).getByText('June 23, 2026 • 17:00 UTC')).toBeVisible();
    const notes = within(summary).getByText(/First line/);
    expect(notes.textContent).toBe('First line <b>not bold</b>\nSecond line');
    expect(notes.querySelector('b')).toBeNull();

    // the notes are no longer repeated under the goal and context
    expect(screen.queryByText('Creator notes')).toBeNull();
  });

  it('shows the creator submission even when there are no creator notes', async () => {
    fetchMock.get(URL, SUBMITTED_REQUEST);
    renderView();

    const heading = await screen.findByRole('heading', { level: 2, name: 'Notes summary' });
    expect(within(heading.closest('section')).getByText('Draft TTA Request')).toBeVisible();
  });

  it('shows every submission and review in the order they happened', async () => {
    fetchMock.get(URL, {
      ...SUBMITTED_REQUEST,
      notes: [
        creatorSubmission(1, 'Request is for monitoring citations.', '2026-06-23T09:32:00.000Z'),
        {
          id: 2,
          step: 'reviewer',
          action: 'needs_action',
          note: 'Please add the agenda details we discussed.',
          createdAt: '2026-06-23T10:05:00.000Z',
          user: REVIEWER,
        },
        {
          id: 3,
          step: 'reviewer',
          action: 'needs_action',
          note: null,
          createdAt: '2026-06-23T11:00:00.000Z',
          user: REVIEWER,
        },
        creatorSubmission(4, 'Agenda details have been added.', '2026-06-23T12:43:00.000Z'),
      ],
    });
    renderView();

    const heading = await screen.findByRole('heading', { level: 2, name: 'Notes summary' });
    const entries = within(heading.closest('section')).getAllByRole('listitem');
    expect(entries.map((entry) => entry.textContent)).toEqual([
      expect.stringMatching(/^Draft TTA Request.*Avery Example, GS.*monitoring citations/),
      expect.stringMatching(/^TTA Request review - needs action.*Jordan Sample, TTAC.*agenda/),
      // a review without a note still shows what the reviewer decided
      expect.stringMatching(/^TTA Request review - needs action.*Jordan Sample, TTAC.*Reviewer$/),
      expect.stringMatching(/^Draft TTA Request.*Agenda details have been added/),
    ]);
  });

  it('shows the reviewer the summary heading and who is asking for the review', async () => {
    mockReviewerFetches();
    renderView({}, REVIEWER);

    expect(
      await screen.findByRole('heading', { level: 2, name: 'TTA Request summary' })
    ).toBeVisible();
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Training and Technical Assistance (TTA) Request',
      })
    ).toBeVisible();
    // the sections sit under the summary, as they do on the request form
    ['Who is the request for?', 'Goal and context', 'TTA assignment', 'Review and submit'].forEach(
      (name) => {
        expect(screen.getByRole('heading', { level: 3, name })).toBeVisible();
      }
    );
    expect(screen.getByText(/indicates required field/i)).toBeVisible();
    expect(
      screen.getByText(/Avery Example \(GS\) is asking for a review of this TTA request/)
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Edit request' })).toBeVisible();
  });

  it('leaves out the share and print buttons for the reviewer', async () => {
    mockReviewerFetches();
    renderView({}, REVIEWER);

    await screen.findByRole('heading', { name: 'Review and submit' });
    expect(screen.queryByRole('button', { name: 'Print to PDF' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Copy URL Link' })).toBeNull();
  });

  it('leaves out the share and print buttons until the COR approves the request', async () => {
    fetchMock.get(URL, {
      ...SUBMITTED_REQUEST,
      status: 'awaiting_approval',
      approvers: [{ id: 1, userId: 30, status: null, user: { id: 30, name: 'Casey COR' } }],
    });
    renderView({}, CREATOR);

    await screen.findByRole('heading', { level: 1, name: 'TTA Request R14-REQ-14322' });
    expect(screen.getByText('Approver:').parentElement).toHaveTextContent('Approver: Casey COR');
    expect(screen.queryByRole('button', { name: 'Print to PDF' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Copy URL Link' })).toBeNull();
    expect(screen.queryByText('Date approved:')).toBeNull();
  });

  describe('once the COR has approved the request', () => {
    const CASEY = { id: 30, name: 'Casey COR', fullName: 'Casey COR, COR' };
    const APPROVED_REQUEST = {
      ...SUBMITTED_REQUEST,
      status: 'approved',
      approvers: [{ id: 1, userId: 30, status: 'approved', user: CASEY }],
      assignedStaff: [STAFF[2]],
      // saved under the name the form offered them by, which already carries the finding type
      citations: [
        {
          citation:
            'ANC - 1302.91(e)(1) - Monitoring and Implementing Quality Education and Child Development Services',
          findingType: 'Noncompliance',
        },
        { citation: 'DEF - 1302.91(e)(2)(ii) - Program Management', findingType: 'Deficiency' },
      ],
      goals: [
        { id: 14322, name: 'Monitoring goal', status: 'Not Started', grantId: 4 },
        { id: 14400, name: 'Monitoring goal', status: 'In Progress', grantId: 5 },
      ],
      notes: [
        creatorSubmission(1, null),
        {
          id: 2,
          step: 'reviewer',
          action: 'sent_for_approval',
          note: null,
          createdAt: '2026-06-23T18:00:00.000Z',
          user: REVIEWER,
        },
        {
          id: 3,
          step: 'approver',
          action: 'approved',
          note: 'Looks good!',
          createdAt: '2026-06-24T15:40:00.000Z',
          user: CASEY,
        },
      ],
    };

    const isBefore = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

    it('shows it read only, with when it was approved and the goals it created', async () => {
      fetchMock.get(URL, APPROVED_REQUEST);
      renderView({}, CASEY);

      expect(await screen.findByText('Date approved:')).toBeVisible();
      expect(screen.getByText('Date approved:').parentElement).toHaveTextContent(
        'Date approved: 06/24/2026'
      );
      expect(screen.getByText('Approver:').parentElement).toHaveTextContent(
        'Approver: Casey COR, COR'
      );

      // the citations show by their saved names, without the finding type again in front
      const goal = screen.getByText(
        '(Monitoring) The recipient will develop and implement a QIP/CAP'
      );
      const citation = screen.getByText(
        'ANC - 1302.91(e)(1) - Monitoring and Implementing Quality Education and Child Development Services'
      );
      expect(citation.closest('ul')).toHaveClass('usa-list');
      expect(screen.getByText('DEF - 1302.91(e)(2)(ii) - Program Management')).toBeVisible();
      expect(screen.queryByText(/^Noncompliance - /)).toBeNull();

      const goalNumbers = screen.getByText('G-14322, G-14400');
      expect(screen.getByText('Goal numbers')).toBeVisible();
      const context = screen.getByText('Lorem ipsum dolor sit amet');
      // goal, then citations, then goal numbers, then the background or context
      expect(isBefore(goal, citation)).toBe(true);
      expect(isBefore(citation, goalNumbers)).toBe(true);
      expect(isBefore(goalNumbers, context)).toBe(true);

      // every step it passed through, whether or not a note was left
      expect(screen.getByText('Draft TTA Request')).toBeVisible();
      expect(screen.getByText('Send to COR for approval')).toBeVisible();
      expect(screen.getByText('TTA Request - approved')).toBeVisible();
      expect(screen.getByText('Looks good!')).toBeVisible();
      expect(screen.getByText('June 24, 2026 • 15:40 UTC')).toBeVisible();

      // the date submitted is in the header, so the review section is left out
      expect(screen.getByRole('heading', { name: 'TTA assignment' })).toBeVisible();
      expect(screen.getByText('Phoebe Buffay, HS')).toBeVisible();
      expect(screen.queryByRole('heading', { name: 'Review and submit' })).toBeNull();

      // nothing left to do on it but share or print it
      expect(screen.queryByRole('radio')).toBeNull();
      expect(screen.getByRole('button', { name: 'Print to PDF' })).toBeVisible();
      expect(screen.getByRole('button', { name: 'Copy URL Link' })).toBeVisible();
    });

    it('says no citations were available for a monitoring request without any', async () => {
      fetchMock.get(URL, { ...APPROVED_REQUEST, citations: [] });
      renderView({}, CASEY);

      await screen.findByText('Date approved:');
      expect(screen.getByText('Citations addressed')).toBeVisible();
      expect(screen.getByText('Not available at the time of this request')).toBeVisible();
    });

    it('leaves out the citations for a goal that does not take them', async () => {
      fetchMock.get(URL, {
        ...APPROVED_REQUEST,
        goalTemplate: { id: 6, templateName: '(FEI) The recipient will', standard: 'FEI' },
        citations: [],
      });
      renderView({}, CASEY);

      await screen.findByText('Date approved:');
      expect(screen.queryByText('Citations addressed')).toBeNull();
      expect(screen.queryByText('Not available at the time of this request')).toBeNull();
    });
  });

  describe('once the request has been declined', () => {
    const CASEY = { id: 30, name: 'Casey COR', fullName: 'Casey COR, COR' };
    const declinedByReviewer = {
      ...SUBMITTED_REQUEST,
      status: 'declined',
      declinedAt: '2026-06-25T16:00:00.000Z',
      reviewers: [{ id: 1, userId: REVIEWER.id, status: 'declined', user: REVIEWER }],
      approvers: [],
      notes: [
        creatorSubmission(1, null),
        {
          id: 2,
          step: 'reviewer',
          action: 'declined',
          note: 'Duplicate request',
          createdAt: '2026-06-25T16:00:00.000Z',
          user: REVIEWER,
        },
      ],
    };

    it('shows it read only, with when it was declined and no approver', async () => {
      fetchMock.get(URL, declinedByReviewer);
      renderView({}, CREATOR);

      expect(await screen.findByText('Date declined:')).toBeVisible();
      expect(screen.getByText('Date declined:').parentElement).toHaveTextContent(
        'Date declined: 06/25/2026'
      );
      // declined during review, it never reached a COR
      expect(screen.getByText('Approver:').parentElement).toHaveTextContent('Approver: N/A');
      expect(screen.queryByText('Date approved:')).toBeNull();
      expect(screen.getByText('TTA Request review - declined')).toBeVisible();
      expect(screen.getByText('Duplicate request')).toBeVisible();

      // it can't be changed, so there is no review, but it can be shared or printed
      expect(screen.queryByLabelText(/choose review status/i)).toBeNull();
      expect(screen.getByRole('button', { name: 'Print to PDF' })).toBeVisible();
    });

    it('shows no approver when the reviewer declined it after the COR sent it back', async () => {
      fetchMock.get(URL, {
        ...declinedByReviewer,
        approvers: [{ id: 1, userId: 30, status: 'needs_action', user: CASEY }],
      });
      renderView({}, CREATOR);

      expect(await screen.findByText('Approver:')).toBeVisible();
      expect(screen.getByText('Approver:').parentElement).toHaveTextContent('Approver: N/A');
    });

    it('names the COR who declined it as its approver', async () => {
      fetchMock.get(URL, {
        ...declinedByReviewer,
        approvers: [{ id: 1, userId: 30, status: 'declined', user: CASEY }],
      });
      renderView({}, CREATOR);

      expect(await screen.findByText('Approver:')).toBeVisible();
      expect(screen.getByText('Approver:').parentElement).toHaveTextContent(
        'Approver: Casey COR, COR'
      );
    });
  });

  it('offers printing once the COR has approved the request', async () => {
    fetchMock.get(URL, {
      ...SUBMITTED_REQUEST,
      status: 'awaiting_approval',
      approvers: [{ id: 1, userId: 30, status: 'approved', user: { id: 30, name: 'Casey COR' } }],
    });
    renderView({}, CREATOR);

    expect(await screen.findByRole('button', { name: 'Print to PDF' })).toBeVisible();
  });

  describe('when the reviewer edits the request', () => {
    const GRANT = { ...SUBMITTED_REQUEST.grants[0], status: 'Active' };
    const OTHER_GRANT = {
      id: 6,
      regionId: 14,
      status: 'Active',
      numberWithProgramTypes: '14CH5678 - HS',
      name: 'Sample Recipient Agency - 14CH5678 - HS',
    };
    // the request's recipient has another grant to choose; the other recipient isn't offered
    const RECIPIENTS = [
      { id: 3, name: 'Sample Recipient Agency', grants: [GRANT, OTHER_GRANT] },
      { id: 30, name: 'Another Recipient', grants: [] },
    ];
    const OTHER_GOAL = { id: 9, name: 'The recipient will improve health services' };
    // a request without citations to load
    const REQUEST = {
      ...SUBMITTED_REQUEST,
      grants: [GRANT],
      goalTemplate: { id: 9, templateName: OTHER_GOAL.name, standard: 'Health' },
      citations: [],
    };

    const startEditing = async () => {
      mockReviewerFetches(REQUEST);
      fetchMock.get('/api/recipient/user/tta-requests', RECIPIENTS);
      fetchMock.get('begin:/api/goal-templates', [OTHER_GOAL]);
      const history = renderView({}, REVIEWER);
      userEvent.click(await screen.findByRole('button', { name: 'Edit request' }));
      await screen.findByRole('checkbox', { name: `Select grant ${GRANT.name}` });
      return history;
    };

    it("edits the details in place, offering the recipient's grants but not another recipient", async () => {
      const history = await startEditing();

      expect(history.location.pathname).toBe('/tta-requests/view/14322');
      expect(screen.queryByRole('button', { name: 'Edit request' })).toBeNull();
      expect(screen.queryByLabelText(/^recipient\s*\*?$/i)).toBeNull();
      expect(screen.getByLabelText(/who originated this request/i)).toBeVisible();
      expect(screen.getByLabelText('Yes')).toBeChecked();
      expect(screen.queryByText('Another Recipient')).toBeNull();
      expect(screen.getByRole('checkbox', { name: `Select grant ${GRANT.name}` })).toBeChecked();
      expect(
        screen.getByRole('checkbox', { name: `Select grant ${OTHER_GRANT.name}` })
      ).not.toBeChecked();
    });

    it('edits a request whose recipient has a single grant', async () => {
      mockReviewerFetches(REQUEST);
      fetchMock.get('/api/recipient/user/tta-requests', [
        { id: 3, name: 'Sample Recipient Agency', grants: [GRANT] },
      ]);
      fetchMock.get('begin:/api/goal-templates', [OTHER_GOAL]);
      renderView({}, REVIEWER);

      userEvent.click(await screen.findByRole('button', { name: 'Edit request' }));

      // the only grant is chosen for them, and choosing it settles rather than looping
      expect(await screen.findByLabelText(/who originated this request/i)).toBeVisible();
      expect(screen.getByTestId('read-only-value')).toHaveTextContent(GRANT.name);
      expect(await screen.findByText(OTHER_GOAL.name)).toBeVisible();
    });

    it('clears the goal when the grants change', async () => {
      await startEditing();
      expect(await screen.findByText(OTHER_GOAL.name)).toBeVisible();

      userEvent.click(screen.getByRole('checkbox', { name: `Select grant ${OTHER_GRANT.name}` }));

      await waitFor(() => expect(screen.queryByText(OTHER_GOAL.name)).toBeNull());
    });

    it('keeps the review as it was filled in, then saves both together', async () => {
      fetchMock.put(URL, REQUEST);
      fetchMock.put(REVIEW_URL, { ...REQUEST, status: 'needs_action' });
      mockReviewerFetches(REQUEST);
      fetchMock.get('/api/recipient/user/tta-requests', RECIPIENTS);
      fetchMock.get('begin:/api/goal-templates', [OTHER_GOAL]);
      const history = renderView({}, REVIEWER);

      // the review first, then the details
      await assignStaff('Monica Geller, ECS');
      userEvent.selectOptions(screen.getByLabelText(/choose review status/i), 'needs_action');
      userEvent.type(screen.getByLabelText(/add ttac or manager notes/i), 'Add the agenda');
      userEvent.click(screen.getByRole('button', { name: 'Edit request' }));
      userEvent.click(await screen.findByLabelText('No'));
      // a second grant, which leaves the goal to be chosen again
      userEvent.click(
        await screen.findByRole('checkbox', { name: `Select grant ${OTHER_GRANT.name}` })
      );
      await selectEvent.select(screen.getByLabelText(/select goal/i), OTHER_GOAL.name);

      expect(screen.getByText('Monica Geller, ECS')).toBeVisible();
      expect(screen.getByLabelText(/choose review status/i)).toHaveValue('needs_action');
      expect(screen.getByLabelText(/add ttac or manager notes/i)).toHaveValue('Add the agenda');

      userEvent.click(screen.getByRole('button', { name: 'Submit' }));

      await waitFor(() => expect(history.location.pathname).toBe('/tta-requests'));
      const details = JSON.parse(fetchMock.lastOptions(URL, { method: 'PUT' }).body);
      expect(details).toMatchObject({ recipientAware: false, grantIds: [4, 6], goalTemplateId: 9 });
      expect(details).not.toHaveProperty('recipientId');
      expect(details).not.toHaveProperty('reviewerId');
      expect(details).not.toHaveProperty('creatorNotes');
      expect(JSON.parse(fetchMock.lastOptions(REVIEW_URL).body)).toEqual({
        status: 'needs_action',
        note: 'Add the agenda',
        assignedStaffIds: [7],
      });
    });

    it('keeps everything filled in when the details cannot be saved', async () => {
      fetchMock.put(URL, 500);
      await startEditing();

      await assignStaff('Monica Geller, ECS');
      userEvent.selectOptions(screen.getByLabelText(/choose review status/i), 'needs_action');
      userEvent.click(screen.getByLabelText('No'));
      userEvent.click(screen.getByRole('button', { name: 'Submit' }));

      expect(await screen.findByText(/error submitting your review/i)).toBeVisible();
      expect(fetchMock.called(REVIEW_URL)).toBe(false);
      expect(screen.getByLabelText('No')).toBeChecked();
      expect(screen.getByText('Monica Geller, ECS')).toBeVisible();
    });
  });

  it('lays out the assignment above the review, with the notes between', async () => {
    mockReviewerFetches();
    renderView({}, REVIEWER);

    const assignment = await screen.findByRole('heading', { name: 'TTA assignment' });
    const review = screen.getByRole('heading', { name: 'Review and submit' });
    const notes = screen.getByRole('heading', { name: 'Notes summary' });
    const status = screen.getByLabelText(/choose review status/i);
    const following = (a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING;

    expect(following(assignment, review)).toBeTruthy();
    expect(following(review, screen.getByText('Date submitted'))).toBeTruthy();
    expect(following(screen.getByText('Date submitted'), notes)).toBeTruthy();
    expect(following(notes, status)).toBeTruthy();
    expect(following(status, screen.getByLabelText(/add ttac or manager notes/i))).toBeTruthy();
  });

  it('lets the reviewer assign staff and send a submitted request back for changes', async () => {
    mockReviewerFetches();
    fetchMock.put(REVIEW_URL, { ...SUBMITTED_REQUEST, status: 'needs_action' });
    const history = renderView({}, REVIEWER);

    expect(await screen.findByRole('heading', { name: 'Review and submit' })).toBeVisible();
    const status = screen.getByLabelText(/choose review status/i);
    expect(
      within(status)
        .getAllByRole('option')
        .map((option) => option.textContent)
    ).toEqual(['- Select -', 'Needs action', 'Send to COR for approval', 'Declined']);

    // the reviewer can assign themselves
    await assignStaff('Jordan Sample, TTAC', 'Monica Geller, ECS');
    userEvent.selectOptions(status, 'needs_action');
    expect(screen.queryByLabelText(/approving cor/i)).toBeNull();
    userEvent.type(screen.getByLabelText(/add ttac or manager notes/i), 'Add the agenda');
    userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    await waitFor(() => expect(history.location.pathname).toBe('/tta-requests'));
    expect(JSON.parse(fetchMock.lastOptions(REVIEW_URL).body)).toEqual({
      status: 'needs_action',
      note: 'Add the agenda',
      assignedStaffIds: [2, 7],
    });
    // nothing was edited, so only the review is saved
    expect(fetchMock.called(URL, { method: 'PUT' })).toBe(false);
    expect(history.location.state.message).toMatchObject({
      reportId: 14322,
      displayId: 'R14-REQ-14322',
      status: 'needs_action',
    });
  });

  describe('when the reviewer declines the request', () => {
    const DECLINE_HEADING = 'Are you sure you want to decline this request?';

    it('asks them to confirm, then declines it', async () => {
      mockReviewerFetches();
      fetchMock.put(REVIEW_URL, { ...SUBMITTED_REQUEST, status: 'declined' });
      const history = renderView({}, REVIEWER);

      userEvent.selectOptions(await screen.findByLabelText(/choose review status/i), 'declined');
      userEvent.type(screen.getByLabelText(/add ttac or manager notes/i), 'Duplicate request');
      userEvent.click(screen.getByRole('button', { name: 'Submit' }));

      const modal = await screen.findByRole('dialog', { name: DECLINE_HEADING });
      expect(
        within(modal).getByText(
          'You won’t be able to edit this request and it will be moved to the Resolved TTA requests table.'
        )
      ).toBeVisible();
      // nothing is sent until they confirm
      expect(fetchMock.called(REVIEW_URL)).toBe(false);

      userEvent.click(within(modal).getByRole('button', { name: 'Decline' }));

      await waitFor(() => expect(history.location.pathname).toBe('/tta-requests'));
      // declining needs no staff or COR
      expect(JSON.parse(fetchMock.lastOptions(REVIEW_URL).body)).toEqual({
        status: 'declined',
        note: 'Duplicate request',
        assignedStaffIds: [],
      });
      expect(history.location.state.message).toMatchObject({ status: 'declined' });
    });

    it('resets the review status when they cancel', async () => {
      mockReviewerFetches();
      renderView({}, REVIEWER);

      const status = await screen.findByLabelText(/choose review status/i);
      userEvent.selectOptions(status, 'declined');
      userEvent.click(screen.getByRole('button', { name: 'Submit' }));

      const modal = await screen.findByRole('dialog', { name: DECLINE_HEADING });
      userEvent.click(within(modal).getByRole('button', { name: 'Cancel' }));

      await waitFor(() => expect(status).toHaveValue(''));
      expect(fetchMock.called(REVIEW_URL)).toBe(false);
    });
  });

  it('offers help choosing a review status, from the review status guidance', async () => {
    mockReviewerFetches();
    renderView({}, REVIEWER);

    // the drawer's focus trap can't open in jsdom, so this checks it is wired up
    expect(
      await screen.findByRole('button', { name: /get help choosing review status/i })
    ).toBeVisible();
    expect(screen.getByText('Review status guidance')).toBeInTheDocument();
    await waitFor(() =>
      expect(fetchMock.called('/api/feeds/item?tag=ttahub-ttar-status')).toBe(true)
    );
  });

  it('lets the reviewer send the request to an approving COR', async () => {
    mockReviewerFetches();
    fetchMock.put(REVIEW_URL, { ...SUBMITTED_REQUEST, status: 'awaiting_approval' });
    const history = renderView({}, REVIEWER);

    await assignStaff('Monica Geller, ECS');
    userEvent.selectOptions(await screen.findByLabelText(/choose review status/i), 'approved');

    const approver = await screen.findByLabelText(/approving cor/i);
    selectEvent.openMenu(approver);
    // the primary COR comes first, and the backups say so
    expect(screen.getByText('Rachel Green')).toBeVisible();
    expect(screen.getByText('Chandler Bing (backup)')).toBeVisible();
    await selectEvent.select(approver, 'Chandler Bing (backup)');
    userEvent.type(
      screen.getByLabelText(/add ttac or manager notes/i),
      'Adding Chandler because you are out'
    );
    userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    await waitFor(() => expect(history.location.pathname).toBe('/tta-requests'));
    expect(JSON.parse(fetchMock.lastOptions(REVIEW_URL).body)).toEqual({
      status: 'approved',
      note: 'Adding Chandler because you are out',
      assignedStaffIds: [7],
      approverId: 21,
    });
    expect(history.location.state.message).toMatchObject({ status: 'awaiting_approval' });
  });

  it('keeps the COR picked on an earlier review once the request comes back', async () => {
    mockReviewerFetches({
      ...SUBMITTED_REQUEST,
      assignedStaff: [STAFF[1]],
      approvers: [
        {
          id: 1,
          userId: 21,
          status: 'needs_action',
          user: { id: 21, name: 'Chandler Bing' },
        },
      ],
    });
    fetchMock.put(REVIEW_URL, { ...SUBMITTED_REQUEST, status: 'awaiting_approval' });
    const history = renderView({}, REVIEWER);

    userEvent.selectOptions(await screen.findByLabelText(/choose review status/i), 'approved');
    // the COR reads as the list of CORs has them once it loads
    expect(await screen.findByText('Chandler Bing (backup)')).toBeVisible();
    userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    await waitFor(() => expect(history.location.pathname).toBe('/tta-requests'));
    expect(JSON.parse(fetchMock.lastOptions(REVIEW_URL).body)).toMatchObject({
      status: 'approved',
      approverId: 21,
    });
  });

  describe('once the COR has sent the request back', () => {
    const corNeedsAction = (id, createdAt) => ({
      id,
      step: 'approver',
      action: 'needs_action',
      note: 'Assign a second specialist',
      createdAt,
      user: { id: 21, name: 'Chandler Bing', fullName: 'Chandler Bing, COR' },
    });
    const sentToCor = {
      id: 2,
      step: 'reviewer',
      action: 'sent_for_approval',
      note: null,
      createdAt: '2026-06-24T17:00:00.000Z',
      user: REVIEWER,
    };
    const approvers = [
      { id: 1, userId: 21, status: 'needs_action', user: { id: 21, name: 'Chandler Bing' } },
    ];

    it('tells the reviewer the COR is asking for changes', async () => {
      mockReviewerFetches({
        ...SUBMITTED_REQUEST,
        approvers,
        notes: [
          creatorSubmission(1, null),
          sentToCor,
          corNeedsAction(3, '2026-06-25T17:00:00.000Z'),
        ],
      });
      renderView({}, REVIEWER);

      const banner = await screen.findByText(
        'Chandler Bing (COR) is asking for changes to this TTA request. Please review any notes below and resubmit for review.'
      );
      expect(banner).toBeVisible();
      expect(banner.closest('.usa-alert')).toHaveClass('usa-alert--error');
      expect(screen.queryByText(/is asking for a review of this TTA request/)).toBeNull();
      // the reviewer can still change everything before resubmitting
      expect(screen.getByRole('button', { name: 'Edit request' })).toBeVisible();
      expect(screen.getByLabelText(/assign staff/i)).toBeEnabled();
      expect(screen.getByLabelText(/choose review status/i)).toBeEnabled();
      expect(screen.getByLabelText(/add ttac or manager notes/i)).toBeEnabled();
      expect(screen.getByText('Assign a second specialist')).toBeVisible();
    });

    it('asks for a review as usual once the creator has resubmitted it since', async () => {
      mockReviewerFetches({
        ...SUBMITTED_REQUEST,
        approvers,
        notes: [
          creatorSubmission(1, null),
          sentToCor,
          corNeedsAction(3, '2026-06-25T17:00:00.000Z'),
          {
            id: 4,
            step: 'reviewer',
            action: 'needs_action',
            note: null,
            createdAt: '2026-06-26T17:00:00.000Z',
            user: REVIEWER,
          },
          creatorSubmission(5, null, '2026-06-27T17:00:00.000Z'),
        ],
      });
      renderView({}, REVIEWER);

      expect(
        await screen.findByText(/Avery Example \(GS\) is asking for a review of this TTA request/)
      ).toBeVisible();
      expect(screen.queryByText(/\(COR\) is asking for changes/)).toBeNull();
    });
  });

  it('requires an approving COR when sending the request to one', async () => {
    mockReviewerFetches();
    fetchMock.put(REVIEW_URL, SUBMITTED_REQUEST);
    renderView({}, REVIEWER);

    await assignStaff('Monica Geller, ECS');
    userEvent.selectOptions(await screen.findByLabelText(/choose review status/i), 'approved');
    userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(await screen.findByText('Select an approving COR', INLINE_ERROR)).toBeVisible();
    expect(fetchMock.called(REVIEW_URL)).toBe(false);
  });

  it('requires a review status', async () => {
    mockReviewerFetches();
    fetchMock.put(REVIEW_URL, SUBMITTED_REQUEST);
    renderView({}, REVIEWER);

    userEvent.click(await screen.findByRole('button', { name: 'Submit' }));

    expect(await screen.findByText('Choose a review status', INLINE_ERROR)).toBeVisible();
    expect(screen.queryByText('Select at least one staff member', INLINE_ERROR)).toBeNull();
    expect(fetchMock.called(REVIEW_URL)).toBe(false);
  });

  it('requires assigned staff to send the request to the COR', async () => {
    mockReviewerFetches();
    fetchMock.put(REVIEW_URL, SUBMITTED_REQUEST);
    renderView({}, REVIEWER);

    userEvent.selectOptions(await screen.findByLabelText(/choose review status/i), 'approved');
    userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(await screen.findByText('Select at least one staff member', INLINE_ERROR)).toBeVisible();
    expect(fetchMock.called(REVIEW_URL)).toBe(false);

    // and lists them above the submit button, where the user is looking
    const summary = screen.getByTestId('form-error-summary');
    expect(summary).toHaveTextContent(
      'This form has errors. Please fix the following fields before submitting:'
    );
    expect(summary).toHaveTextContent('Select at least one staff member');

    // sending it back for changes instead doesn't need staff, so the error goes
    userEvent.selectOptions(screen.getByLabelText(/choose review status/i), 'needs_action');
    await waitFor(() =>
      expect(screen.queryByText('Select at least one staff member', INLINE_ERROR)).toBeNull()
    );
    expect(screen.queryByTestId('form-error-summary')).toBeNull();
  });

  it('sends the request back for changes after a failed attempt to send it to the COR', async () => {
    mockReviewerFetches();
    fetchMock.put(REVIEW_URL, { ...SUBMITTED_REQUEST, status: 'needs_action' });
    renderView({}, REVIEWER);

    userEvent.selectOptions(await screen.findByLabelText(/choose review status/i), 'approved');
    userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(await screen.findByText('Select at least one staff member', INLINE_ERROR)).toBeVisible();
    expect(screen.getByText('Select an approving COR', INLINE_ERROR)).toBeVisible();
    expect(fetchMock.called(REVIEW_URL)).toBe(false);

    // the hidden COR's error must not block sending it back instead
    userEvent.selectOptions(screen.getByLabelText(/choose review status/i), 'needs_action');
    await waitFor(() => expect(screen.queryByLabelText(/approving cor/i)).toBeNull());
    userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    await waitFor(() => expect(fetchMock.called(REVIEW_URL)).toBe(true));
    expect(JSON.parse(fetchMock.lastOptions(REVIEW_URL).body)).toEqual({
      status: 'needs_action',
      note: '',
      assignedStaffIds: [],
    });
  });

  it('sends the request back for changes without assigned staff', async () => {
    mockReviewerFetches();
    fetchMock.put(REVIEW_URL, SUBMITTED_REQUEST);
    renderView({}, REVIEWER);

    userEvent.selectOptions(await screen.findByLabelText(/choose review status/i), 'needs_action');
    userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    await waitFor(() => expect(fetchMock.called(REVIEW_URL)).toBe(true));
    expect(JSON.parse(fetchMock.lastOptions(REVIEW_URL).body)).toEqual({
      status: 'needs_action',
      note: '',
      assignedStaffIds: [],
    });
  });

  it('allows no more than five assigned staff', async () => {
    mockReviewerFetches();
    fetchMock.put(REVIEW_URL, SUBMITTED_REQUEST);
    renderView({}, REVIEWER);

    await screen.findByRole('heading', { name: 'TTA assignment' });
    await assignStaff(...STAFF.map(({ fullName }) => fullName));
    userEvent.selectOptions(screen.getByLabelText(/choose review status/i), 'needs_action');
    userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(await screen.findByText('Select 5 or fewer staff members', INLINE_ERROR)).toBeVisible();
    expect(fetchMock.called(REVIEW_URL)).toBe(false);
  });

  it('starts with the staff assigned on an earlier review', async () => {
    mockReviewerFetches({ ...SUBMITTED_REQUEST, assignedStaff: [STAFF[1]] });
    fetchMock.put(REVIEW_URL, { ...SUBMITTED_REQUEST, status: 'needs_action' });
    renderView({}, REVIEWER);

    expect(await screen.findByText('Monica Geller, ECS')).toBeVisible();
    userEvent.selectOptions(screen.getByLabelText(/choose review status/i), 'needs_action');
    userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    await waitFor(() => expect(fetchMock.called(REVIEW_URL)).toBe(true));
    expect(JSON.parse(fetchMock.lastOptions(REVIEW_URL).body).assignedStaffIds).toEqual([7]);
  });

  it('says so when the review cannot be saved', async () => {
    mockReviewerFetches();
    fetchMock.put(REVIEW_URL, 500);
    renderView({}, REVIEWER);

    await screen.findByRole('heading', { name: 'TTA assignment' });
    await assignStaff('Monica Geller, ECS');
    userEvent.selectOptions(screen.getByLabelText(/choose review status/i), 'needs_action');
    userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(await screen.findByText(/error submitting your review/i)).toBeVisible();
  });

  it('says why the server rejected the review', async () => {
    mockReviewerFetches();
    fetchMock.put(REVIEW_URL, { status: 400, body: { error: 'Only the reviewer can review it' } });
    renderView({}, REVIEWER);

    await screen.findByRole('heading', { name: 'TTA assignment' });
    await assignStaff('Monica Geller, ECS');
    userEvent.selectOptions(screen.getByLabelText(/choose review status/i), 'needs_action');
    userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(await screen.findByText('Only the reviewer can review it')).toBeVisible();
    expect(screen.queryByText(/error submitting your review/i)).toBeNull();
  });

  it('shows the assigned staff once the request has been reviewed', async () => {
    fetchMock.get(URL, {
      ...SUBMITTED_REQUEST,
      status: 'awaiting_approval',
      assignedStaff: [STAFF[1], STAFF[2]],
    });
    renderView({}, CREATOR);

    const assignment = await screen.findByRole('heading', { name: 'TTA assignment' });
    const specialist = screen.getByText('Assigned specialist');
    expect(specialist).toBeVisible();
    expect(screen.getByText('Monica Geller, ECS')).toBeVisible();
    expect(screen.getByText('Phoebe Buffay, HS')).toBeVisible();

    const review = screen.getByRole('heading', { name: 'Review and submit' });
    const dateSubmitted = screen.getByText('Date submitted');
    expect(dateSubmitted.nextElementSibling).toHaveTextContent('06/23/2026');

    const notes = screen.getByRole('heading', { name: 'Notes summary' });
    const following = (a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING;
    expect(following(assignment, specialist)).toBeTruthy();
    expect(following(specialist, review)).toBeTruthy();
    expect(following(review, dateSubmitted)).toBeTruthy();
    expect(following(dateSubmitted, notes)).toBeTruthy();

    expect(screen.queryByLabelText(/choose review status/i)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit request' })).toBeNull();
  });

  it('shows the assigned staff but not the review once the request has been sent back', async () => {
    fetchMock.get(URL, {
      ...SUBMITTED_REQUEST,
      status: 'needs_action',
      assignedStaff: [STAFF[1]],
    });
    renderView({}, CREATOR);

    expect(await screen.findByRole('heading', { name: 'TTA assignment' })).toBeVisible();
    expect(screen.getByText('Monica Geller, ECS')).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Review and submit' })).toBeNull();
  });

  it('does not offer a review to anyone but the reviewer', async () => {
    fetchMock.get(URL, SUBMITTED_REQUEST);
    renderView({}, CREATOR);

    await screen.findByRole('heading', { name: 'Notes summary' });
    expect(screen.queryByRole('heading', { name: 'Review and submit' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'TTA assignment' })).toBeNull();
    expect(screen.queryByLabelText(/choose review status/i)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit request' })).toBeNull();
  });

  it('does not offer a review once the request has been sent back', async () => {
    fetchMock.get(URL, { ...SUBMITTED_REQUEST, status: 'needs_action' });
    renderView({}, REVIEWER);

    await screen.findByRole('heading', { name: 'Notes summary' });
    expect(screen.queryByLabelText(/choose review status/i)).toBeNull();
  });

  it('leaves out the notes summary when the request has not been submitted', async () => {
    fetchMock.get(URL, { ...SUBMITTED_REQUEST, status: 'draft', submittedAt: null, notes: [] });
    renderView();

    await screen.findByRole('heading', { name: 'Goal and context' });
    expect(screen.queryByRole('heading', { name: 'Notes summary' })).toBeNull();
  });

  it('sends the user to the error page when the request cannot load', async () => {
    fetchMock.get(URL, 403);
    const history = renderView();

    await waitFor(() => {
      expect(history.location.pathname).toBe('/something-went-wrong/403');
    });
  });

  describe('as the approving COR', () => {
    const AWAITING_REQUEST = {
      ...SUBMITTED_REQUEST,
      status: 'awaiting_approval',
      reviewer: { ...REVIEWER, name: 'Monica Geller' },
      assignedStaff: [STAFF[1]],
      // the COR the reviewer sent it to, who is the only one who can approve it
      approvers: [{ id: 1, userId: COR.id, status: null, user: COR }],
      notes: [
        creatorSubmission(1, null),
        {
          id: 2,
          step: 'reviewer',
          action: 'sent_for_approval',
          note: 'Adding Chandler because you are out',
          createdAt: '2026-06-23T18:00:00.000Z',
          user: { id: 2, name: 'Monica Geller', fullName: 'Monica Geller, TTAC' },
        },
      ],
    };

    it('tells the COR no citations were available for a monitoring request without any', async () => {
      fetchMock.get(URL, { ...AWAITING_REQUEST, citations: [] });
      renderView({}, COR);

      await screen.findByRole('heading', { name: 'Goal and context' });
      expect(screen.getByText('Not available at the time of this request')).toBeVisible();
    });

    it('asks the COR to review the request, naming the reviewer', async () => {
      fetchMock.get(URL, AWAITING_REQUEST);
      renderView({}, COR);

      expect(await screen.findByRole('heading', { name: 'TTA Request summary' })).toBeVisible();
      expect(
        screen.getByText(
          /Monica Geller is asking for a review of this TTA request. Please view all information, then select an approval status./
        )
      ).toBeVisible();
    });

    it('shows the approval as pending from the COR it was sent to', async () => {
      fetchMock.get(URL, AWAITING_REQUEST);
      renderView({}, COR);

      expect(await screen.findByText('Approval status')).toBeVisible();
      expect(screen.getByText('Pending approval')).toBeVisible();
      expect(screen.getByText(/from Chandler Bing, COR/)).toBeVisible();
    });

    it('does not let a COR in the region approve a request sent to another COR', async () => {
      fetchMock.get(URL, {
        ...AWAITING_REQUEST,
        approvers: [
          {
            id: 1,
            userId: 30,
            status: null,
            user: { id: 30, name: 'Joey Tribiano', fullName: 'Joey Tribiano, COR' },
          },
        ],
      });
      renderView({}, COR);

      expect(await screen.findByRole('heading', { name: 'Goal and context' })).toBeVisible();
      expect(screen.queryByLabelText('Choose approval status')).not.toBeInTheDocument();
      expect(
        screen.queryByText(/is asking for a review of this TTA request/)
      ).not.toBeInTheDocument();
    });

    it('shows everything on the request read only, with its notes', async () => {
      fetchMock.get(URL, AWAITING_REQUEST);
      renderView({}, COR);

      await screen.findByRole('heading', { name: 'TTA Request summary' });
      expect(screen.getByRole('heading', { name: 'Who is the request for?' })).toBeVisible();
      expect(screen.getByRole('heading', { name: 'TTA assignment' })).toBeVisible();
      expect(screen.getByText('Monica Geller, ECS')).toBeVisible();
      expect(screen.getByRole('heading', { name: 'Review and submit' })).toBeVisible();
      expect(screen.getByRole('heading', { name: 'Notes summary' })).toBeVisible();
      expect(screen.getByText('Adding Chandler because you are out')).toBeVisible();
      // the COR can't change the request, nor what the reviewer decided
      expect(screen.queryByRole('button', { name: 'Edit request' })).toBeNull();
      expect(screen.queryByLabelText(/assign staff/i)).toBeNull();
      expect(screen.getByLabelText(/add cor notes/i)).toBeVisible();
    });

    it('requires an approval status', async () => {
      fetchMock.get(URL, AWAITING_REQUEST);
      fetchMock.put(APPROVE_URL, AWAITING_REQUEST);
      renderView({}, COR);

      userEvent.click(await screen.findByRole('button', { name: 'Submit' }));

      expect(await screen.findByText('Choose an approval status', INLINE_ERROR)).toBeVisible();
      expect(screen.getByTestId('form-error-summary')).toHaveTextContent(
        'Choose an approval status'
      );
      expect(fetchMock.called(APPROVE_URL)).toBe(false);
    });

    it('lets the COR send the request back to the reviewer', async () => {
      fetchMock.get(URL, AWAITING_REQUEST);
      fetchMock.put(APPROVE_URL, { ...AWAITING_REQUEST, status: 'submitted' });
      const history = renderView({}, COR);

      userEvent.selectOptions(
        await screen.findByLabelText(/choose approval status/i),
        'needs_action'
      );
      userEvent.type(screen.getByLabelText(/add cor notes/i), 'Assign a second specialist');
      userEvent.click(screen.getByRole('button', { name: 'Submit' }));

      await waitFor(() => expect(history.location.pathname).toBe('/tta-requests'));
      expect(JSON.parse(fetchMock.lastOptions(APPROVE_URL).body)).toEqual({
        status: 'needs_action',
        note: 'Assign a second specialist',
      });
      expect(history.location.state.message).toMatchObject({
        reportId: 14322,
        displayId: 'R14-REQ-14322',
        status: 'submitted',
        sentBackToReviewer: true,
      });
    });

    it('offers the COR needs action, approved and declined', async () => {
      fetchMock.get(URL, AWAITING_REQUEST);
      renderView({}, COR);

      const status = await screen.findByLabelText(/choose approval status/i);
      expect(
        within(status)
          .getAllByRole('option')
          .map((option) => option.textContent)
      ).toEqual(['- Select -', 'Needs action', 'Approved', 'Declined']);
    });

    it('asks the COR to confirm, then declines the request', async () => {
      fetchMock.get(URL, AWAITING_REQUEST);
      fetchMock.put(APPROVE_URL, { ...AWAITING_REQUEST, status: 'declined' });
      const history = renderView({}, COR);

      userEvent.selectOptions(await screen.findByLabelText(/choose approval status/i), 'declined');
      userEvent.type(screen.getByLabelText(/add cor notes/i), 'Out of scope');
      userEvent.click(screen.getByRole('button', { name: 'Submit' }));

      const modal = await screen.findByRole('dialog', {
        name: 'Are you sure you want to decline this request?',
      });
      expect(fetchMock.called(APPROVE_URL)).toBe(false);
      userEvent.click(within(modal).getByRole('button', { name: 'Decline' }));

      await waitFor(() => expect(history.location.pathname).toBe('/tta-requests'));
      expect(JSON.parse(fetchMock.lastOptions(APPROVE_URL).body)).toEqual({
        status: 'declined',
        note: 'Out of scope',
      });
      expect(history.location.state.message).toMatchObject({
        status: 'declined',
        sentBackToReviewer: false,
      });
    });

    it('resets the approval status when the COR cancels declining', async () => {
      fetchMock.get(URL, AWAITING_REQUEST);
      renderView({}, COR);

      const status = await screen.findByLabelText(/choose approval status/i);
      userEvent.selectOptions(status, 'declined');
      userEvent.click(screen.getByRole('button', { name: 'Submit' }));

      const modal = await screen.findByRole('dialog', {
        name: 'Are you sure you want to decline this request?',
      });
      userEvent.click(within(modal).getByRole('button', { name: 'Cancel' }));

      await waitFor(() => expect(status).toHaveValue(''));
      expect(fetchMock.called(APPROVE_URL)).toBe(false);
    });

    it('lets the COR approve the request', async () => {
      fetchMock.get(URL, AWAITING_REQUEST);
      fetchMock.put(APPROVE_URL, { ...AWAITING_REQUEST, status: 'approved' });
      const history = renderView({}, COR);

      userEvent.selectOptions(await screen.findByLabelText(/choose approval status/i), 'approved');
      userEvent.click(screen.getByRole('button', { name: 'Submit' }));

      await waitFor(() => expect(history.location.pathname).toBe('/tta-requests'));
      expect(JSON.parse(fetchMock.lastOptions(APPROVE_URL).body)).toEqual({
        status: 'approved',
        note: '',
      });
      expect(history.location.state.message).toMatchObject({
        status: 'approved',
        sentBackToReviewer: false,
      });
    });

    it('says so when the approval cannot be saved', async () => {
      fetchMock.get(URL, AWAITING_REQUEST);
      fetchMock.put(APPROVE_URL, 500);
      renderView({}, COR);

      userEvent.selectOptions(await screen.findByLabelText(/choose approval status/i), 'approved');
      userEvent.click(screen.getByRole('button', { name: 'Submit' }));

      expect(await screen.findByText(/error submitting your approval/i)).toBeVisible();
    });

    it('says why the server rejected the approval', async () => {
      fetchMock.get(URL, AWAITING_REQUEST);
      fetchMock.put(APPROVE_URL, {
        status: 400,
        body: { error: 'A request needs a goal before it can be approved' },
      });
      renderView({}, COR);

      userEvent.selectOptions(await screen.findByLabelText(/choose approval status/i), 'approved');
      userEvent.click(screen.getByRole('button', { name: 'Submit' }));

      expect(
        await screen.findByText('A request needs a goal before it can be approved')
      ).toBeVisible();
    });

    it('does not offer an approval to someone who is not a COR in the region', async () => {
      fetchMock.get(URL, AWAITING_REQUEST);
      renderView(
        {},
        { ...COR, permissions: [{ regionId: 1, scopeId: SCOPE_IDS.APPROVE_TTA_REQUESTS }] }
      );

      await screen.findByRole('heading', { name: 'Notes summary' });
      expect(screen.queryByLabelText(/choose approval status/i)).toBeNull();
    });

    it('does not offer an approval once the request has been approved', async () => {
      fetchMock.get(URL, { ...AWAITING_REQUEST, status: 'approved' });
      renderView({}, COR);

      await screen.findByRole('heading', { name: 'Notes summary' });
      expect(screen.queryByLabelText(/choose approval status/i)).toBeNull();
      // its date submitted is in the header, so the review that sent it to the COR is left out
      expect(screen.queryByRole('heading', { name: 'Review and submit' })).toBeNull();
    });
  });
});
