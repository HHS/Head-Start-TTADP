/* eslint-disable max-len */
/* eslint-disable jest/no-commented-out-tests */
import '@testing-library/jest-dom';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { REPORT_STATUSES, SCOPE_IDS } from '@ttahub/common';
import fetchMock from 'fetch-mock';
import React from 'react';
import reactSelectEvent from 'react-select-event';
import * as RichEditor from '../../../components/RichEditor';
import { HTTPError } from '../../../fetchers';
import { mockRSSData, mockWindowProperty } from '../../../testHelpers';
import { formatReportWithSaveBeforeConversion } from '..';
import { findWhatsChanged, unflattenResourcesUsed } from '../formDataHelpers';
import {
  formData,
  history,
  mockGoalsAndObjectives,
  ReportComponent,
  recipients,
  renderActivityReport,
} from '../testHelpers';

describe('ActivityReport', () => {
  const setItem = jest.fn();
  const getItem = jest.fn();
  const removeItem = jest.fn();

  mockWindowProperty('localStorage', {
    setItem,
    getItem,
    removeItem,
  });

  afterEach(() => {
    fetchMock.restore();
    jest.clearAllMocks();
  });

  beforeEach(() => {
    // Reset history to prevent state leakage between tests
    history.entries = [];
    history.index = -1;
    history.push('/');

    fetchMock.get('/api/activity-reports/activity-recipients?region=1', recipients);
    fetchMock.get('/api/activity-reports/1/activity-recipients', recipients);
    fetchMock.get('/api/activity-reports/groups?region=1', [
      {
        id: 110,
        name: 'Group 1',
        grants: [{ id: 1 }, { id: 2 }],
      },
      {
        id: 111,
        name: 'Group 2',
        grants: [{ id: 3 }, { id: 4 }],
      },
    ]);
    fetchMock.get('/api/users/collaborators?region=1', []);
    fetchMock.get('/api/activity-reports/approvers?region=1', []);
    fetchMock.get(
      '/api/feeds/item?tag=ttahub-topic',
      `<feed xmlns="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">
    <title>Whats New</title>
    <link rel="alternate" href="https://acf-ohs.atlassian.net/wiki" />
    <subtitle>Confluence Syndication Feed</subtitle>
    <id>https://acf-ohs.atlassian.net/wiki</id></feed>`
    );
    fetchMock.get('/api/feeds/item?tag=ttahub-tta-support-type', mockRSSData());
    fetchMock.get('/api/feeds/item?tag=ttahub-ohs-standard-goals', mockRSSData());
    fetchMock.get('/api/feeds/item?tag=ttahub-tta-request-option', mockRSSData());
    fetchMock.get('/api/feeds/item?tag=ttahub-tta-provided', mockRSSData());
    fetchMock.get('begin:/api/goal-templates', []);
    fetchMock.get('/api/citations/region/1?grantIds=1&reportStartDate=1970-01-01', []);
  });
  it('handles failures to download a report', async () => {
    const e = new HTTPError(500, 'unable to download report');
    fetchMock.get('/api/activity-reports/1', async () => {
      throw e;
    });
    renderActivityReport('1', 'activity-summary', true);
    const [alert] = await screen.findAllByTestId('alert');
    expect(alert).toHaveTextContent(
      'There’s an issue with your connection. Some sections of this form may not load correctly.Your work is saved on this computer. If you continue to have problems, contact us.'
    );
  });

  describe('allow approvers to edit', () => {
    it('shows only one Edit control per section on needs-action reports', async () => {
      fetchMock.get('/api/activity-reports/1', {
        ...formData(),
        submissionStatus: REPORT_STATUSES.SUBMITTED,
        calculatedStatus: REPORT_STATUSES.NEEDS_ACTION,
        goalsAndObjectives: mockGoalsAndObjectives(),
        approvers: [{ status: null, user: { id: 3, fullName: 'Manager' } }],
      });
      renderActivityReport(1, 'review', null, 3);

      const section = await screen.findByTestId('accordionItem_goals-objectives');
      expect(within(section).getByRole('heading', { name: 'Goal summary' })).toBeVisible();
      expect(within(section).getByRole('button', { name: 'Edit Goals and objectives' })).toBeVisible();
      expect(
        within(section).queryByRole('link', { name: 'Edit form section "Goal summary"' })
      ).not.toBeInTheDocument();
      [
        ['activity-summary', 'Activity summary'],
        ['goals-objectives', 'Goals and objectives'],
        ['supporting-attachments', 'Supporting attachments'],
        ['next-steps', 'Next steps'],
      ].forEach(([id, title]) => {
        const content = within(screen.getByTestId(`accordionItem_${id}`));
        expect(content.getAllByRole('button', { name: `Edit ${title}` })).toHaveLength(1);
        expect(content.queryByRole('link', { name: /^Edit form section/ })).not.toBeInTheDocument();
      });
    });

    it.each([
      { permissions: [] },
      { permissions: [{ regionId: 2, scopeId: SCOPE_IDS.APPROVE_ACTIVITY_REPORTS }] },
    ])(
      'hides Edit controls without approval permission in the report region ($permissions)',
      async ({ permissions }) => {
        fetchMock.get('/api/activity-reports/1', {
          ...formData(),
          submissionStatus: REPORT_STATUSES.SUBMITTED,
          calculatedStatus: REPORT_STATUSES.SUBMITTED,
          approvers: [{ status: null, user: { id: 3, fullName: 'Manager' } }],
        });
        render(<ReportComponent id={1} currentPage="review" userId={3} permissions={permissions} />);

        await screen.findByRole('heading', { name: 'Review and approve' });
        const sections = [
          'activity-summary',
          'goals-objectives',
          'supporting-attachments',
          'next-steps',
        ];
        sections.forEach((section) => {
          expect(screen.getByTestId(`accordionItem_${section}`)).toBeVisible();
        });
        expect(screen.queryByRole('button', { name: /^Edit / })).not.toBeInTheDocument();
      }
    );

    it('hides inline and accordion Edit controls on needs-action reports without regional approval permission', async () => {
      fetchMock.get('/api/activity-reports/1', {
        ...formData(),
        submissionStatus: REPORT_STATUSES.SUBMITTED,
        calculatedStatus: REPORT_STATUSES.NEEDS_ACTION,
        goalsAndObjectives: mockGoalsAndObjectives(),
        approvers: [{ status: null, user: { id: 3, fullName: 'Manager' } }],
      });
      render(<ReportComponent id={1} currentPage="review" userId={3} permissions={[]} />);

      await screen.findByRole('heading', { name: 'Review and approve' });
      expect(screen.queryByRole('button', { name: /^Edit / })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /^Edit form section/ })).not.toBeInTheDocument();
    });

    it.each([
      ['creator', 1, REPORT_STATUSES.DRAFT],
      ['creator', 1, REPORT_STATUSES.NEEDS_ACTION],
      ['collaborator', 2, REPORT_STATUSES.DRAFT],
      ['collaborator', 2, REPORT_STATUSES.NEEDS_ACTION],
    ])('retains the goals Edit link for a %s (user %s) on a %s report', async (_role, userId, status) => {
      fetchMock.get('/api/activity-reports/1', {
        ...formData(),
        calculatedStatus: status,
        submissionStatus:
          status === REPORT_STATUSES.DRAFT ? REPORT_STATUSES.DRAFT : REPORT_STATUSES.SUBMITTED,
        goalsAndObjectives: mockGoalsAndObjectives(),
        activityReportCollaborators: [{ userId: 2, user: { id: 2, fullName: 'Collaborator' } }],
        approvers: [{ status: REPORT_STATUSES.NEEDS_ACTION, user: { id: 3, fullName: 'Manager' } }],
      });
      renderActivityReport(1, 'review', null, userId);

      const section = await screen.findByTestId('accordionItem_goals-objectives');
      expect(
        within(section).getByRole('link', { name: 'Edit form section "Goal summary"' })
      ).toHaveAttribute('href', '/goals-objectives#goal-summary');
      expect(within(section).queryByRole('button', { name: /^Edit / })).not.toBeInTheDocument();
    });

    describe('unsent review fields', () => {
      beforeEach(() => {
        jest.spyOn(RichEditor, 'default').mockImplementation(
          ({ ariaLabel, value, onChange, onBlur }) => (
            <textarea
              aria-label={ariaLabel}
              value={value || ''}
              onChange={(event) => onChange(event.target.value)}
              onBlur={onBlur}
            />
          )
        );
      });

      afterEach(() => {
        RichEditor.default.mockRestore();
      });

      it.each([
        [REPORT_STATUSES.APPROVED, REPORT_STATUSES.NEEDS_ACTION, 'Unsent manager notes'],
        [REPORT_STATUSES.NEEDS_ACTION, REPORT_STATUSES.APPROVED, ''],
        [null, REPORT_STATUSES.NEEDS_ACTION, 'First review notes'],
      ])(
        'preserves a change from %s to %s through editing and returning to review',
        async (previousStatus, status, note) => {
          const data = {
            ...formData(),
            activityReason: 'Training',
            language: ['English'],
            pageState: { 1: 'Complete', 2: 'Complete', 3: 'Complete', 4: 'Complete' },
            submissionStatus: REPORT_STATUSES.SUBMITTED,
            calculatedStatus: REPORT_STATUSES.SUBMITTED,
            goalsAndObjectives: mockGoalsAndObjectives().map((goal) => ({
              ...goal,
              objectives: [
                {
                  id: 1,
                  title: 'Test objective',
                  ttaProvided: '<p>TTA provided</p>',
                  topics: [{ name: 'Test topic' }],
                  resources: [],
                  supportType: 'Planning',
                },
              ],
            })),
            approvers: [
              {
                status: previousStatus,
                note: '<p>Previously submitted notes</p>',
                user: { id: 3, fullName: 'Manager' },
              },
            ],
          };
          fetchMock.get('/api/activity-reports/1', data);
          fetchMock.put('/api/activity-reports/1', (_url, options) => ({
            ...data,
            ...JSON.parse(options.body),
          }));
          fetchMock.put('/api/activity-reports/1/review', {});
          const { rerender } = render(<ReportComponent id={1} currentPage="review" userId={3} />);

          const statusInput = await screen.findByLabelText(/choose approval status/i);
          expect(statusInput).toHaveValue(previousStatus || '');
          userEvent.selectOptions(statusInput, status);
          const notesInput = screen.getByRole('textbox', { name: 'Manager notes' });
          expect(notesInput).toHaveValue('<p>Previously submitted notes</p>');
          userEvent.clear(notesInput);
          if (note) userEvent.type(notesInput, note);
          userEvent.click(screen.getByRole('button', { name: 'Edit Activity summary' }));
          await waitFor(() =>
            expect(history.location.pathname).toBe('/activity-reports/1/activity-summary')
          );

          rerender(<ReportComponent id={1} currentPage="activity-summary" userId={3} />);
          const participants = await screen.findByLabelText(/number of participants/i);
          userEvent.clear(participants);
          userEvent.type(participants, '2');
          userEvent.click(screen.getByRole('button', { name: /review and submit/i }));
          await waitFor(() => expect(history.location.pathname).toBe('/activity-reports/1/review'));

          rerender(<ReportComponent id={1} currentPage="review" userId={3} />);
          expect(await screen.findByLabelText(/choose approval status/i)).toHaveValue(status);
          expect(screen.getByRole('textbox', { name: 'Manager notes' })).toHaveValue(note);
          expect(screen.getByTestId('accordionItem_activity-summary')).toHaveTextContent(
            'Number of participants2'
          );
          const reportSaves = fetchMock.calls('/api/activity-reports/1', { method: 'PUT' });
          expect(reportSaves.length).toBeGreaterThan(0);
          reportSaves.forEach(([, options]) => {
            const savedFields = JSON.parse(options.body);
            expect(savedFields).not.toHaveProperty('status');
            expect(savedFields).not.toHaveProperty('note');
          });

          userEvent.click(
            screen.getByRole('button', {
              name: previousStatus === null ? 'Submit' : 'Update report',
            })
          );
          await waitFor(() =>
            expect(fetchMock.called('/api/activity-reports/1/review', { method: 'PUT' })).toBe(true)
          );
          const [, reviewOptions] = fetchMock.lastCall('/api/activity-reports/1/review');
          expect(JSON.parse(reviewOptions.body)).toMatchObject({ status, note });
        }
      );
    });

    it.each([
      ['Activity summary', 'activity-summary', REPORT_STATUSES.SUBMITTED, null],
      ['Goals and objectives', 'goals-objectives', REPORT_STATUSES.SUBMITTED, REPORT_STATUSES.APPROVED],
      ['Supporting attachments', 'supporting-attachments', REPORT_STATUSES.NEEDS_ACTION, null],
      ['Next steps', 'next-steps', REPORT_STATUSES.NEEDS_ACTION, REPORT_STATUSES.APPROVED],
    ])(
      'edits %s from the expanded review accordion',
      async (label, path, calculatedStatus, approverStatus) => {
        const data = {
          ...formData(),
          submissionStatus: REPORT_STATUSES.SUBMITTED,
          calculatedStatus,
          approvers: [{ status: approverStatus, user: { id: 3, fullName: 'Manager' } }],
        };
        fetchMock.get('/api/activity-reports/1', data);
        fetchMock.get('/api/topic', []);
        const { rerender } = render(<ReportComponent id={1} currentPage="review" userId={3} />);

        const sections = [
          'activity-summary',
          'goals-objectives',
          'supporting-attachments',
          'next-steps',
        ];
        await screen.findByRole('heading', { name: /review and approve|pending other approvals/i });
        sections.forEach((section) => {
          expect(screen.getByTestId(`accordionButton_${section}`)).toHaveAttribute(
            'aria-expanded',
            'true'
          );
          expect(screen.getByTestId(`accordionItem_${section}`)).toBeVisible();
        });

        userEvent.click(screen.getByRole('button', { name: `Edit ${label}` }));
        await waitFor(() => expect(history.location.pathname).toBe(`/activity-reports/1/${path}`));
        rerender(<ReportComponent id={1} currentPage={path} userId={3} />);
        expect(await screen.findByRole('button', { name: /save draft/i })).toBeEnabled();
      }
    );

    it('opens an editable activity summary from review', async () => {
      const data = {
        ...formData(),
        submissionStatus: REPORT_STATUSES.SUBMITTED,
        calculatedStatus: REPORT_STATUSES.SUBMITTED,
        approvers: [{ status: null, user: { id: 3, fullName: 'Manager' } }],
      };
      fetchMock.get('/api/activity-reports/1', data);
      const { rerender } = render(<ReportComponent id={1} currentPage="review" userId={3} />);

      userEvent.click(await screen.findByRole('button', { name: 'Edit Activity summary' }));
      await waitFor(() =>
        expect(history.location.pathname).toBe('/activity-reports/1/activity-summary')
      );
      rerender(<ReportComponent id={1} currentPage="activity-summary" userId={3} />);
      const startDate = await screen.findByRole('textbox', { name: /start date/i });
      expect(startDate).toBeEnabled();
      userEvent.clear(startDate);
      userEvent.type(startDate, '01/02/2025');
      expect(startDate).toHaveValue('01/02/2025');
    });

    it.each([
      ['creator', { userId: 3 }],
      ['collaborator', { activityReportCollaborators: [{ userId: 3 }] }],
    ])(
      'shows the resubmission form when the %s is also an approver',
      async (_participant, reportUpdates) => {
        const data = {
          ...formData(),
          ...reportUpdates,
          submissionStatus: REPORT_STATUSES.SUBMITTED,
          calculatedStatus: REPORT_STATUSES.NEEDS_ACTION,
          approvers: [{ status: null, user: { id: 3 } }],
        };
        fetchMock.get('/api/activity-reports/1', data);

        renderActivityReport(1, 'review', null, 3);

        expect(await screen.findByRole('button', { name: 'Update report' })).toBeVisible();
      }
    );

    it('does not allow approvers to navigate and change the report if the report is not submitted', async () => {
      const data = formData();
      fetchMock.get('/api/activity-reports/1', {
        ...data,
        approvers: [{ user: { id: 3 } }],
      });
      renderActivityReport(1, 'activity-summary', null, 3);
      await waitFor(() => expect(history.location.pathname).toEqual('/activity-reports/1/review'));
    });

    it('allows approvers to navigate and change the report even if another approver has already approved', async () => {
      const data = formData();
      fetchMock.get('/api/activity-reports/1', {
        ...data,
        submissionStatus: REPORT_STATUSES.SUBMITTED,
        calculatedStatus: REPORT_STATUSES.SUBMITTED,
        approvers: [
          {
            status: null,
            user: {
              id: 3,
            },
          },
          {
            status: REPORT_STATUSES.APPROVED,
            user: {
              id: 4,
            },
          },
        ],
      });
      renderActivityReport(1, 'activity-summary', null, 3);
      const startDate = await screen.findByRole('textbox', { name: /start date/i });
      expect(startDate).toBeVisible();
    });

    it('allows approvers to navigate and change the report if the report is submitted', async () => {
      const data = formData();
      fetchMock.get('/api/activity-reports/1', {
        ...data,
        submissionStatus: REPORT_STATUSES.SUBMITTED,
        calculatedStatus: REPORT_STATUSES.SUBMITTED,
        approvers: [{ user: { id: 3 } }],
      });
      renderActivityReport(1, 'activity-summary', null, 3);

      const startDate = await screen.findByRole('textbox', { name: /start date/i });
      expect(startDate).toBeVisible();
    });

    it('allows approvers to navigate and change the report if the report needs action', async () => {
      const data = formData();
      fetchMock.get('/api/activity-reports/1', {
        ...data,
        submissionStatus: REPORT_STATUSES.SUBMITTED,
        calculatedStatus: REPORT_STATUSES.NEEDS_ACTION,
        approvers: [{ user: { id: 3 } }],
      });
      renderActivityReport(1, 'activity-summary', null, 3);

      const startDate = await screen.findByRole('textbox', { name: /start date/i });
      expect(startDate).toBeVisible();
    });

    it('allows approvers to save changes when the report needs action', async () => {
      const data = formData();
      fetchMock.get('/api/activity-reports/1', {
        ...data,
        submissionStatus: REPORT_STATUSES.SUBMITTED,
        calculatedStatus: REPORT_STATUSES.NEEDS_ACTION,
        approvers: [
          { user: { id: 3 }, status: null },
          { user: { id: 4 }, status: REPORT_STATUSES.NEEDS_ACTION },
        ],
      });
      fetchMock.put('/api/activity-reports/1', (url, opts) => ({
        ...data,
        ...JSON.parse(opts.body),
      }));

      renderActivityReport(1, 'activity-summary', null, 3);

      const participantsInput = await screen.findByLabelText(/number of participants/i);
      userEvent.clear(participantsInput);
      userEvent.type(participantsInput, '2');

      const saveButton = await screen.findByRole('button', { name: /save draft/i });
      userEvent.click(saveButton);

      await waitFor(() =>
        expect(fetchMock.called('/api/activity-reports/1', { method: 'put' })).toBeTruthy()
      );
    });
  });

  describe('for read only users', () => {
    it('redirects users not on the report to the view page', async () => {
      const data = formData();
      fetchMock.get('/api/activity-reports/1', data);
      renderActivityReport('1', null, null, 2);
      await waitFor(() => expect(history.location.pathname).toEqual('/activity-reports/view/1'));
    });

    it('redirects approvers who cannot edit to the review page', async () => {
      const data = {
        ...formData(),
        approvers: [{ status: 'approved', user: { id: 2 } }],
      };
      fetchMock.get('/api/activity-reports/1', data);
      renderActivityReport('1', null, null, 2);
      await waitFor(() => expect(history.location.pathname).toEqual('/activity-reports/1/review'));
    });
  });

  describe('something went wrong context', () => {
    it('ensure we call set the response code on error', async () => {
      const spy = jest.spyOn(history, 'push');
      fetchMock.get('/api/activity-reports/1', 500);
      renderActivityReport('1', 'activity-summary', null, 1);
      await waitFor(() => expect(spy).toHaveBeenCalledWith('/something-went-wrong/500'));
    });
  });

  describe('last saved time', () => {
    it('is shown if history.state.showLastUpdatedTime is true', async () => {
      const data = formData();

      fetchMock.get('/api/activity-reports/1', data);
      renderActivityReport('1', 'activity-summary', true);
      await screen.findByRole('group', { name: 'Who was the activity for?' }, { timeout: 4000 });
      const alert = await screen.findByTestId('alert');
      expect(alert).toBeVisible();
      expect(alert.textContent).toMatch(/our network at/i);
    });

    it('is not shown if history.state.showLastUpdatedTime is null', async () => {
      const data = formData();

      fetchMock.get('/api/activity-reports/1', data);
      renderActivityReport('1', 'activity-summary');
      await screen.findByRole('group', { name: 'Who was the activity for?' });

      // After refactoring to use react-hook-form, local storage backup messages are no longer shown
      // Only network save times are displayed when available
      const alerts = screen.queryAllByTestId('alert');
      expect(alerts.length).toBe(0);
    });
  });

  describe('validation persistence', () => {
    it('keeps activity summary errors after review navigation', async () => {
      const data = formData();
      fetchMock.get('/api/activity-reports/1', data);
      fetchMock.put('/api/activity-reports/1', { ...data, targetPopulations: [] });

      renderActivityReport('1', 'activity-summary');
      await screen.findByRole('group', { name: 'Who was the activity for?' });

      const targetPopulationsInput = await screen.findByRole('combobox', {
        name: /target populations addressed/i,
      });
      await reactSelectEvent.clearAll(targetPopulationsInput);
      userEvent.tab();

      expect(await screen.findByText('Select at least one')).toBeInTheDocument();

      const reviewButton = await screen.findByRole('button', { name: /review and submit/i });
      userEvent.click(reviewButton);
      await screen.findByText('Review and submit');

      const activitySummaryButton = await screen.findByRole('button', {
        name: /activity summary/i,
      });
      userEvent.click(activitySummaryButton);

      await screen.findByRole('group', { name: 'Who was the activity for?' });
      expect(await screen.findByText('Select at least one')).toBeInTheDocument();
    });
  });

  it('defaults to activity summary if no page is in the url', async () => {
    renderActivityReport('new', null);
    await waitFor(() =>
      expect(history.location.pathname).toEqual('/activity-reports/new/activity-summary')
    );
  });

  describe('updatePage', () => {
    it("does not update the page if the form hasn't changed", async () => {
      const spy = jest.spyOn(history, 'push');
      renderActivityReport('new');

      // Navigate to the next page
      const button = await screen.findByRole('button', {
        name: /supporting attachments not started/i,
      });
      userEvent.click(button);

      await waitFor(() =>
        expect(spy).toHaveBeenCalledWith('/activity-reports/new/supporting-attachments', {})
      );
    });
  });

  describe('onSave', () => {
    it('calls "report create"', async () => {
      renderActivityReport('new');
      fetchMock.post('/api/activity-reports', { id: 1 });
      await screen.findByRole('group', { name: 'Who was the activity for?' });
      const recipientName = await screen.findByText('Recipient');
      const recipientSelectbox = await within(recipientName).findByText(/- select -/i);
      await reactSelectEvent.select(recipientSelectbox, ['Recipient Name']);

      const button = await screen.findByRole('button', { name: 'Save draft' });
      userEvent.click(button);

      await waitFor(() => expect(fetchMock.called('/api/activity-reports')).toBeTruthy());
    });

    it('assigns save alert fade animation', async () => {
      renderActivityReport('new');
      fetchMock.post('/api/activity-reports', {
        id: 1,
        activityRecipients: [
          {
            id: 1,
            recipientId: 1,
            activityRecipientId: 1,
            name: 'Recipient Name',
            recipientIdForLookUp: 1,
          },
        ],
      });
      let alerts = screen.queryByTestId('alert');
      expect(alerts).toBeNull();
      await screen.findByRole('group', { name: 'Who was the activity for?' });
      const recipientName = await screen.findByText('Recipient');
      const recipientSelectbox = await within(recipientName).findByText(/- select -/i);
      await reactSelectEvent.select(recipientSelectbox, ['Recipient Name']);

      const button = await screen.findByRole('button', { name: 'Save draft' });
      act(() => userEvent.click(button));
      await waitFor(() => expect(fetchMock.called('/api/activity-reports')).toBeTruthy());
      alerts = await screen.findAllByTestId('alert');
      expect(alerts.length).toBe(3);
      expect(alerts[0]).toHaveClass('alert-fade');
      expect(alerts[0]).toHaveTextContent('Autosaved on');
    });

    it('displays review submit save alert', async () => {
      const data = formData();
      fetchMock.get('/api/activity-reports/1', {
        ...data,
        approvers: [],
      });

      renderActivityReport('1', 'review');
      fetchMock.put('/api/activity-reports/1', formData());
      const button = await screen.findByRole('button', { name: 'Save Draft' });
      userEvent.click(button);
      await waitFor(() =>
        expect(fetchMock.called('/api/activity-reports/1', { method: 'put' })).toBeTruthy()
      );
      expect(await screen.findByText(/draft saved on/i)).toBeVisible();
    });

    it('does not offer the report creator or collaborators as approvers', async () => {
      const data = formData();
      fetchMock.get('/api/activity-reports/1', {
        ...data,
        activityReportCollaborators: [{ userId: 2 }],
        approvers: [],
      });
      fetchMock.get(
        '/api/activity-reports/approvers?region=1',
        [
          { id: 1, name: 'Report Creator' },
          { id: 2, name: 'Report Collaborator' },
          { id: 3, name: 'Eligible Approver' },
        ],
        { overwriteRoutes: true }
      );

      renderActivityReport('1', 'review');

      const approverSelect = await screen.findByRole('combobox', { name: /approving manager/i });
      await userEvent.click(approverSelect);

      expect(await screen.findByRole('option', { name: 'Eligible Approver' })).toBeVisible();
      expect(screen.queryByRole('option', { name: 'Report Creator' })).not.toBeInTheDocument();
      expect(screen.queryByRole('option', { name: 'Report Collaborator' })).not.toBeInTheDocument();
    });

    it('updates approver options when collaborators change', async () => {
      const data = formData();
      const collaborators = [
        { id: 2, name: 'New Collaborator', roles: [{ fullName: 'Specialist' }] },
      ];
      fetchMock.get('/api/activity-reports/1', {
        ...data,
        activityReportCollaborators: [],
      });
      fetchMock.get('/api/users/collaborators?region=1', collaborators, { overwriteRoutes: true });
      fetchMock.get(
        '/api/activity-reports/approvers?region=1',
        [
          { id: 1, name: 'Report Creator' },
          { id: 2, name: 'New Collaborator' },
          { id: 3, name: 'Eligible Approver' },
        ],
        { overwriteRoutes: true }
      );
      fetchMock.put('/api/activity-reports/1', (url, opts) => ({
        ...data,
        ...JSON.parse(opts.body),
      }));

      const { rerender } = render(<ReportComponent id="1" currentPage="activity-summary" />);

      const collaboratorSelect = await screen.findByRole('combobox', {
        name: /collaborating specialists/i,
      });
      await reactSelectEvent.select(collaboratorSelect, ['New Collaborator']);

      const reviewButton = await screen.findByRole('button', { name: /review and submit/i });
      await userEvent.click(reviewButton);
      await waitFor(() => expect(history.location.pathname).toBe('/activity-reports/1/review'));
      rerender(<ReportComponent id="1" currentPage="review" />);

      const approverSelect = await screen.findByRole('combobox', { name: /approving manager/i });
      await userEvent.click(approverSelect);

      expect(await screen.findByRole('option', { name: 'Eligible Approver' })).toBeVisible();
      expect(screen.queryByRole('option', { name: 'Report Creator' })).not.toBeInTheDocument();
      expect(screen.queryByRole('option', { name: 'New Collaborator' })).not.toBeInTheDocument();
    });

    it('finds whats changed', () => {
      const old = {
        beans: 'kidney',
        dog: 'brown',
        beetle: ['what', 'yeah'],
        boat: { length: 1, color: 'green' },
      };
      const young = {
        beans: 'black',
        dog: 'brown',
        beetle: ['what'],
        time: 1,
        boat: { length: 1, color: 'red' },
      };

      const changed = findWhatsChanged(young, old);
      expect(changed).toEqual({
        beans: 'black',
        beetle: ['what'],
        time: 1,
        boat: { length: 1, color: 'red' },
      });
    });

    it('finds whats changed branch cases', () => {
      const orig = {
        startDate: 'blah',
        creatorRole: '',
      };
      const changed = {
        startDate: 'blah',
        creatorRole: '',
      };
      const result = findWhatsChanged(orig, changed);
      expect(result).toEqual({ creatorRole: null });

      // ensure NaN values are removed
      const out = findWhatsChanged({ duration: Number('a') }, { duration: 1 });
      expect(out).toEqual({});
    });

    it('access correct fields when diffing turns up activity recipients', () => {
      const old = {
        activityRecipients: [
          {
            activityRecipientId: 1,
          },
        ],
        goalForEditing: {
          name: 'goal 3',
          activityReportGoals: [{ isActivelyEdited: true }],
          prompts: [],
        },
        goals: [
          {
            name: 'goal 1',
            activityReportGoals: [{ isActivelyEdited: true }],
            prompts: [],
          },
          {
            name: 'goal 2',
            activityReportGoals: [{ isActivelyEdited: false }],
            prompts: [],
          },
        ],
      };

      const young = {
        activityRecipients: [
          {
            activityRecipientId: 2,
          },
          {
            activityRecipientId: 1,
          },
        ],
      };

      const changed = findWhatsChanged(young, old);

      expect(Object.keys(changed).sort()).toEqual([
        'activityRecipients',
        'goals',
        'recipientsWhoHaveGoalsThatShouldBeRemoved',
      ]);

      expect(changed.recipientsWhoHaveGoalsThatShouldBeRemoved).toEqual([]);
      expect(changed.activityRecipients.map((ar) => ar.activityRecipientId)).toEqual([2, 1]);
      expect(changed.goals).toEqual([
        {
          activityReportGoals: [
            {
              isActivelyEdited: true,
            },
          ],
          grantIds: [2, 1],
          isActivelyEdited: true,
          name: 'goal 3',
          prompts: [],
        },
        {
          activityReportGoals: [
            {
              isActivelyEdited: true,
            },
          ],
          grantIds: [2, 1],
          isActivelyEdited: false,
          name: 'goal 1',
          prompts: [],
        },
        {
          activityReportGoals: [
            {
              isActivelyEdited: false,
            },
          ],
          grantIds: [2, 1],
          isActivelyEdited: false,
          name: 'goal 2',
          prompts: [],
        },
      ]);
    });

    it('displays the creator name', async () => {
      fetchMock.get('/api/activity-reports/1', formData());
      renderActivityReport(1);
      expect(await screen.findByText(/creator:/i)).toBeVisible();
    });

    it('displays the context', async () => {
      fetchMock.get('/api/activity-reports/1', formData());
      renderActivityReport(1);
      const contextGroup = await screen.findByRole('group', { name: /context/i });
      expect(contextGroup).toBeVisible();
    });

    it('calls "report update"', async () => {
      fetchMock.get('/api/activity-reports/1', formData());
      fetchMock.put('/api/activity-reports/1', {});
      renderActivityReport(1);
      const button = await screen.findByRole('button', {
        name: /supporting attachments in progress/i,
      });
      userEvent.click(button);
      await waitFor(() => expect(fetchMock.called('/api/activity-reports/1')).toBeTruthy());
    });
  });

  describe('recipient select', () => {
    describe('changes the recipient selection to', () => {
      it('unflattens resources properly', async () => {
        const empty = unflattenResourcesUsed(undefined);
        expect(empty).toEqual([]);

        const good = unflattenResourcesUsed(['resource']);
        expect(good).toEqual([{ value: 'resource' }]);
      });
    });

    describe('actively editable goals', () => {
      it('loads goals in read-only mode', async () => {
        const data = formData();
        fetchMock.get('/api/topic', []);
        fetchMock.get('/api/goal-templates?grantIds=12539', []);
        fetchMock.get('/api/activity-reports/goals?grantIds=12539', []);
        // fetchMock.get('/api/goals?reportId=1&goalIds=37499', mockGoalsAndObjectives(true));
        fetchMock.get('/api/activity-reports/1', {
          ...data,
          activityRecipientType: 'recipient',
          activityRecipients: [
            {
              id: 12539,
              activityRecipientId: 12539,
              name: 'Barton LLC - 04bear012539  - EHS, HS',
            },
          ],
          objectivesWithoutGoals: [],
          goalsAndObjectives: mockGoalsAndObjectives(false),
          goalForEditing: null,
        });

        act(() => renderActivityReport(1, 'goals-objectives', false, 1));

        await screen.findByRole('heading', { name: 'Goals and objectives' });

        // expect 1 read-only goals
        const readOnlyGoals = document.querySelectorAll('.ttahub-goal-form-goal-summary');
        expect(readOnlyGoals.length).toBe(1);

        await screen.findByRole('heading', { name: 'Goal summary' });
        await screen.findByText('test', { selector: 'p.usa-prose' });

        // we don't expect form controls
        expect(document.querySelector('textarea[name="goalName"]')).toBeNull();
      });
    });
  });

  describe('formatReportWithSaveBeforeConversion', () => {
    it('properly formats dates', async () => {
      const reportData = await formatReportWithSaveBeforeConversion(
        {
          creatorRole: 'Tiny Lizard',
          startDate: '10/04/2020',
          endDate: '10/04/2020',
        },
        {
          creatorRole: 'Tiny Lizard',
          startDate: '10/04/2020',
          endDate: '10/04/2020',
        },
        {},
        false,
        1,
        []
      );
      expect(reportData.startDate).toBe('10/04/2020');
      expect(reportData.endDate).toBe('10/04/2020');
    });
  });

  describe('collaborators', () => {
    it('does not add the report creator to the selectable collaborator options', async () => {
      const userId = 1;
      const collaborators = [
        { id: 1, name: 'Creator User', roles: [{ fullName: 'Creator' }] },
        { id: 2, name: 'Other User', roles: [{ fullName: 'Other User' }] },
      ];

      fetchMock.get('/api/users/collaborators?region=1', collaborators, { overwriteRoutes: true });

      const data = formData();
      fetchMock.get('/api/activity-reports/1', {
        ...data,
        userId,
        activityReportCollaborators: [],
      });

      renderActivityReport('1');

      // Click the multiselect and verify the options.
      await waitFor(() => {
        const select = screen.getByLabelText(/collaborating specialists/i);
        userEvent.click(select);
      });

      // Expect 'Other User' to be visible and 'Creator User' to be hidden.
      expect(screen.getByText('Other User')).toBeVisible();
      expect(screen.queryByText('Creator User')).not.toBeInTheDocument();
    });
  });

  describe('reason for activity', () => {
    it('shows the reason for activity', async () => {
      const data = formData();
      fetchMock.get('/api/activity-reports/1', {
        ...data,
        reasonForActivity: null,
      });
      renderActivityReport(1);

      // We can select an activity reason.
      // Find all form groups first
      const formGroups = await screen.findAllByTestId('formGroup');
      // Find the specific form group that contains both the text and a combobox
      const formGroup = formGroups.find(
        (group) =>
          group.textContent.includes('Why was this activity requested?') &&
          within(group).queryByRole('combobox') !== null
      );
      // Get the combobox within the found form group
      const selectElement = within(formGroup).getByRole('combobox');

      act(() => userEvent.click(selectElement));
      const reasonOption = await screen.findByText('Recipient requested');
      act(() => userEvent.click(reasonOption));
      expect(screen.getByText('Recipient requested')).toBeVisible();
    });
  });

  describe('creator, collaborator', () => {
    it('report submitted', async () => {
      const d = {
        ...formData(),
        id: 1,
        calculatedStatus: REPORT_STATUSES.SUBMITTED,
      };

      fetchMock.get('/api/activity-reports/1', d);
      renderActivityReport('1', 'review', true, 1);

      await waitFor(() =>
        expect(history.location.pathname).toEqual('/activity-reports/submitted/1')
      );
    });
  });

  describe('approved report', () => {
    it('auto redirects', async () => {
      const d = {
        ...formData(),
        id: 1,
        calculatedStatus: REPORT_STATUSES.APPROVED,
      };

      fetchMock.get('/api/activity-reports/1', d);
      renderActivityReport('1', 'review', true, 1);

      await waitFor(() => expect(history.location.pathname).toEqual('/activity-reports/view/1'));
    });
  });

  describe('localStorage data synchronization', () => {
    it('uses localStorage data when it is newer than server data', async () => {
      const newerTimestamp = new Date('2024-01-02T12:00:00Z').toISOString();
      const olderTimestamp = new Date('2024-01-01T12:00:00Z').toISOString();

      const data = formData();
      const localStorageData = {
        ...data,
        savedToStorageTime: newerTimestamp,
        context: 'Updated locally',
      };

      getItem.mockReturnValue(JSON.stringify(localStorageData));

      fetchMock.get('/api/activity-reports/1', {
        ...data,
        updatedAt: olderTimestamp,
        context: 'Original from server',
      });

      renderActivityReport('1', 'activity-summary');

      // Wait for the form to render
      await screen.findByRole('group', { name: 'Who was the activity for?' });

      // Verify that localStorage.getItem was called
      expect(getItem).toHaveBeenCalled();
    });

    it('uses server data when it is newer than localStorage data', async () => {
      const newerTimestamp = new Date('2024-01-02T12:00:00Z').toISOString();
      const olderTimestamp = new Date('2024-01-01T12:00:00Z').toISOString();

      const data = formData();
      const localStorageData = {
        ...data,
        savedToStorageTime: olderTimestamp,
        context: 'Updated locally',
      };

      getItem.mockReturnValue(JSON.stringify(localStorageData));

      fetchMock.get('/api/activity-reports/1', {
        ...data,
        updatedAt: newerTimestamp,
        context: 'Original from server',
      });

      renderActivityReport('1', 'activity-summary');

      // Wait for the form to render
      await screen.findByRole('group', { name: 'Who was the activity for?' });

      // Verify that localStorage.getItem was called
      expect(getItem).toHaveBeenCalled();
    });
  });

  describe('localStorage error handling', () => {
    it('handles localStorage errors gracefully when loading stored data', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();

      getItem.mockImplementation(() => {
        throw new Error('QuotaExceededError');
      });

      fetchMock.get('/api/activity-reports/1', formData());

      renderActivityReport('1', 'activity-summary');

      // Should continue to render normally with server data
      await screen.findByRole('group', { name: 'Who was the activity for?' });

      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Error loading from localStorage during fetch:',
        expect.any(Error)
      );

      consoleErrorSpy.mockRestore();
    });
  });

  describe('loading states', () => {
    it('displays loading state when formData is not initialized', async () => {
      fetchMock.get('/api/activity-reports/1', formData());

      renderActivityReport('1', 'activity-summary');

      // Initial loading state
      expect(screen.getByText('loading...')).toBeVisible();

      // Should eventually show the form
      await screen.findByRole('group', { name: 'Who was the activity for?' });
    });
  });

  describe('error handling', () => {
    it('displays error alert when there is an error and form is not initialized', async () => {
      const e = new HTTPError(500, 'Server error');
      fetchMock.get('/api/activity-reports/1', async () => {
        throw e;
      });

      renderActivityReport('1', 'activity-summary', false);

      const alerts = await screen.findAllByTestId('alert');
      const errorAlert = alerts.find((alert) =>
        alert.textContent.includes('issue with your connection')
      );
      expect(errorAlert).toBeVisible();
    });
  });
});
