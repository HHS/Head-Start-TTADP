import { REPORT_STATUSES } from '@ttahub/common';
import Email from 'email-templates';
import { createTransport } from 'nodemailer';
import {
  DIGEST_SUBJECT_FREQ,
  EMAIL_ACTIONS,
  EMAIL_DIGEST_FREQ,
  USER_SETTINGS,
} from '../../constants';
import { auditLogger, logger } from '../../logger';
import db, {
  ActivityRecipient,
  ActivityReport,
  ActivityReportApprover,
  ActivityReportCollaborator,
  Grant,
  Recipient,
  User,
} from '../../models';
import { userSettingOverridesById, usersWithSetting } from '../../services/userSettings';
import { userById } from '../../services/users';
import { createGrant, createUser } from '../../testUtils';
import {
  approvedDigest,
  approverAssignedNotification,
  approverReportApprovedNotification,
  changesRequestedDigest,
  changesRequestedNotification,
  collaboratorAssignedNotification,
  collaboratorDigest,
  collaboratorReportSubmittedForReviewDigest,
  collaboratorReportSubmittedForReviewNotification,
  creatorReportSubmittedForReviewDigest,
  creatorReportSubmittedForReviewNotification,
  DIGEST_CONFIG,
  digestForSetting,
  filterAndDeduplicateEmails,
  frequencyToInterval,
  notificationQueue as notificationDigestQueueMock,
  notificationQueue as notificationQueueMock,
  notifyApproverAssigned,
  notifyApproverReportApproved,
  notifyChangesRequested,
  notifyCollaboratorAssigned,
  notifyCollaboratorReportSubmittedForReview,
  notifyCreatorReportSubmittedForReview,
  notifyDigest,
  notifyRecipientReportApproved,
  notifyReportApproved,
  onCompletedNotification,
  onFailedNotification,
  processNotificationQueue,
  programSpecialistRecipientReportApprovedNotification,
  recipientApprovedDigest,
  reportApprovedNotification,
  sendEmailVerificationRequestWithToken,
  sendTrainingReportNotification,
  submittedDigest,
  trCollaboratorAdded,
  trEventComplete,
  trOwnerAdded,
  trPocAdded,
  trSessionChangesRequested,
  trSessionChangesRequestedToCollaborators,
  trSessionChangesRequestedToPocs,
  trSessionCreated,
  trSessionResubmitted,
  trSessionSubmittedForApproval,
  trSessionSubmittedToCollaborators,
} from '.';

const { DAILY, WEEKLY, MONTHLY } = DIGEST_SUBJECT_FREQ;

const mockManager = {
  name: 'Mock Manager',
  email: 'mockManager@test.gov',
};
const mockApprover = {
  user: mockManager,
  note: 'You are awesome! Nice work!',
};
const mockAuthor = {
  name: 'Mock Author',
  email: 'mockAuthor@test.gov',
};
const mockCollaborator1 = {
  user: {
    name: 'Mock Collaborator1',
    email: 'mockCollaborator1@test.gov',
  },
};
const mockCollaborator2 = {
  user: {
    name: 'Mock Collaborator2',
    email: 'mockCollaborator2@test.gov',
  },
};
const mockNewCollaborator = {
  name: 'Mock New Collaborator',
  email: 'mockNewCollaborator@test.gov',
};

const mockUser = {
  id: 2115665161,
  homeRegionId: 1,
  name: 'user2115665161',
  hsesUsername: 'user2115665161',
  hsesUserId: 'user2115665161',
  role: ['Grants Specialist', 'Health Specialist'],
  lastLogin: new Date(),
};

const digestMockCollab = {
  id: 22161330,
  homeRegionId: 1,
  name: 'b',
  hsesUserId: 'b',
  hsesUsername: 'b',
  role: [],
};

const digestMockApprover = {
  id: 32161330,
  homeRegionId: 1,
  name: 'bu',
  hsesUserId: 'bu',
  hsesUsername: 'bu',
  role: [],
  lastLogin: new Date(),
};

const mockReport = {
  id: 1,
  displayId: 'mockReport-1',
  author: mockAuthor,
  activityReportCollaborators: [mockCollaborator1, mockCollaborator2],
  approvers: [mockApprover],
};

const mockProgramSpecialist = {
  id: 999,
  homeRegionId: 1,
  name: 'Mock Program Specialist',
  email: 'james@bond.com',
};

const mockRecipient = {
  id: 999,
  name: 'ABC Recipient',
};

const reportObject = {
  activityRecipientType: 'recipient',
  submissionStatus: REPORT_STATUSES.DRAFT,
  userId: mockUser.id,
  regionId: 1,
  lastUpdatedById: mockUser.id,
  version: 2,
};

const submittedReport = {
  ...reportObject,
  activityRecipients: [{ grantId: 1 }],
  submissionStatus: REPORT_STATUSES.SUBMITTED,
  numberOfParticipants: 1,
  deliveryMethod: 'method',
  duration: 0,
  endDate: '2020-09-01T12:00:00Z',
  startDate: '2020-09-01T12:00:00Z',
  requester: 'requester',
  targetPopulations: ['pop'],
  reason: ['reason'],
  participants: ['participants'],
  topics: ['topics'],
  ttaType: ['type'],
};

jest.mock('../../services/userSettings', () => ({
  usersWithSetting: jest
    .fn()
    .mockImplementation(() => Promise.resolve([{ id: digestMockCollab.id }])),
  // eslint-disable-next-line max-len
  userSettingOverridesById: jest
    .fn()
    .mockImplementation(() => Promise.resolve([{ id: digestMockCollab.id }])),
}));

jest.mock('../../services/users', () => ({
  userById: jest.fn().mockImplementation(() => Promise.resolve(mockUser)),
}));

jest.mock('../../logger');

const reportPath = `${process.env.TTA_SMART_HUB_URI}/activity-reports/${mockReport.id}`;

const jsonTransport = createTransport({ jsonTransport: true });

const oldEnv = process.env;
process.env.FROM_EMAIL_ADDRESS = 'fake@test.gov';

jest.mock('bull');

describe('mailer tests', () => {
  afterAll(async () => {
    process.env = oldEnv;
    await db.sequelize.close();
    jest.clearAllMocks();
  });

  describe('onCompletedNotification', () => {
    afterEach(() => {
      logger.info.mockClear();
    });

    it('logs if result is null, single report', () => {
      onCompletedNotification(
        {
          data: {
            report: mockReport,
          },
          name: EMAIL_ACTIONS.APPROVED,
        },
        null
      );

      expect(logger.info).toHaveBeenCalledWith(
        `Did not send ${EMAIL_ACTIONS.APPROVED} notification for ${mockReport.displayId} preferences are not set or marked as "no-send"`
      );
    });

    it('logs if result is null, single report, no display id', () => {
      onCompletedNotification(
        {
          data: {
            report: {
              ...mockReport,
              displayId: null,
            },
          },
          name: EMAIL_ACTIONS.APPROVED,
        },
        null
      );

      expect(logger.info).toHaveBeenCalledWith(
        `Did not send ${EMAIL_ACTIONS.APPROVED} notification for [object Object] preferences are not set or marked as "no-send"`
      );
    });
    it('logs if result is good, single report', () => {
      onCompletedNotification(
        {
          data: {
            report: mockReport,
          },
          name: EMAIL_ACTIONS.APPROVED,
        },
        { notNull: true }
      );

      expect(logger.info).toHaveBeenCalledWith(
        'Successfully sent reportApproved notification for mockReport-1'
      );
    });

    it('logs if result is good, single report, no display id', () => {
      onCompletedNotification(
        {
          data: {
            report: {
              ...mockReport,
              displayId: null,
            },
          },
          name: EMAIL_ACTIONS.APPROVED,
        },
        { notNull: true }
      );

      expect(logger.info).toHaveBeenCalledWith(
        'Successfully sent reportApproved notification for [object Object]'
      );
    });

    it('logs if result is good, reports exists but is not array, no display id', () => {
      onCompletedNotification(
        {
          data: {
            report: {
              ...mockReport,
              displayId: null,
            },
            reports: 'Reports!',
          },
          name: EMAIL_ACTIONS.APPROVED,
        },
        { notNull: true }
      );

      expect(logger.info).toHaveBeenCalledWith(
        'Successfully sent reportApproved notification for [object Object]'
      );
    });
    it('logs if result is good, many reports', () => {
      onCompletedNotification(
        {
          data: {
            reports: [mockReport],
          },
          name: EMAIL_ACTIONS.APPROVED,
        },
        { notNull: true }
      );

      expect(logger.info).toHaveBeenCalledWith(
        'Successfully sent reportApproved notification for mockReport-1'
      );
    });
    it('log if result is null, many reports', () => {
      onCompletedNotification(
        {
          data: {
            reports: [mockReport],
          },
          name: EMAIL_ACTIONS.APPROVED,
        },
        null
      );

      expect(logger.info).toHaveBeenCalledWith(
        'Did not send reportApproved notification for mockReport-1 preferences are not set or marked as "no-send"'
      );
    });
  });

  describe('onFailedNotification', () => {
    afterEach(() => {
      logger.info.mockClear();
    });

    it('if multiple reports fail we log each', () => {
      onFailedNotification(
        {
          data: {
            reports: [mockReport, { ...mockReport, displayId: 'mockReport-2' }],
          },
          name: EMAIL_ACTIONS.APPROVED,
        },
        new Error('Error!')
      );

      expect(auditLogger.error).toHaveBeenCalledWith(
        'job reportApproved failed for report mockReport-1 with error Error: Error!'
      );
      expect(auditLogger.error).toHaveBeenCalledWith(
        'job reportApproved failed for report mockReport-2 with error Error: Error!'
      );
    });

    it('if single report fails without a report object we log an error with unknown', () => {
      onFailedNotification(
        {
          data: {
            reports: null,
            report: {
              author: {
                email: 'sampleauthoremail@test.com',
              },
            },
          },
          name: EMAIL_ACTIONS.APPROVED,
        },
        new Error('Error!')
      );

      expect(auditLogger.error).toHaveBeenCalledWith(
        'job reportApproved failed for report unknown with error Error: Error!'
      );
    });

    it('if single report fails we log an error', () => {
      onFailedNotification(
        {
          data: {
            reports: null,
            report: mockReport,
          },
          name: EMAIL_ACTIONS.APPROVED,
        },
        new Error('Error!')
      );

      expect(auditLogger.error).toHaveBeenCalledWith(
        'job reportApproved failed for report mockReport-1 with error Error: Error!'
      );
    });
  });

  describe('Changes requested by manager', () => {
    it('Tests that separate emails are sent to author, collaborators, and approvers', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const [authorEmail, collabEmail, approverEmail] = await notifyChangesRequested(
        {
          data: {
            report: mockReport,
            approver: mockApprover,
            authorWithSetting: mockReport.author,
            collabsWithSettings: [mockCollaborator1, mockCollaborator2],
            approversWithSettings: [mockApprover],
          },
        },
        jsonTransport
      );

      // Author gets the "make changes and resubmit" template.
      expect(authorEmail.envelope.from).toBe(process.env.FROM_EMAIL_ADDRESS);
      expect(authorEmail.envelope.to).toStrictEqual([mockAuthor.email]);
      const authorMessage = JSON.parse(authorEmail.message);
      expect(authorMessage.subject).toBe(
        `Activity Report ${mockReport.displayId}: Changes requested`
      );
      expect(authorMessage.text).toContain(
        `${mockManager.name} requested changes to report ${mockReport.displayId}.`
      );
      expect(authorMessage.text).toContain('Make changes and resubmit this report');
      expect(authorMessage.text).not.toContain('on which you are a collaborator');
      expect(authorMessage.text).toContain(mockApprover.note);
      expect(authorMessage.text).toContain(reportPath);

      // Collaborators get the collaborator-specific template.
      expect(collabEmail.envelope.to).toStrictEqual([
        mockCollaborator1.user.email,
        mockCollaborator2.user.email,
      ]);
      const collabMessage = JSON.parse(collabEmail.message);
      expect(collabMessage.subject).toBe(
        `Activity Report ${mockReport.displayId}: Changes requested`
      );
      expect(collabMessage.text).toContain(
        `${mockManager.name} requested changes to report ${mockReport.displayId}, on which you are a collaborator.`
      );
      expect(collabMessage.text).toContain('Make changes and resubmit this report');
      expect(collabMessage.text).toContain(mockApprover.note);
      expect(collabMessage.text).toContain(reportPath);

      // Approvers get the separate "approve this report" template.
      expect(approverEmail.envelope.to).toStrictEqual([mockApprover.user.email]);
      const approverMessage = JSON.parse(approverEmail.message);
      expect(approverMessage.subject).toBe(
        `Activity Report ${mockReport.displayId}: Changes requested by ${mockManager.name}`
      );
      expect(approverMessage.text).toContain(
        `${mockManager.name} requested changes to report ${mockReport.displayId}.`
      );
      expect(approverMessage.text).toContain('Access this report in the TTA Hub');
      expect(approverMessage.text).toContain(mockApprover.note);
      expect(approverMessage.text).toContain(reportPath);
    });
    it('Tests that an email is not sent if no recipients', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const [authorEmail, collabEmail, approverEmail] = await notifyChangesRequested(
        {
          data: {
            report: mockReport,
            approver: mockApprover,
            authorWithSetting: null,
            collabsWithSettings: [],
            approversWithSettings: [],
          },
        },
        jsonTransport
      );
      expect(authorEmail).toBe(null);
      expect(collabEmail).toBe(null);
      expect(approverEmail).toBe(null);
    });
    it('Tests that an email is sent only to collaborators when there is no author or approver', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const [authorEmail, collabEmail, approverEmail] = await notifyChangesRequested(
        {
          data: {
            report: mockReport,
            approver: mockApprover,
            authorWithSetting: null,
            collabsWithSettings: [mockCollaborator1],
            approversWithSettings: [],
          },
        },
        jsonTransport
      );

      expect(authorEmail).toBe(null);
      expect(approverEmail).toBe(null);
      expect(collabEmail.envelope.to).toStrictEqual([mockCollaborator1.user.email]);
      const collabMessage = JSON.parse(collabEmail.message);
      expect(collabMessage.text).toContain('on which you are a collaborator');
    });
    it('Tests that an email is sent to approvers if no author or collaborators are recipients', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const [authorEmail, collabEmail, approverEmail] = await notifyChangesRequested(
        {
          data: {
            report: mockReport,
            approver: mockApprover,
            authorWithSetting: null,
            collabsWithSettings: [],
            approversWithSettings: [mockApprover],
          },
        },
        jsonTransport
      );

      expect(authorEmail).toBe(null);
      expect(collabEmail).toBe(null);
      expect(approverEmail.envelope.to).toStrictEqual([mockApprover.user.email]);
    });
    it('Tests that emails are not sent without SEND_NOTIFICATIONS', async () => {
      process.env.SEND_NOTIFICATIONS = 'false';
      const email = await notifyChangesRequested(
        {
          data: { report: mockReport },
        },
        jsonTransport
      );
      expect(email).toBeNull();
    });
  });

  describe('Report Approved', () => {
    it.each([
      ['for your approval', 'the approver (TR-3b)', true],
      ['for approval', 'collaborators (TR-3d)', undefined],
    ])('renders the session submitted email "%s" for %s', async (wording, _, isApprover) => {
      process.env.SEND_NOTIFICATIONS = 'true';
      process.env.CI = '';
      const email = await sendTrainingReportNotification(
        {
          data: {
            emailTo: [mockNewCollaborator.email],
            templatePath: 'tr_session_submitted',
            isApprover,
            displayId: 'R01-TR-25-2345',
            eventName: 'Health Webinar',
            sessionName: 'Day 1',
            reportPath: '/training-report/view/R01-TR-25-2345',
            report: { displayId: 'R01-TR-25-2345' },
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe('Training Report R01-TR-25-2345: Day 1 submitted for approval.');
      expect(message.text).toContain(`A Training Report session was submitted ${wording}.`);
      expect(message.text).toContain(
        'Event: Health Webinar\nEvent ID: R01-TR-25-2345\nSession: Day 1'
      );
    });
    it.each([
      ['for your approval', 'the approver (TR-5b)', true],
      ['for approval', 'everyone else (TR-5d, TR-6d)', false],
    ])('renders the session resubmitted email "%s" for %s', async (wording, _, isApprover) => {
      process.env.SEND_NOTIFICATIONS = 'true';
      process.env.CI = '';
      const email = await sendTrainingReportNotification(
        {
          data: {
            emailTo: [mockNewCollaborator.email],
            templatePath: 'tr_session_resubmitted',
            isApprover,
            displayId: 'R01-TR-25-2345',
            eventName: 'Health Webinar',
            sessionName: 'Q&A day',
            reportPath: '/training-report/view/R01-TR-25-2345',
            report: { displayId: 'R01-TR-25-2345' },
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(
        'Revised Training Report R01-TR-25-2345: Q&A day submitted for approval.'
      );
      expect(message.text).toContain(`A revised Training Report session was submitted ${wording}.`);
      expect(message.text).toContain(
        'Event: Health Webinar\nEvent ID: R01-TR-25-2345\nSession: Q&A day'
      );
      expect(message.text).toContain('Access this report in the TTA Hub.');
    });
    it('Tests that an email is sent', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyReportApproved(
        {
          data: {
            report: mockReport,
            authorWithSetting: mockReport.author,
            collabsWithSettings: [mockCollaborator1, mockCollaborator2],
            approverName: 'Approver McApproverface',
          },
        },
        jsonTransport
      );
      expect(email.envelope.from).toBe(process.env.FROM_EMAIL_ADDRESS);
      expect(email.envelope.to).toStrictEqual([
        mockAuthor.email,
        mockCollaborator1.user.email,
        mockCollaborator2.user.email,
      ]);
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(`Activity Report ${mockReport.displayId}: Approved`);
      expect(message.text).toContain(
        `Activity Report ${mockReport.displayId} has been approved by Approver McApproverface.`
      );
      expect(message.text).toContain(reportPath);
    });
    it('Tests that the body omits the approver name when it is absent', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyReportApproved(
        {
          data: {
            report: mockReport,
            authorWithSetting: mockReport.author,
            collabsWithSettings: [mockCollaborator1],
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.text).toContain(`Activity Report ${mockReport.displayId} has been approved.`);
      expect(message.text).not.toContain('approved by');
    });
    it('Tests that an email is not sent if no recipients', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyReportApproved(
        {
          data: {
            report: mockReport,
            authorWithSetting: null,
            collabsWithSettings: [],
          },
        },
        jsonTransport
      );
      expect(email).toBe(null);
    });
    it('Tests that emails are not sent without SEND_NOTIFICATIONS', async () => {
      process.env.SEND_NOTIFICATIONS = 'false';
      const email = await notifyReportApproved(
        {
          data: { report: mockReport },
        },
        jsonTransport
      );
      expect(email).toBeNull();
    });
  });

  describe('Approver Report Approved', () => {
    it('Tests that an email is sent to the other approvers naming the approver', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyApproverReportApproved(
        {
          data: {
            report: mockReport,
            approversWithSettings: [mockApprover, mockCollaborator1],
            approverName: 'Approver McApproverface',
          },
        },
        jsonTransport
      );
      expect(email.envelope.from).toBe(process.env.FROM_EMAIL_ADDRESS);
      expect(email.envelope.to).toStrictEqual([
        mockApprover.user.email,
        mockCollaborator1.user.email,
      ]);
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(
        `Activity Report ${mockReport.displayId}: Approved by Approver McApproverface`
      );
      expect(message.text).toContain(
        `Activity Report ${mockReport.displayId} has been approved by Approver McApproverface.`
      );
      expect(message.text).toContain('Access this report in the TTA Hub.');
      expect(message.text).toContain(reportPath);
    });
    it('Tests that an email is not sent if there are no approver recipients', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyApproverReportApproved(
        {
          data: {
            report: mockReport,
            approversWithSettings: [],
            approverName: 'Approver McApproverface',
          },
        },
        jsonTransport
      );
      expect(email).toBe(null);
    });
    it('Tests that emails are not sent without SEND_NOTIFICATIONS', async () => {
      process.env.SEND_NOTIFICATIONS = 'false';
      const email = await notifyApproverReportApproved(
        {
          data: { report: mockReport },
        },
        jsonTransport
      );
      expect(email).toBeNull();
    });
  });

  describe('Program Specialists: Recipient Report Approved', () => {
    it('Tests that an email is sent', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyRecipientReportApproved(
        {
          data: {
            report: mockReport,
            programSpecialists: [mockProgramSpecialist],
            recipients: [mockRecipient],
          },
        },
        jsonTransport
      );
      expect(email.envelope.from).toBe(process.env.FROM_EMAIL_ADDRESS);
      expect(email.envelope.to).toStrictEqual([mockProgramSpecialist.email]);
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(`Activity Report ${mockReport.displayId}: Approved`);
      expect(message.text).toContain(
        'An Activity Report for one of your recipients has been approved.'
      );
      expect(message.text).toContain('Access this report in the TTA Hub.');
      expect(message.text).toContain(reportPath);
    });
    it('Tests that an email is not sent if no program specialists/recipients', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyRecipientReportApproved(
        {
          data: {
            report: mockReport,
            programSpecialists: [],
            recipients: [mockRecipient],
          },
        },
        jsonTransport
      );
      expect(email).toBe(null);
    });
    it('Tests that emails are not sent without SEND_NOTIFICATIONS', async () => {
      process.env.SEND_NOTIFICATIONS = 'false';
      const email = await notifyRecipientReportApproved(
        {
          data: {
            report: mockReport,
            programSpecialists: [mockProgramSpecialist],
            recipients: [mockRecipient],
          },
        },
        jsonTransport
      );
      expect(email).toBeNull();
    });
  });

  describe('Manager Approval Requested', () => {
    it('Tests that an email is sent', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyApproverAssigned(
        {
          data: { report: mockReport, newApprover: mockApprover },
        },
        jsonTransport
      );
      expect(email.envelope.from).toBe(process.env.FROM_EMAIL_ADDRESS);
      expect(email.envelope.to).toStrictEqual([mockManager.email]);
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(
        `Activity Report ${mockReport.displayId}: Submitted for approval`
      );
      expect(message.text).toContain(
        `Activity Report ${mockReport.displayId} has been submitted for your approval.`
      );
      expect(message.text).toContain(reportPath);
    });
    it('uses Revised wording for resubmissions', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyApproverAssigned(
        {
          data: { report: mockReport, newApprover: mockApprover, isResubmission: true },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(
        `Revised Activity Report ${mockReport.displayId}: Submitted for approval`
      );
      expect(message.text).toContain(
        `Revised Activity Report ${mockReport.displayId} has been submitted for your approval.`
      );
    });
    it('Tests that emails are not sent without SEND_NOTIFICATIONS', async () => {
      process.env.SEND_NOTIFICATIONS = 'false';
      const email = await notifyApproverAssigned(
        {
          data: { report: mockReport },
        },
        jsonTransport
      );
      expect(email).toBeNull();
    });

    it('Returns null if there are no toEmails', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyApproverAssigned(
        {
          data: { report: mockReport, newApprover: { user: { email: null } } },
        },
        jsonTransport
      );
      expect(email).toBeNull();
    });
  });

  describe('Add Collaborators', () => {
    it('Tests that an email is sent', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyCollaboratorAssigned(
        {
          data: { report: mockReport, newCollaborator: mockNewCollaborator },
        },
        jsonTransport
      );
      expect(email.envelope.from).toBe(process.env.FROM_EMAIL_ADDRESS);
      expect(email.envelope.to).toStrictEqual([mockNewCollaborator.email]);
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(
        `Activity Report ${mockReport.displayId}: Added as collaborator`
      );
      expect(message.text).toContain(
        `You have been added as a collaborator on Activity Report ${mockReport.displayId}.`
      );
      expect(message.text).toContain(reportPath);
    });
    it('Tests that emails are not sent without SEND_NOTIFICATIONS', async () => {
      process.env.SEND_NOTIFICATIONS = 'false';
      const email = await notifyCollaboratorAssigned(
        {
          data: { report: mockReport, newCollaborator: mockCollaborator1 },
        },
        jsonTransport
      );
      expect(email).toBeNull();
    });

    it('Returns null if there are no toEmails', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyCollaboratorAssigned(
        {
          data: { report: mockReport, newCollaborator: { user: { email: null } } },
        },
        jsonTransport
      );
      expect(email).toBeNull();
    });
  });

  describe('Collaborator: Report submitted for approval', () => {
    it('Tests that an email is sent', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyCollaboratorReportSubmittedForReview(
        {
          data: { report: mockReport, collaborator: mockNewCollaborator },
        },
        jsonTransport
      );
      expect(email.envelope.from).toBe(process.env.FROM_EMAIL_ADDRESS);
      expect(email.envelope.to).toStrictEqual([mockNewCollaborator.email]);
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(
        `Activity Report ${mockReport.displayId}: Submitted for approval`
      );
      expect(message.text).toContain(
        `Activity Report ${mockReport.displayId}, on which you are a collaborator, has been submitted for approval.`
      );
      expect(message.text).toContain(reportPath);
    });

    it('uses Revised wording for resubmissions', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyCollaboratorReportSubmittedForReview(
        {
          data: {
            report: mockReport,
            collaborator: mockNewCollaborator,
            isResubmission: true,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(
        `Revised Activity Report ${mockReport.displayId}: Submitted for approval`
      );
      expect(message.text).toContain(
        `Revised Activity Report ${mockReport.displayId}, on which you are a collaborator, has been submitted for approval.`
      );
    });

    it('Tests that emails are not sent without SEND_NOTIFICATIONS', async () => {
      process.env.SEND_NOTIFICATIONS = 'false';
      const email = await notifyCollaboratorReportSubmittedForReview(
        {
          data: { report: mockReport, collaborator: mockNewCollaborator },
        },
        jsonTransport
      );
      expect(email).toBeNull();
    });

    it('Returns null if there are no toEmails', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyCollaboratorReportSubmittedForReview(
        {
          data: { report: mockReport, collaborator: { email: null } },
        },
        jsonTransport
      );
      expect(email).toBeNull();
    });

    it('enqueues one job per collaborator', () => {
      jest.spyOn(notificationQueueMock, 'add');
      const collaborators = [
        { user: { email: 'collab1@test.gov' }, userId: 10 },
        { user: { email: 'collab2@test.gov' }, userId: 11 },
      ];
      collaboratorReportSubmittedForReviewNotification(mockReport, collaborators);
      expect(notificationQueueMock.add).toHaveBeenCalledTimes(2);
      expect(notificationQueueMock.add).toHaveBeenCalledWith(
        EMAIL_ACTIONS.COLLABORATOR_REPORT_SUBMITTED_FOR_REVIEW,
        expect.objectContaining({
          report: mockReport,
          collaborator: collaborators[0].user,
          isResubmission: false,
        })
      );
      expect(notificationQueueMock.add).toHaveBeenCalledWith(
        EMAIL_ACTIONS.COLLABORATOR_REPORT_SUBMITTED_FOR_REVIEW,
        expect.objectContaining({
          report: mockReport,
          collaborator: collaborators[1].user,
          isResubmission: false,
        })
      );
    });

    it('enqueues collaborator jobs with the resubmission flag', () => {
      jest.spyOn(notificationQueueMock, 'add').mockClear();
      const collaborators = [{ user: { email: 'collab1@test.gov' }, userId: 10 }];
      collaboratorReportSubmittedForReviewNotification(mockReport, collaborators, true);
      expect(notificationQueueMock.add).toHaveBeenCalledWith(
        EMAIL_ACTIONS.COLLABORATOR_REPORT_SUBMITTED_FOR_REVIEW,
        expect.objectContaining({
          report: mockReport,
          collaborator: collaborators[0].user,
          isResubmission: true,
        })
      );
    });
  });

  describe('Creator: Report submitted for approval', () => {
    it('Tests that an email is sent', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyCreatorReportSubmittedForReview(
        {
          data: { report: mockReport, creator: mockAuthor },
        },
        jsonTransport
      );
      expect(email.envelope.from).toBe(process.env.FROM_EMAIL_ADDRESS);
      expect(email.envelope.to).toStrictEqual([mockAuthor.email]);
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(
        `Activity Report ${mockReport.displayId}: Submitted for approval`
      );
      expect(message.text).toContain(
        `Activity Report ${mockReport.displayId}, which you created, has been submitted for approval.`
      );
      expect(message.text).toContain(reportPath);
    });

    it('uses Revised wording for resubmissions', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyCreatorReportSubmittedForReview(
        {
          data: { report: mockReport, creator: mockAuthor, isResubmission: true },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(
        `Revised Activity Report ${mockReport.displayId}: Submitted for approval`
      );
      expect(message.text).toContain(
        `Revised Activity Report ${mockReport.displayId}, which you created, has been submitted for approval.`
      );
    });

    it('Tests that emails are not sent without SEND_NOTIFICATIONS', async () => {
      process.env.SEND_NOTIFICATIONS = 'false';
      const email = await notifyCreatorReportSubmittedForReview(
        {
          data: { report: mockReport, creator: mockAuthor },
        },
        jsonTransport
      );
      expect(email).toBeNull();
    });

    it('Returns null if there are no toEmails', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyCreatorReportSubmittedForReview(
        {
          data: { report: mockReport, creator: { email: null } },
        },
        jsonTransport
      );
      expect(email).toBeNull();
    });

    it('enqueues one job for the creator', () => {
      jest.spyOn(notificationQueueMock, 'add').mockClear();
      creatorReportSubmittedForReviewNotification(mockReport, mockAuthor);
      expect(notificationQueueMock.add).toHaveBeenCalledTimes(1);
      expect(notificationQueueMock.add).toHaveBeenCalledWith(
        EMAIL_ACTIONS.CREATOR_REPORT_SUBMITTED_FOR_REVIEW,
        expect.objectContaining({ report: mockReport, creator: mockAuthor, isResubmission: false })
      );
    });

    it('enqueues the creator job with the resubmission flag', () => {
      jest.spyOn(notificationQueueMock, 'add').mockClear();
      creatorReportSubmittedForReviewNotification(mockReport, mockAuthor, true);
      expect(notificationQueueMock.add).toHaveBeenCalledWith(
        EMAIL_ACTIONS.CREATOR_REPORT_SUBMITTED_FOR_REVIEW,
        expect.objectContaining({ report: mockReport, creator: mockAuthor, isResubmission: true })
      );
    });
  });

  describe('sendEmailVerificationRequestWithToken', () => {
    it('returns null if there are no emails to verify', async () => {
      const email = await sendEmailVerificationRequestWithToken(
        {
          email: null,
        },
        null
      );
      expect(email).toBeNull();
    });

    it('sends verification when there is a valid email', async () => {
      const email = await sendEmailVerificationRequestWithToken(
        {
          email: 'test@test.gov',
        },
        'test-token-string',
        jsonTransport
      );

      // Expect email.send to have been called.
      expect(email.envelope.from).toBe(process.env.FROM_EMAIL_ADDRESS);
      expect(email.envelope.to).toStrictEqual(['test@test.gov']);
      const message = JSON.parse(email.message);
      expect(message.subject).toBe('Please verify your email address');
      expect(message.text).toContain('In order to verify your email address');
      expect(message.text).toContain(
        `${process.env.TTA_SMART_HUB_URI}/account/notifications/test-token-string`
      );
    });
  });

  describe('sendTrainingReportNotification', () => {
    it('renders the TR POC added email (TR-1b)', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      process.env.CI = '';
      const email = await sendTrainingReportNotification(
        {
          data: {
            emailTo: [mockNewCollaborator.email],
            templatePath: 'tr_poc_added',
            displayId: 'R01-TR-25-2345',
            eventName: 'Health Webinar',
            reportPath: '/training-report/view/R01-TR-25-2345',
            report: { displayId: 'R01-TR-25-2345' },
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe('Training Report R01-TR-25-2345: Added as a Point of contact');
      expect(message.text).toContain(
        'You have been added as a Point of contact on a Training Report.'
      );
      expect(message.text).toContain('Event: Health Webinar\nEvent ID: R01-TR-25-2345');
      expect(message.text).toContain('Access this report in the TTA Hub.');
      expect(message.text).toContain('/training-report/view/R01-TR-25-2345');
    });
    it('renders the TR event imported email (TR-28b)', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      process.env.CI = '';
      const email = await sendTrainingReportNotification(
        {
          data: {
            emailTo: [mockNewCollaborator.email],
            templatePath: 'tr_event_imported',
            displayId: 'R01-TR-25-2345',
            eventName: 'Health Webinar',
            reportPath: '/training-report/R01-TR-25-2345/event-summary',
            report: { displayId: 'R01-TR-25-2345' },
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe('Training Report R01-TR-25-2345: Available in the TTA Hub');
      expect(message.text).toContain('A new Training Report is available in the Hub.');
      expect(message.text).toContain('Event: Health Webinar\nEvent ID: R01-TR-25-2345');
      expect(message.text).toContain('Submit the event details in the TTA Hub.');
      expect(message.text).toContain('/training-report/R01-TR-25-2345/event-summary');
    });
    it('renders the TR collaborator added email (TR-2b)', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      process.env.CI = '';
      const email = await sendTrainingReportNotification(
        {
          data: {
            emailTo: [mockNewCollaborator.email],
            templatePath: 'tr_collaborator_added',
            displayId: 'R01-TR-25-2345',
            eventName: 'Health Webinar',
            reportPath: '/training-report/view/R01-TR-25-2345',
            report: { displayId: 'R01-TR-25-2345' },
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe('Training Report R01-TR-25-2345: Added as Collaborator');
      expect(message.text).toContain('You have been added as a collaborator on a Training Report.');
      expect(message.text).toContain('Event: Health Webinar\nEvent ID: R01-TR-25-2345');
      expect(message.text).toContain('Access this report in the TTA Hub.');
      expect(message.text).toContain('/training-report/view/R01-TR-25-2345');
    });
    it('Tests that an email is sent', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      process.env.CI = '';
      const data = {
        emailTo: [mockNewCollaborator.email],
        templatePath: 'tr_session_created',
        debugMessage: 'Congrats dude',
        displayId: 'TR-04-1235',
        reportPath: '/asdf/',
        report: {
          id: 1,
          displayId: 'mockReport-1',
        },
      };
      const email = await sendTrainingReportNotification(
        {
          data,
        },
        jsonTransport
      );
      expect(email.envelope.from).toBe(process.env.FROM_EMAIL_ADDRESS);
      expect(email.envelope.to).toStrictEqual([mockNewCollaborator.email]);
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(
        `Action needed: Submit session details for Training Report ${data.displayId}`
      );
      expect(message.text).toContain(
        'Select the link below to review and submit the session details in the TTA Hub:'
      );
      expect(message.text).toContain('/asdf/');
    });
    it('Honors no send', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      process.env.CI = '';
      const data = {
        emailTo: [`no-send_${mockNewCollaborator.email}`],
        templatePath: 'tr_session_created',
        debugMessage: 'Congrats dude',
        displayId: 'TR-04-1235',
        reportPath: '/asdf/',
        report: {
          id: 1,
          displayId: 'mockReport-1',
        },
      };
      const email = await sendTrainingReportNotification(
        {
          data,
        },
        jsonTransport
      );
      expect(email).toBeNull();
    });
    it('Tests that emails are not sent without SEND_NOTIFICATIONS', async () => {
      process.env.SEND_NOTIFICATIONS = 'false';
      const data = {
        emailTo: [mockNewCollaborator.email],
        templatePath: 'tr_session_created',
        debugMessage: 'Congrats dude',
        displayId: 'TR-04-1235',
        reportPath: '/asdf/',
        report: {
          id: 1,
          displayId: 'mockReport-1',
        },
      };
      const email = await sendTrainingReportNotification(
        {
          data,
        },
        jsonTransport
      );
      expect(email).toBeNull();
    });

    it('Tests that emails are not sent on CI', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      process.env.CI = 'true';
      const data = {
        emailTo: [mockNewCollaborator.email],
        templatePath: 'tr_session_created',
        debugMessage: 'Congrats dude',
        displayId: 'TR-04-1235',
        reportPath: '/asdf/',
        report: {
          id: 1,
          displayId: 'mockReport-1',
        },
      };
      const email = await sendTrainingReportNotification(
        {
          data,
        },
        jsonTransport
      );
      expect(email).toBeNull();
    });

    it('logs the info the job.data.report.id when we have no emails and job.data.report.displayId is null', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      process.env.CI = '';
      const data = {
        emailTo: [],
        templatePath: 'tr_session_created',
        debugMessage: 'Congrats dude',
        displayId: null,
        reportPath: '/asdf/',
        report: {
          id: 123,
          displayId: null,
        },
      };
      const email = await sendTrainingReportNotification(
        {
          data,
        },
        jsonTransport
      );

      expect(logger.info).toHaveBeenCalledWith(
        'Did not send undefined notification for 123 preferences are not set or marked as "no-send"'
      );
    });
  });

  describe('Collaborators digest', () => {
    it('returns null if the user has no email', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            user: { email: null },
            reports: [mockReport],
            type: EMAIL_ACTIONS.COLLABORATOR_DIGEST,
            freq: EMAIL_DIGEST_FREQ.DAILY,
            subjectFreq: DAILY,
          },
        },
        jsonTransport
      );
      expect(email).toBeNull();
    });

    it('tests that an email is sent for a daily setting', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            user: mockNewCollaborator,
            reports: [mockReport],
            type: EMAIL_ACTIONS.COLLABORATOR_DIGEST,
            freq: EMAIL_DIGEST_FREQ.DAILY,
            subjectFreq: DAILY,
          },
        },
        jsonTransport
      );
      expect(email.envelope.from).toBe(process.env.FROM_EMAIL_ADDRESS);
      expect(email.envelope.to).toStrictEqual([mockNewCollaborator.email]);
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(`TTA Hub ${DAILY} digest: added as collaborator`);
      expect(message.text).toContain(`Hello ${mockNewCollaborator.name}`);
      expect(message.text).toContain('Below are your report notifications for today.');
      expect(message.text).toContain('You were added as a collaborator on these activity reports:');
      expect(message.text).toContain(`* ${mockReport.displayId}`);
      expect(message.text).toContain(reportPath);
    });
    it('tests that an email is sent for a weekly setting', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            user: mockNewCollaborator,
            reports: [mockReport],
            type: EMAIL_ACTIONS.COLLABORATOR_DIGEST,
            freq: EMAIL_DIGEST_FREQ.WEEKLY,
            subjectFreq: WEEKLY,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(`TTA Hub ${WEEKLY} digest: added as collaborator`);
      expect(message.text).toContain(`Hello ${mockNewCollaborator.name}`);
      expect(message.text).toContain('Below are your report notifications for this week.');
      expect(message.text).toContain('You were added as a collaborator on these activity reports:');
      expect(message.text).toContain(`* ${mockReport.displayId}`);
      expect(message.text).toContain(reportPath);
    });
    it('tests that an email is sent for a monthly setting', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            user: mockNewCollaborator,
            reports: [mockReport],
            type: EMAIL_ACTIONS.COLLABORATOR_DIGEST,
            freq: EMAIL_DIGEST_FREQ.MONTHLY,
            subjectFreq: MONTHLY,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(`TTA Hub ${MONTHLY} digest: added as collaborator`);
      expect(message.text).toContain(`Hello ${mockNewCollaborator.name}`);
      expect(message.text).toContain('Below are your report notifications for this month.');
      expect(message.text).toContain('You were added as a collaborator on these activity reports:');
      expect(message.text).toContain(`* ${mockReport.displayId}`);
      expect(message.text).toContain(reportPath);
    });
    it('tests that an email is sent if there are no new collaborator notifications', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            user: mockNewCollaborator,
            reports: [],
            type: EMAIL_ACTIONS.COLLABORATOR_DIGEST,
            freq: EMAIL_DIGEST_FREQ.DAILY,
            subjectFreq: DAILY,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(`TTA Hub ${DAILY} digest: no new collaborator notifications`);
      expect(message.text).toContain(`Hello ${mockNewCollaborator.name}`);
      expect(message.text).toContain(
        "You haven't been added as a collaborator on any activity reports today."
      );
      expect(message.text).not.toContain(reportPath);
    });

    it('tests that emails are not sent without SEND_NOTIFICATIONS', async () => {
      process.env.SEND_NOTIFICATIONS = 'false';
      const email = await notifyDigest(
        {
          data: {
            user: mockNewCollaborator,
            reports: [],
            type: EMAIL_ACTIONS.COLLABORATOR_DIGEST,
            freq: EMAIL_DIGEST_FREQ.DAILY,
          },
        },
        jsonTransport
      );
      expect(email).toBeNull();
    });
  });

  describe('Changes requested digest', () => {
    it('tests that an email is sent for a daily setting', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            user: mockNewCollaborator,
            reports: [mockReport],
            type: EMAIL_ACTIONS.NEEDS_ACTION_DIGEST,
            freq: EMAIL_DIGEST_FREQ.DAILY,
            subjectFreq: DAILY,
          },
        },
        jsonTransport
      );
      expect(email.envelope.from).toBe(process.env.FROM_EMAIL_ADDRESS);
      expect(email.envelope.to).toStrictEqual([mockNewCollaborator.email]);
      const message = JSON.parse(email.message);
      expect(message.subject).toBe('TTA Hub daily digest: changes requested');
      expect(message.text).toContain(`Hello ${mockNewCollaborator.name}`);
      expect(message.text).toContain('Below are your report notifications for today.');
      expect(message.text).toContain('Changes were requested to these activity reports:');
      expect(message.text).toContain(`* ${mockReport.displayId}`);
      expect(message.text).toContain(reportPath);
    });
    it('tests that an email is sent for a weekly setting', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            user: mockNewCollaborator,
            reports: [mockReport],
            type: EMAIL_ACTIONS.NEEDS_ACTION_DIGEST,
            freq: EMAIL_DIGEST_FREQ.WEEKLY,
            subjectFreq: WEEKLY,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe('TTA Hub weekly digest: changes requested');
      expect(message.text).toContain(`Hello ${mockNewCollaborator.name}`);
      expect(message.text).toContain('Below are your report notifications for this week.');
      expect(message.text).toContain('Changes were requested to these activity reports:');
      expect(message.text).toContain(`* ${mockReport.displayId}`);
      expect(message.text).toContain(reportPath);
    });
    it('tests that an email is sent for a monthly setting', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            user: mockNewCollaborator,
            reports: [mockReport],
            type: EMAIL_ACTIONS.NEEDS_ACTION_DIGEST,
            freq: EMAIL_DIGEST_FREQ.MONTHLY,
            subjectFreq: MONTHLY,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe('TTA Hub monthly digest: changes requested');
      expect(message.text).toContain(`Hello ${mockNewCollaborator.name}`);
      expect(message.text).toContain('Below are your report notifications for this month.');
      expect(message.text).toContain('Changes were requested to these activity reports:');
      expect(message.text).toContain(`* ${mockReport.displayId}`);
      expect(message.text).toContain(reportPath);
    });
    it('tests that an email is sent if there are no changes requested notifications', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            user: mockNewCollaborator,
            reports: [],
            type: EMAIL_ACTIONS.NEEDS_ACTION_DIGEST,
            freq: EMAIL_DIGEST_FREQ.WEEKLY,
            subjectFreq: WEEKLY,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe('TTA Hub weekly digest: no new changes requested');
      expect(message.text).toContain(`Hello ${mockNewCollaborator.name}`);
      expect(message.text).toContain('No changes were requested to any reports this week.');
      expect(message.text).not.toContain(reportPath);
    });
  });

  describe('Submitted digest', () => {
    it('tests that an email is sent for a daily setting', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            user: mockNewCollaborator,
            reports: [mockReport],
            type: EMAIL_ACTIONS.SUBMITTED_DIGEST,
            freq: EMAIL_DIGEST_FREQ.DAILY,
            subjectFreq: DAILY,
          },
        },
        jsonTransport
      );
      expect(email.envelope.from).toBe(process.env.FROM_EMAIL_ADDRESS);
      expect(email.envelope.to).toStrictEqual([mockNewCollaborator.email]);
      const message = JSON.parse(email.message);
      expect(message.subject).toBe('TTA Hub daily digest: Activity reports for approval');
      expect(message.text).toContain(`Hello ${mockNewCollaborator.name}`);
      expect(message.text).toContain('Below are your report notifications for today.');
      expect(message.text).toContain('These activity reports were submitted for your approval:');
      expect(message.text).toContain(`* ${mockReport.displayId}`);
      expect(message.text).toContain(reportPath);
    });
    it('tests that an email is sent for a weekly setting', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            user: mockNewCollaborator,
            reports: [mockReport],
            type: EMAIL_ACTIONS.SUBMITTED_DIGEST,
            freq: EMAIL_DIGEST_FREQ.WEEKLY,
            subjectFreq: WEEKLY,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe('TTA Hub weekly digest: Activity reports for approval');
      expect(message.text).toContain(`Hello ${mockNewCollaborator.name}`);
      expect(message.text).toContain('Below are your report notifications for this week.');
      expect(message.text).toContain('These activity reports were submitted for your approval:');
      expect(message.text).toContain(`* ${mockReport.displayId}`);
      expect(message.text).toContain(reportPath);
    });
    it('tests that an email is sent for a monthly setting', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            user: mockNewCollaborator,
            reports: [mockReport],
            type: EMAIL_ACTIONS.SUBMITTED_DIGEST,
            freq: EMAIL_DIGEST_FREQ.MONTHLY,
            subjectFreq: MONTHLY,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe('TTA Hub monthly digest: Activity reports for approval');
      expect(message.text).toContain(`Hello ${mockNewCollaborator.name}`);
      expect(message.text).toContain('Below are your report notifications for this month.');
      expect(message.text).toContain('These activity reports were submitted for your approval:');
      expect(message.text).toContain(`* ${mockReport.displayId}`);
      expect(message.text).toContain(reportPath);
    });
    it('tests that an email is sent if there are no submitted notifications', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            user: mockNewCollaborator,
            reports: [],
            type: EMAIL_ACTIONS.SUBMITTED_DIGEST,
            freq: EMAIL_DIGEST_FREQ.MONTHLY,
            subjectFreq: MONTHLY,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe('TTA Hub monthly digest: no new reports for approval');
      expect(message.text).toContain(`Hello ${mockNewCollaborator.name}`);
      expect(message.text).toContain('No reports were submitted for your approval this month.');
      expect(message.text).not.toContain(reportPath);
    });
  });

  describe('Approved digest', () => {
    it('tests that an email is sent for a daily setting', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            user: mockNewCollaborator,
            reports: [mockReport],
            type: EMAIL_ACTIONS.APPROVED_DIGEST,
            freq: EMAIL_DIGEST_FREQ.DAILY,
            subjectFreq: DAILY,
          },
        },
        jsonTransport
      );
      expect(email.envelope.from).toBe(process.env.FROM_EMAIL_ADDRESS);
      expect(email.envelope.to).toStrictEqual([mockNewCollaborator.email]);
      const message = JSON.parse(email.message);
      expect(message.subject).toBe('TTA Hub daily digest: approved reports');
      expect(message.text).toContain(`Hello ${mockNewCollaborator.name}`);
      expect(message.text).toContain('Below are your report notifications for today.');
      expect(message.text).toContain('These activity reports were approved:');
      expect(message.text).toContain(`* ${mockReport.displayId}`);
      expect(message.text).toContain(reportPath);
    });
    it('tests that an email is sent for a weekly setting', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            user: mockNewCollaborator,
            reports: [mockReport],
            type: EMAIL_ACTIONS.APPROVED_DIGEST,
            freq: EMAIL_DIGEST_FREQ.WEEKLY,
            subjectFreq: WEEKLY,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe('TTA Hub weekly digest: approved reports');
      expect(message.text).toContain(`Hello ${mockNewCollaborator.name}`);
      expect(message.text).toContain('Below are your report notifications for this week.');
      expect(message.text).toContain('These activity reports were approved:');
      expect(message.text).toContain(`* ${mockReport.displayId}`);
      expect(message.text).toContain(reportPath);
    });
    it('tests that an email is sent for a monthly setting', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            user: mockNewCollaborator,
            reports: [mockReport],
            type: EMAIL_ACTIONS.APPROVED_DIGEST,
            freq: EMAIL_DIGEST_FREQ.MONTHLY,
            subjectFreq: MONTHLY,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe('TTA Hub monthly digest: approved reports');
      expect(message.text).toContain(`Hello ${mockNewCollaborator.name}`);
      expect(message.text).toContain('Below are your report notifications for this month.');
      expect(message.text).toContain('These activity reports were approved:');
      expect(message.text).toContain(`* ${mockReport.displayId}`);
      expect(message.text).toContain(reportPath);
    });
    it('tests that an email is sent if there are no approved reports notifications', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            user: mockNewCollaborator,
            reports: [],
            type: EMAIL_ACTIONS.APPROVED_DIGEST,
            freq: EMAIL_DIGEST_FREQ.MONTHLY,
            subjectFreq: MONTHLY,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe('TTA Hub monthly digest: no new approved reports');
      expect(message.text).toContain(`Hello ${mockNewCollaborator.name}`);
      expect(message.text).toContain('No reports have been approved this month.');
      expect(message.text).not.toContain(reportPath);
    });
  });

  describe('Program Specialist: Report approved digest', () => {
    it('tests that an email is sent for a daily setting', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            reports: [mockReport],
            user: mockProgramSpecialist,
            type: EMAIL_ACTIONS.RECIPIENT_REPORT_APPROVED_DIGEST,
            freq: EMAIL_DIGEST_FREQ.DAILY,
            subjectFreq: DAILY,
          },
        },
        jsonTransport
      );
      expect(email.envelope.from).toBe(process.env.FROM_EMAIL_ADDRESS);
      expect(email.envelope.to).toStrictEqual([mockProgramSpecialist.email]);
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(
        "TTA Hub daily digest: Your recipients' approved Activity Reports"
      );
      expect(message.text).toContain(`Hello ${mockProgramSpecialist.name}`);
      expect(message.text).toContain('Below are your report notifications for today.');
      expect(message.text).toContain(
        'Activity Reports associated with your recipients were approved:'
      );
      expect(message.text).toContain(`* ${mockReport.displayId}`);
      expect(message.text).toContain(reportPath);
    });
    it('tests that an email is sent for a weekly setting', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            reports: [mockReport],
            user: mockProgramSpecialist,
            type: EMAIL_ACTIONS.RECIPIENT_REPORT_APPROVED_DIGEST,
            freq: EMAIL_DIGEST_FREQ.WEEKLY,
            subjectFreq: WEEKLY,
          },
        },
        jsonTransport
      );
      expect(email.envelope.from).toBe(process.env.FROM_EMAIL_ADDRESS);
      expect(email.envelope.to).toStrictEqual([mockProgramSpecialist.email]);
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(
        "TTA Hub weekly digest: Your recipients' approved Activity Reports"
      );
      expect(message.text).toContain(`Hello ${mockProgramSpecialist.name}`);
      expect(message.text).toContain('Below are your report notifications for this week.');
      expect(message.text).toContain(
        'Activity Reports associated with your recipients were approved:'
      );
      expect(message.text).toContain(`* ${mockReport.displayId}`);
      expect(message.text).toContain(reportPath);
    });
    it('tests that an email is sent for a monthly setting', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            reports: [mockReport],
            user: mockProgramSpecialist,
            type: EMAIL_ACTIONS.RECIPIENT_REPORT_APPROVED_DIGEST,
            freq: EMAIL_DIGEST_FREQ.MONTHLY,
            subjectFreq: MONTHLY,
          },
        },
        jsonTransport
      );
      expect(email.envelope.from).toBe(process.env.FROM_EMAIL_ADDRESS);
      expect(email.envelope.to).toStrictEqual([mockProgramSpecialist.email]);
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(
        "TTA Hub monthly digest: Your recipients' approved Activity Reports"
      );
      expect(message.text).toContain(`Hello ${mockProgramSpecialist.name}`);
      expect(message.text).toContain('Below are your report notifications for this month.');
      expect(message.text).toContain(
        'Activity Reports associated with your recipients were approved:'
      );
      expect(message.text).toContain(`* ${mockReport.displayId}`);
      expect(message.text).toContain(reportPath);
    });
    it('tests that an email is sent if there are no approved reports notifications', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            reports: [],
            user: mockProgramSpecialist,
            type: EMAIL_ACTIONS.RECIPIENT_REPORT_APPROVED_DIGEST,
            freq: EMAIL_DIGEST_FREQ.MONTHLY,
            subjectFreq: MONTHLY,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe('TTA Hub monthly digest: no new approved reports');
      expect(message.text).toContain(`Hello ${mockProgramSpecialist.name}`);
      expect(message.text).toContain('No reports have been approved this month.');
      expect(message.text).not.toContain(reportPath);
    });
  });

  describe('Collaborator report submitted for review digest', () => {
    it('renders the populated digest with the correct subject and report list', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            reports: [mockReport],
            user: mockNewCollaborator,
            type: EMAIL_ACTIONS.COLLABORATOR_REPORT_SUBMITTED_FOR_REVIEW_DIGEST,
            freq: EMAIL_DIGEST_FREQ.WEEKLY,
            subjectFreq: WEEKLY,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(
        `TTA Hub ${WEEKLY} digest: Activity Reports submitted for approval`
      );
      expect(message.text).toContain(`Hello ${mockNewCollaborator.name}`);
      expect(message.text).toContain('Below are your report notifications for this week.');
      expect(message.text).toContain(
        'The following Activity Reports, on which you are a collaborator, have been submitted for approval:'
      );
      expect(message.text).toContain(`* ${mockReport.displayId}`);
      expect(message.text).toContain(reportPath);
    });

    it('renders the empty digest with the correct subject and no reports', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            reports: [],
            user: mockNewCollaborator,
            type: EMAIL_ACTIONS.COLLABORATOR_REPORT_SUBMITTED_FOR_REVIEW_DIGEST,
            freq: EMAIL_DIGEST_FREQ.WEEKLY,
            subjectFreq: WEEKLY,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(
        `TTA Hub ${WEEKLY} digest: no new reports submitted for approval`
      );
      expect(message.text).toContain(`Hello ${mockNewCollaborator.name}`);
      expect(message.text).toContain(
        'No Activity Reports on which you are a collaborator have been submitted for approval this week.'
      );
      expect(message.text).not.toContain(reportPath);
    });
  });

  describe('Creator report submitted for review digest', () => {
    it('renders the populated digest with the correct subject and report list', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            reports: [mockReport],
            user: mockNewCollaborator,
            type: EMAIL_ACTIONS.CREATOR_REPORT_SUBMITTED_FOR_REVIEW_DIGEST,
            freq: EMAIL_DIGEST_FREQ.DAILY,
            subjectFreq: DAILY,
          },
        },
        jsonTransport
      );
      expect(email.envelope.from).toBe(process.env.FROM_EMAIL_ADDRESS);
      expect(email.envelope.to).toStrictEqual([mockNewCollaborator.email]);
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(
        `TTA Hub ${DAILY} digest: Activity Reports submitted for approval`
      );
      expect(message.text).toContain(`Hello ${mockNewCollaborator.name}`);
      expect(message.text).toContain('Below are your report notifications for today.');
      expect(message.text).toContain(
        'The following Activity Reports, on which you are a creator, have been submitted for approval:'
      );
      expect(message.text).toContain(`* ${mockReport.displayId}`);
      expect(message.text).toContain(reportPath);
    });

    it('renders the empty digest with the correct subject and no reports', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            reports: [],
            user: mockNewCollaborator,
            type: EMAIL_ACTIONS.CREATOR_REPORT_SUBMITTED_FOR_REVIEW_DIGEST,
            freq: EMAIL_DIGEST_FREQ.DAILY,
            subjectFreq: DAILY,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(
        `TTA Hub ${DAILY} digest: no new reports submitted for approval`
      );
      expect(message.text).toContain(`Hello ${mockNewCollaborator.name}`);
      expect(message.text).toContain(
        'No Activity Reports on which you are a creator have been submitted for approval today.'
      );
      expect(message.text).not.toContain(reportPath);
    });
  });

  describe('Training report POC added digest', () => {
    const trReport = {
      id: 99,
      displayId: 'R01-TR-25-1796',
      eventName: 'Health Webinar',
    };
    const trReportPath = `${process.env.TTA_SMART_HUB_URI}/training-report/view/R01-TR-25-1796`;

    it('renders the populated digest with links to the training reports', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            reports: [trReport],
            user: mockNewCollaborator,
            type: EMAIL_ACTIONS.TRAINING_REPORT_POC_ADDED_DIGEST,
            freq: EMAIL_DIGEST_FREQ.DAILY,
            subjectFreq: DAILY,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(`TTA Hub ${DAILY} digest: added as a regional point of contact`);
      expect(message.text).toContain('Below are your report notifications for today.');
      expect(message.text).toContain(
        'You were added as a regional point of contact on these Training Reports:'
      );
      expect(message.text).toContain(`* Health Webinar: ${trReport.displayId}`);
      expect(message.text).toContain(trReportPath);
      expect(message.text).not.toContain('/activity-reports/');
    });

    it('renders the empty digest', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            reports: [],
            user: mockNewCollaborator,
            type: EMAIL_ACTIONS.TRAINING_REPORT_POC_ADDED_DIGEST,
            freq: EMAIL_DIGEST_FREQ.MONTHLY,
            subjectFreq: MONTHLY,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(
        `TTA Hub ${MONTHLY} digest: no new regional point of contact notifications`
      );
      expect(message.text).toContain(
        "You haven't been added as a regional point of contact on any Training Reports this month."
      );
    });
  });

  describe('Training report collaborator added digest', () => {
    const trReport = {
      id: 98,
      displayId: 'R01-TR-25-1797',
      eventName: 'Health Webinar',
    };

    it('renders the populated digest with links to the training reports', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            reports: [trReport],
            user: mockNewCollaborator,
            type: EMAIL_ACTIONS.TRAINING_REPORT_COLLABORATOR_ADDED_DIGEST,
            freq: EMAIL_DIGEST_FREQ.WEEKLY,
            subjectFreq: WEEKLY,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(`TTA Hub ${WEEKLY} digest: added as an Event Collaborator`);
      expect(message.text).toContain(
        'You were added as an Event Collaborator on these Training Reports:'
      );
      expect(message.text).toContain(`* Health Webinar: ${trReport.displayId}`);
      expect(message.text).toContain(
        `${process.env.TTA_SMART_HUB_URI}/training-report/view/R01-TR-25-1797`
      );
    });

    it('renders the empty digest', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            reports: [],
            user: mockNewCollaborator,
            type: EMAIL_ACTIONS.TRAINING_REPORT_COLLABORATOR_ADDED_DIGEST,
            freq: EMAIL_DIGEST_FREQ.WEEKLY,
            subjectFreq: WEEKLY,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(
        `TTA Hub ${WEEKLY} digest: no new Event Collaborator notifications`
      );
      expect(message.text).toContain(
        "You haven't been added as an Event Collaborator on any Training Reports this week."
      );
    });
  });

  describe('Training report session submitted digest', () => {
    const session = { id: 97, eventId: 'R01-TR-25-1798', displayId: 'Session A' };

    it('renders the populated digest with links to the sessions', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            reports: [session],
            user: mockNewCollaborator,
            type: EMAIL_ACTIONS.TRAINING_REPORT_SESSION_SUBMITTED_DIGEST,
            freq: EMAIL_DIGEST_FREQ.DAILY,
            subjectFreq: DAILY,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(`TTA Hub ${DAILY} digest: session submitted for review`);
      expect(message.text).toContain('The following sessions were submitted for review:');
      expect(message.text).toContain('Select the session name to view it in the Hub.');
      expect(message.text).toContain(`* ${session.displayId}`);
      expect(message.text).toContain(
        `${process.env.TTA_SMART_HUB_URI}/training-report/R01-TR-25-1798/session/97`
      );
    });

    it('renders the empty digest', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            reports: [],
            user: mockNewCollaborator,
            type: EMAIL_ACTIONS.TRAINING_REPORT_SESSION_SUBMITTED_DIGEST,
            freq: EMAIL_DIGEST_FREQ.DAILY,
            subjectFreq: DAILY,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(`TTA Hub ${DAILY} digest: no new sessions submitted for review`);
      expect(message.text).toContain('No sessions were submitted for your review today.');
    });
  });

  describe('Training report session changes requested digest', () => {
    const session = { id: 96, eventId: 'R01-TR-25-1799', displayId: 'Session B' };

    it('renders the populated digest with links to the sessions', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            reports: [session],
            user: mockNewCollaborator,
            type: EMAIL_ACTIONS.TRAINING_REPORT_SESSION_NEEDS_ACTION_DIGEST,
            freq: EMAIL_DIGEST_FREQ.DAILY,
            subjectFreq: DAILY,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(`TTA Hub ${DAILY} digest: session changes requested`);
      expect(message.text).toContain('Below are your report notifications for today.');
      expect(message.text).toContain('Select the session name to view it in the Hub.');
      expect(message.text).toContain(`* ${session.displayId}`);
      expect(message.text).toContain(
        `${process.env.TTA_SMART_HUB_URI}/training-report/R01-TR-25-1799/session/96`
      );
      expect(message.text).toContain("That's it!");
    });

    it('renders the empty digest', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            reports: [],
            user: mockNewCollaborator,
            type: EMAIL_ACTIONS.TRAINING_REPORT_SESSION_NEEDS_ACTION_DIGEST,
            freq: EMAIL_DIGEST_FREQ.WEEKLY,
            subjectFreq: WEEKLY,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(`TTA Hub ${WEEKLY} digest: no new session changes requested`);
      expect(message.text).toContain('No changes were requested to any sessions this week.');
    });
  });

  describe('Training report event imported digest', () => {
    const imported = [
      { id: 98, displayId: 'R01-TR-25-1796', eventName: 'Event one' },
      { id: 99, displayId: 'R01-TR-25-1797', eventName: 'Event two' },
    ];

    it('renders the populated digest with links to the event summaries', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            reports: imported,
            user: mockNewCollaborator,
            type: EMAIL_ACTIONS.TRAINING_REPORT_EVENT_IMPORTED_DIGEST,
            freq: EMAIL_DIGEST_FREQ.WEEKLY,
            subjectFreq: WEEKLY,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(`TTA Hub ${WEEKLY} digest: TR's available in the TTA Hub`);
      expect(message.text).toContain('Below are your report notifications for this week.');
      expect(message.text).toContain('New Training Reports are available in the TTA Hub.');
      expect(message.text).toContain('Select the link below to submit the event details:');
      expect(message.text).not.toContain('Select the report number to view it in the Hub.');
      imported.forEach(({ displayId, eventName }) => {
        expect(message.text).toContain(`* ${eventName}: ${displayId}`);
        expect(message.text).toContain(
          `${process.env.TTA_SMART_HUB_URI}/training-report/${displayId}/event-summary`
        );
      });
      expect(message.text).toContain("That's it!");
    });

    it('renders the empty digest', async () => {
      process.env.SEND_NOTIFICATIONS = 'true';
      const email = await notifyDigest(
        {
          data: {
            reports: [],
            user: mockNewCollaborator,
            type: EMAIL_ACTIONS.TRAINING_REPORT_EVENT_IMPORTED_DIGEST,
            freq: EMAIL_DIGEST_FREQ.MONTHLY,
            subjectFreq: MONTHLY,
          },
        },
        jsonTransport
      );
      const message = JSON.parse(email.message);
      expect(message.subject).toBe(`TTA Hub ${MONTHLY} digest: no new Training Reports available`);
      expect(message.text).toContain(
        'No new Training Reports were imported into the TTA Hub for you this month.'
      );
    });
  });

  describe('internal helper coverage', () => {
    describe('sendIfEnabled', () => {
      it('returns null without calling the email sender when notifications are disabled', async () => {
        process.env.SEND_NOTIFICATIONS = 'false';
        const sendSpy = jest.spyOn(Email.prototype, 'send');

        const email = await notifyReportApproved(
          {
            data: {
              report: mockReport,
              authorWithSetting: mockReport.author,
              collabsWithSettings: [mockCollaborator1],
            },
          },
          jsonTransport
        );

        expect(email).toBeNull();
        expect(sendSpy).not.toHaveBeenCalled();
        sendSpy.mockRestore();
      });

      it('returns null when all recipients are filtered out', async () => {
        process.env.SEND_NOTIFICATIONS = 'true';
        const sendSpy = jest.spyOn(Email.prototype, 'send');

        const email = await notifyReportApproved(
          {
            data: {
              report: mockReport,
              authorWithSetting: null,
              collabsWithSettings: [{ user: { email: `no-send_${mockCollaborator1.user.email}` } }],
            },
          },
          jsonTransport
        );

        expect(email).toBeNull();
        expect(sendSpy).not.toHaveBeenCalled();
        sendSpy.mockRestore();
      });

      it('calls through to email.send when notifications are enabled and recipients are valid', async () => {
        process.env.SEND_NOTIFICATIONS = 'true';
        const sendSpy = jest.spyOn(Email.prototype, 'send');

        const email = await notifyReportApproved(
          {
            data: {
              report: mockReport,
              authorWithSetting: mockReport.author,
              collabsWithSettings: [mockCollaborator1],
            },
          },
          jsonTransport
        );

        expect(sendSpy).toHaveBeenCalledTimes(1);
        expect(email.envelope.to).toStrictEqual([mockAuthor.email, mockCollaborator1.user.email]);
        sendSpy.mockRestore();
      });
    });

    describe('DIGEST_CONFIG', () => {
      it('exports digest configuration entries keyed by actionType', () => {
        const entries = Object.entries(DIGEST_CONFIG);
        expect(entries.length).toBeGreaterThanOrEqual(11);
        entries.forEach(([key, config]) => {
          expect(config).toHaveProperty('settingKey');
          expect(config).toHaveProperty('reportFetcher');
          expect(config.actionType).toBe(key);
        });
      });

      it('sends the TR-28c digest to Event Creators who chose a digest for imported TRs', () => {
        expect(DIGEST_CONFIG[EMAIL_ACTIONS.TRAINING_REPORT_EVENT_IMPORTED_DIGEST]).toEqual(
          expect.objectContaining({
            settingKey: EMAIL_ACTIONS.EVENT_IMPORTED_TRAINING_REPORT,
            reportLink: expect.any(Function),
          })
        );
        expect(
          DIGEST_CONFIG[EMAIL_ACTIONS.TRAINING_REPORT_EVENT_IMPORTED_DIGEST].reportLink({
            displayId: 'R01-TR-25-1796',
          })
        ).toBe('/training-report/R01-TR-25-1796/event-summary');
      });

      it('registers a processor for every digest config entry plus the recipient digest', () => {
        notificationQueueMock.on = jest.fn();
        notificationQueueMock.getMaxListeners = jest.fn().mockReturnValue(0);
        notificationQueueMock.setMaxListeners = jest.fn();
        notificationQueueMock.process = jest.fn();

        processNotificationQueue();

        const registeredActions = notificationQueueMock.process.mock.calls.map(
          ([action]) => action
        );
        const expectedDigestActions = [
          ...Object.keys(DIGEST_CONFIG),
          EMAIL_ACTIONS.RECIPIENT_REPORT_APPROVED_DIGEST,
        ];

        expectedDigestActions.forEach((action) => {
          expect(registeredActions).toContain(action);
        });
      });
    });

    describe('TR-22 digest config', () => {
      it('uses the session changes requested setting and links to the session', () => {
        const config = DIGEST_CONFIG[EMAIL_ACTIONS.TRAINING_REPORT_SESSION_NEEDS_ACTION_DIGEST];
        expect(config.settingKey).toBe(EMAIL_ACTIONS.SESSION_CHANGES_REQUESTED_TRAINING_REPORT);
        expect(config.reportLink({ id: 96, eventId: 'R01-TR-25-1799' })).toBe(
          '/training-report/R01-TR-25-1799/session/96'
        );
      });
    });

    describe('enqueueNotification', () => {
      afterEach(() => {
        notificationQueueMock.add.mockClear();
        auditLogger.error.mockClear();
      });

      it('adds approved notifications to the queue with the correct action', () => {
        reportApprovedNotification(mockReport, mockReport.author, [mockCollaborator1]);

        expect(notificationQueueMock.add).toHaveBeenCalledWith(
          EMAIL_ACTIONS.APPROVED,
          expect.objectContaining({
            report: mockReport,
            authorWithSetting: mockReport.author,
            collabsWithSettings: [mockCollaborator1],
          })
        );
      });

      it('adds approver approved notifications to the queue with the correct action', () => {
        approverReportApprovedNotification(mockReport, [mockApprover], 'Approver McApproverface');

        expect(notificationQueueMock.add).toHaveBeenCalledWith(
          EMAIL_ACTIONS.APPROVER_APPROVED,
          expect.objectContaining({
            report: mockReport,
            approversWithSettings: [mockApprover],
            approverName: 'Approver McApproverface',
          })
        );
      });

      it('logs queue add errors without throwing', () => {
        notificationQueueMock.add.mockImplementationOnce(() => {
          throw new Error('queue exploded');
        });

        expect(() => reportApprovedNotification(mockReport, null, [])).not.toThrow();
        expect(auditLogger.error).toHaveBeenCalledTimes(1);
        expect(auditLogger.error.mock.calls[0][0].message).toContain('queue exploded');
      });
    });
  });

  describe('enqueue', () => {
    beforeEach(async () => {
      await User.create(digestMockCollab, { validate: false }, { individualHooks: false });
      await User.create(digestMockApprover, { validate: false }, { individualHooks: false });
      await User.create(mockUser, { validate: false }, { individualHooks: false });

      jest.spyOn(notificationQueueMock, 'add').mockImplementation(async () => Promise.resolve());
      jest
        .spyOn(notificationDigestQueueMock, 'add')
        .mockImplementation(async () => Promise.resolve());
    });
    afterEach(async () => {
      notificationQueueMock.add.mockClear();
      notificationDigestQueueMock.add.mockClear();
      await ActivityReportCollaborator.destroy({ where: { userId: digestMockCollab.id } });
      await ActivityReportApprover.destroy({
        where: {
          userId: digestMockApprover.id,
        },
        force: true,
      });
      await ActivityReport.destroy({ where: { userId: mockUser.id } });
      await User.destroy({ where: { id: digestMockCollab.id } });
      await User.destroy({ where: { id: digestMockApprover.id } });
      await User.destroy({ where: { id: mockUser.id } });
    });
    afterAll(async () => {
      await db.sequelize.close();
    });

    it('"collaborators added" on the notificationQueue', async () => {
      const report = await ActivityReport.create(reportObject);

      collaboratorAssignedNotification(report, [mockCollaborator1, mockCollaborator2]);
      expect(notificationQueueMock.add).toHaveBeenCalled();
    });

    it('"collaborators added" which logs on error', async () => {
      jest.clearAllMocks();
      const mock = jest.spyOn(notificationQueueMock, 'add');

      mock.mockImplementationOnce(() => {
        throw new Error('Christmas present!');
      });
      const report = await ActivityReport.create(reportObject);

      collaboratorAssignedNotification(report, [mockCollaborator1, mockCollaborator2]);
      expect(auditLogger.error).toHaveBeenCalledWith(new Error('Christmas present!'));
    });

    it('"approver assigned" on the notificationQueue', async () => {
      const report = await ActivityReport.create(reportObject);

      approverAssignedNotification(report, [mockApprover]);
      expect(notificationQueueMock.add).toHaveBeenCalled();
    });

    it('"approver assigned" includes resubmission flag on the notificationQueue', async () => {
      notificationQueueMock.add.mockClear();
      const report = await ActivityReport.create(reportObject);

      approverAssignedNotification(report, [mockApprover], true);
      expect(notificationQueueMock.add).toHaveBeenCalledWith(
        EMAIL_ACTIONS.SUBMITTED,
        expect.objectContaining({
          report,
          newApprover: mockApprover,
          isResubmission: true,
        })
      );
    });

    it('"approver assigned" which logs on error', async () => {
      jest.clearAllMocks();
      const mock = jest.spyOn(notificationQueueMock, 'add');

      mock.mockImplementationOnce(() => {
        throw new Error('Something is not right');
      });
      const report = await ActivityReport.create(reportObject);

      approverAssignedNotification(report, [mockApprover]);
      expect(auditLogger.error).toHaveBeenCalledWith(new Error('Something is not right'));
    });

    it('"report approved" on the notificationQueue', async () => {
      const report = await ActivityReport.create(reportObject);

      reportApprovedNotification(report, null, []);
      expect(notificationQueueMock.add).toHaveBeenCalled();
    });

    it('"report approved" which logs on error', async () => {
      jest.clearAllMocks();
      const mock = jest.spyOn(notificationQueueMock, 'add');

      mock.mockImplementationOnce(() => {
        throw new Error('Something is not right');
      });
      const report = await ActivityReport.create(reportObject);

      reportApprovedNotification(report);
      expect(auditLogger.error).toHaveBeenCalledWith(new Error('Something is not right'));
    });

    it('"changes requested" on the notificationQueue', async () => {
      const report = await ActivityReport.create(reportObject);

      changesRequestedNotification(report, mockApprover, null, [], [mockApprover]);
      expect(notificationQueueMock.add).toHaveBeenCalledWith(
        EMAIL_ACTIONS.NEEDS_ACTION,
        expect.objectContaining({
          report,
          approver: mockApprover,
          authorWithSetting: null,
          collabsWithSettings: [],
          approversWithSettings: [mockApprover],
        })
      );
    });

    it('"changes requested" which logs on error', async () => {
      jest.clearAllMocks();
      const mock = jest.spyOn(notificationQueueMock, 'add');

      mock.mockImplementationOnce(() => {
        throw new Error('Christmas present!');
      });
      const report = await ActivityReport.create(reportObject);

      changesRequestedNotification(report);
      expect(auditLogger.error).toHaveBeenCalledWith(new Error('Christmas present!'));
    });

    it('"collaborator added" digest on the notificationDigestQueue', async () => {
      const report = await ActivityReport.create(reportObject);

      // Add Collaborator.
      await ActivityReportCollaborator.create({
        activityReportId: report.id,
        userId: digestMockCollab.id,
      });
      const result = await collaboratorDigest('today');
      expect(notificationDigestQueueMock.add).toHaveBeenCalled();
      expect(result).toBeDefined();
      expect(result.length).toBe(1);
      expect(result[0].freq).toBe('today');
      expect(result[0].reports.length).toBe(1);
      expect(result[0].reports[0].id).toBe(report.id);
    });

    it('"collaborator added" digest which logs on error', async () => {
      usersWithSetting.mockReturnValueOnce(
        Promise.reject(new Error('Unfortunately, it does not work'))
      );
      await expect(collaboratorDigest('this month')).rejects.toThrow();
    });

    it('"collaborator added" digest which logs on bad date', async () => {
      await expect(collaboratorDigest('')).rejects.toThrow();
    });

    it('"changes requested" digest on the notificationDigestQueue', async () => {
      const report = await ActivityReport.create({
        ...submittedReport,
        calculatedStatus: REPORT_STATUSES.NEEDS_ACTION,
      });

      // Add Collaborator.
      await ActivityReportCollaborator.create({
        activityReportId: report.id,
        userId: digestMockCollab.id,
      });
      const result = await changesRequestedDigest('today');
      expect(notificationDigestQueueMock.add).toHaveBeenCalled();
      expect(result).toBeDefined();
      expect(result.length).toBe(1);
      expect(result[0].freq).toBe('today');
      expect(result[0].reports.length).toBe(1);
      expect(result[0].reports[0].id).toBe(report.id);
    });

    it('"changes requested" digest which logs on error', async () => {
      usersWithSetting.mockReturnValueOnce(Promise.reject(new Error('Something is off')));
      await expect(changesRequestedDigest('this month')).rejects.toThrow();
    });

    it('"changes requested" digest which logs on bad date', async () => {
      await expect(changesRequestedDigest('')).rejects.toThrow();
    });

    it('"submitted" digest on the notificationDigestQueue', async () => {
      const result = await submittedDigest('this week');
      expect(notificationDigestQueueMock.add).toHaveBeenCalled();
      expect(result).toBeDefined();
      expect(result.length).toBe(1);
      expect(result[0].freq).toBe('this week');
    });

    it('"submitted" digest which logs on error', async () => {
      usersWithSetting.mockReturnValueOnce(Promise.reject(new Error('Christmas present!')));
      await expect(submittedDigest('this month')).rejects.toThrow();
    });

    it('"submitted" digest which logs on bad date', async () => {
      await expect(submittedDigest('')).rejects.toThrow();
    });

    it('"approved" digest on the notificationDigestQueue', async () => {
      const report = await ActivityReport.create({
        ...submittedReport,
        calculatedStatus: REPORT_STATUSES.APPROVED,
      });

      // Add Collaborator.
      await ActivityReportCollaborator.create({
        activityReportId: report.id,
        userId: digestMockCollab.id,
      });
      const result = await approvedDigest('this month');
      expect(notificationDigestQueueMock.add).toHaveBeenCalled();
      expect(result).toBeDefined();
      expect(result.length).toBe(1);
      expect(result[0].freq).toBe('this month');
      expect(result[0].reports.length).toBe(1);
      expect(result[0].reports[0].id).toBe(report.id);
    });

    it('"approved" digest which logs on error', async () => {
      usersWithSetting.mockReturnValueOnce(Promise.reject(new Error('Issue here')));
      await expect(approvedDigest('this month')).rejects.toThrow();
    });

    it('"approved" digest which logs on bad date', async () => {
      await expect(approvedDigest('')).rejects.toThrow();
    });

    it('"collaborator report submitted for review" digest on the notificationDigestQueue', async () => {
      const report = await ActivityReport.create({
        ...submittedReport,
        calculatedStatus: REPORT_STATUSES.SUBMITTED,
      });

      await ActivityReportCollaborator.create({
        activityReportId: report.id,
        userId: digestMockCollab.id,
      });
      const result = await collaboratorReportSubmittedForReviewDigest('today');
      expect(notificationDigestQueueMock.add).toHaveBeenCalled();
      expect(result).toBeDefined();
      expect(result.length).toBe(1);
      expect(result[0].freq).toBe('today');
      expect(result[0].reports.length).toBe(1);
      expect(result[0].reports[0].id).toBe(report.id);
    });

    it('"collaborator report submitted for review" digest which logs on error', async () => {
      usersWithSetting.mockReturnValueOnce(Promise.reject(new Error('Something went wrong')));
      await expect(collaboratorReportSubmittedForReviewDigest('this month')).rejects.toThrow();
    });

    it('"collaborator report submitted for review" digest which logs on bad date', async () => {
      await expect(collaboratorReportSubmittedForReviewDigest('')).rejects.toThrow();
    });

    it('"creator report submitted for review" digest on the notificationDigestQueue', async () => {
      usersWithSetting.mockReturnValueOnce(Promise.resolve([{ id: mockUser.id }]));
      const report = await ActivityReport.create({
        ...submittedReport,
        calculatedStatus: REPORT_STATUSES.SUBMITTED,
      });

      const result = await creatorReportSubmittedForReviewDigest('today');
      expect(notificationDigestQueueMock.add).toHaveBeenCalled();
      expect(result).toBeDefined();
      expect(result.length).toBe(1);
      expect(result[0].freq).toBe('today');
      expect(result[0].reports.length).toBe(1);
      expect(result[0].reports[0].id).toBe(report.id);
    });

    it('"creator report submitted for review" digest excludes reports since approved', async () => {
      usersWithSetting.mockReturnValueOnce(Promise.resolve([{ id: mockUser.id }]));
      await ActivityReport.create({
        ...submittedReport,
        calculatedStatus: REPORT_STATUSES.APPROVED,
      });

      const result = await creatorReportSubmittedForReviewDigest('today');
      expect(result[0].reports.length).toBe(0);
    });

    it('"creator report submitted for review" digest which logs on error', async () => {
      usersWithSetting.mockReturnValueOnce(Promise.reject(new Error('Something went wrong')));
      await expect(creatorReportSubmittedForReviewDigest('this month')).rejects.toThrow();
    });

    it('"creator report submitted for review" digest which logs on bad date', async () => {
      await expect(creatorReportSubmittedForReviewDigest('')).rejects.toThrow();
    });

    it('recipientApprovedDigest throws an error when the date is invalid', async () => {
      await expect(recipientApprovedDigest('')).rejects.toThrow();
    });

    it('recipientApprovedDigest only sends each specialist reports for their own grants', async () => {
      const [specialistA, specialistB] = await Promise.all([createUser(), createUser()]);
      const [grantA, grantB] = await Promise.all([
        createGrant({ programSpecialistEmail: specialistA.email.toUpperCase() }),
        createGrant({ programSpecialistEmail: specialistB.email }),
      ]);
      const [reportA, reportB] = await Promise.all([
        ActivityReport.create({ ...submittedReport, calculatedStatus: REPORT_STATUSES.APPROVED }),
        ActivityReport.create({ ...submittedReport, calculatedStatus: REPORT_STATUSES.APPROVED }),
      ]);
      await Promise.all([
        ActivityRecipient.create({ activityReportId: reportA.id, grantId: grantA.id }),
        ActivityRecipient.create({ activityReportId: reportB.id, grantId: grantB.id }),
      ]);

      const specialistIds = [specialistA.id, specialistB.id];
      userSettingOverridesById.mockImplementation((id) =>
        Promise.resolve(specialistIds.includes(id) ? { value: 'today' } : null)
      );
      userById.mockImplementation((id) => Promise.resolve({ id }));

      try {
        const result = await recipientApprovedDigest('today', DAILY);
        const reportIdsFor = (user) =>
          result.find((r) => r.user.id === user.id).reports.map((r) => r.id);

        expect(result).toHaveLength(2);
        expect(reportIdsFor(specialistA)).toEqual([reportA.id]);
        expect(reportIdsFor(specialistB)).toEqual([reportB.id]);
      } finally {
        userById.mockImplementation(() => Promise.resolve(mockUser));
        userSettingOverridesById.mockImplementation(() =>
          Promise.resolve([{ id: digestMockCollab.id }])
        );
        await ActivityRecipient.destroy({
          where: { activityReportId: [reportA.id, reportB.id] },
        });
        await Grant.destroy({
          where: { id: [grantA.id, grantB.id] },
          individualHooks: true,
          force: true,
        });
        await Recipient.destroy({
          where: { id: [grantA.recipientId, grantB.recipientId] },
          force: true,
        });
        await User.destroy({ where: { id: specialistIds } });
      }
    });

    describe('digest enqueueing', () => {
      const config = {
        settingKey: 'emailWhenAppointedCollaborator',
        reportFetcher: () => Promise.resolve([]),
        actionType: EMAIL_ACTIONS.COLLABORATOR_DIGEST,
        logKey: 'TestDigest',
        freq: EMAIL_DIGEST_FREQ.DAILY,
        subjectFreq: DAILY,
      };

      it('digestForSetting resolves only after the queue accepts each job', async () => {
        let accepted = false;
        notificationQueueMock.add.mockImplementationOnce(async () => {
          await new Promise((resolve) => {
            setImmediate(resolve);
          });
          accepted = true;
        });

        const result = await digestForSetting(config);

        expect(accepted).toBe(true);
        expect(result).toHaveLength(1);
      });

      it('digestForSetting rejects and logs when the queue rejects asynchronously', async () => {
        notificationQueueMock.add.mockImplementationOnce(() =>
          Promise.reject(new Error('Redis down'))
        );

        await expect(digestForSetting(config)).rejects.toThrow('Redis down');
        expect(logger.info).toHaveBeenCalledWith(
          expect.stringContaining('error Error: Redis down')
        );
      });

      it('recipientApprovedDigest rejects and logs when the queue rejects asynchronously', async () => {
        const originalQuery = db.sequelize.query.bind(db.sequelize);
        const querySpy = jest
          .spyOn(db.sequelize, 'query')
          .mockImplementation((sql, ...rest) =>
            typeof sql === 'string' && sql.includes('programSpecialistEmail')
              ? Promise.resolve([{ userId: mockUser.id, reportId: mockReport.id }])
              : originalQuery(sql, ...rest)
          );
        userSettingOverridesById.mockImplementationOnce(() => Promise.resolve({ value: 'today' }));
        notificationQueueMock.add.mockImplementationOnce(() =>
          Promise.reject(new Error('Redis down'))
        );

        try {
          await expect(recipientApprovedDigest('today', DAILY)).rejects.toThrow('Redis down');
          expect(logger.info).toHaveBeenCalledWith(
            expect.stringContaining('RecipientApprovedDigest')
          );
        } finally {
          querySpy.mockRestore();
        }
      });
    });
  });

  describe('training report notifications', () => {
    afterAll(() => {
      jest.clearAllMocks();
    });
    beforeEach(() => {
      notificationQueueMock.add.mockClear();
      auditLogger.error.mockClear();
      process.env.CI = '';
    });
    afterEach(() => {
      // After each test make sure we remove any mocks we set in that test.
      jest.resetAllMocks();
      process.env.CI = '';
    });
    const mockEvent = {
      id: 1,
      ownerId: 1,
      collaboratorIds: [2, 3],
      pocIds: [4, 5],
      eventId: 'tr-1234',
      data: { eventName: 'Event one' },
    };
    it('trSessionCreated success', async () => {
      userById.mockImplementation(() => Promise.resolve({ email: 'user@user.com' }));
      await trSessionCreated(mockEvent, 1);
      expect(notificationQueueMock.add).toHaveBeenCalledTimes(2);
      expect(notificationQueueMock.add).toHaveBeenCalledWith(
        EMAIL_ACTIONS.TRAINING_REPORT_SESSION_CREATED,
        expect.objectContaining({
          displayId: 'tr-1234',
          reportPath: `${process.env.TTA_SMART_HUB_URI}/training-report/tr-1234/session/1`,
        })
      );
    });
    it('trSessionCreated error', async () => {
      userById.mockImplementationOnce(() => Promise.resolve({ email: 'user@user.com' }));
      await trSessionCreated();
      expect(notificationQueueMock.add).toHaveBeenCalledTimes(0);
      expect(auditLogger.error).toHaveBeenCalledTimes(1);
    });
    it('trSessionCreated early return on CI', async () => {
      process.env.CI = 'true';
      userById.mockImplementationOnce(() => Promise.resolve({ email: 'user@user.com' }));
      await trSessionCreated(mockEvent);
      expect(notificationQueueMock.add).toHaveBeenCalledTimes(0);
      expect(auditLogger.error).toHaveBeenCalledTimes(0);
    });

    it('logs a warning if even.pocIds is an empty array', async () => {
      userById.mockImplementationOnce(() => Promise.resolve({ email: 'test@testgov.gov' }));
      await trSessionCreated(
        {
          ...mockEvent,
          id: 123,
          pocIds: [],
        },
        1
      );
      // Expect auditLogger warning to have been called.

      expect(auditLogger.warn).toHaveBeenCalledTimes(1);
      expect(auditLogger.warn).toHaveBeenCalledWith('MAILER: No POCs found for TR 123');
    });

    it('logs a info if emailTo is an empty array', async () => {
      userById.mockImplementationOnce(() => Promise.resolve({ email: null }));
      await trSessionCreated(
        {
          ...mockEvent,
          id: 123,
          pocIds: [1],
        },
        1
      );
      // Expect auditLogger warning to have been called.

      expect(logger.info).toHaveBeenCalledTimes(1);
      expect(logger.info).toHaveBeenCalledWith(
        'Did not send tr session created notification for tr-1234 preferences are not set or marked as "no-send"'
      );
    });

    describe('trSessionSubmittedForApproval', () => {
      const mockSubmittedSession = {
        id: 7,
        approverId: 8,
        data: { sessionName: 'Session one' },
      };
      const immediately = {
        key: EMAIL_ACTIONS.SESSION_REVIEW_REQUESTED_TRAINING_REPORT,
        value: USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY,
      };

      it('notifies an opted-in approver', async () => {
        userSettingOverridesById.mockResolvedValue(immediately);
        userById.mockResolvedValue({ email: 'approver@test.gov' });
        await trSessionSubmittedForApproval(mockEvent, mockSubmittedSession);
        expect(userSettingOverridesById).toHaveBeenCalledWith(
          8,
          EMAIL_ACTIONS.SESSION_REVIEW_REQUESTED_TRAINING_REPORT
        );
        expect(notificationQueueMock.add).toHaveBeenCalledWith(
          EMAIL_ACTIONS.TRAINING_REPORT_SESSION_SUBMITTED,
          expect.objectContaining({
            displayId: 'tr-1234',
            sessionName: 'Session one',
            emailTo: ['approver@test.gov'],
            templatePath: 'tr_session_submitted',
            eventName: 'Event one',
            reportPath: `${process.env.TTA_SMART_HUB_URI}/training-report/tr-1234/session/7`,
          })
        );
      });

      it('does not notify an approver who has not opted in', async () => {
        userSettingOverridesById.mockResolvedValue(undefined);
        await trSessionSubmittedForApproval(mockEvent, mockSubmittedSession);
        expect(userById).not.toHaveBeenCalled();
        expect(notificationQueueMock.add).not.toHaveBeenCalled();
      });

      it('does not notify an approver opted in to a digest', async () => {
        userSettingOverridesById.mockResolvedValue({
          ...immediately,
          value: USER_SETTINGS.EMAIL.VALUES.DAILY_DIGEST,
        });
        await trSessionSubmittedForApproval(mockEvent, mockSubmittedSession);
        expect(notificationQueueMock.add).not.toHaveBeenCalled();
      });

      it('does nothing when the session has no approver', async () => {
        await trSessionSubmittedForApproval(mockEvent, {
          ...mockSubmittedSession,
          approverId: null,
        });
        expect(userSettingOverridesById).not.toHaveBeenCalled();
        expect(notificationQueueMock.add).not.toHaveBeenCalled();
      });

      it('does not notify a no-send approver', async () => {
        userSettingOverridesById.mockResolvedValue(immediately);
        userById.mockResolvedValue({ email: 'no-send_approver@test.gov' });
        await trSessionSubmittedForApproval(mockEvent, mockSubmittedSession);
        expect(notificationQueueMock.add).not.toHaveBeenCalled();
      });

      it('logs an error when the approver does not exist', async () => {
        userSettingOverridesById.mockResolvedValue(immediately);
        userById.mockResolvedValue(null);
        await trSessionSubmittedForApproval(mockEvent, mockSubmittedSession);
        expect(notificationQueueMock.add).not.toHaveBeenCalled();
        expect(auditLogger.error).toHaveBeenCalledTimes(1);
      });

      it('logs an error when enqueueing the notification fails', async () => {
        userSettingOverridesById.mockResolvedValue(immediately);
        userById.mockResolvedValue({ email: 'approver@test.gov' });
        notificationQueueMock.add.mockRejectedValueOnce(new Error('Redis unavailable'));
        await trSessionSubmittedForApproval(mockEvent, mockSubmittedSession);
        expect(auditLogger.error).toHaveBeenCalledTimes(1);
      });

      it('returns early on CI', async () => {
        process.env.CI = 'true';
        await trSessionSubmittedForApproval(mockEvent, mockSubmittedSession);
        expect(userSettingOverridesById).not.toHaveBeenCalled();
        expect(notificationQueueMock.add).not.toHaveBeenCalled();
      });
    });

    describe('trSessionSubmittedToCollaborators', () => {
      const collabEvent = { ...mockEvent, ownerId: 1, collaboratorIds: [1, 2, 3, 3] };
      const submittedSession = { id: 7, data: { sessionName: 'Session one' } };
      const immediately = {
        key: EMAIL_ACTIONS.SESSION_SUBMITTED_COLLABORATOR_TRAINING_REPORT,
        value: USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY,
      };

      it('emails each opted-in collaborator once, skipping the owner', async () => {
        userSettingOverridesById.mockResolvedValue(immediately);
        userById.mockImplementation((id) => Promise.resolve({ email: `collab${id}@test.gov` }));
        await trSessionSubmittedToCollaborators(collabEvent, submittedSession);
        expect(userSettingOverridesById).toHaveBeenCalledTimes(2);
        expect(userSettingOverridesById).not.toHaveBeenCalledWith(1, expect.anything());
        expect(notificationQueueMock.add).toHaveBeenCalledTimes(2);
        [2, 3].forEach((id) => {
          expect(notificationQueueMock.add).toHaveBeenCalledWith(
            EMAIL_ACTIONS.TRAINING_REPORT_SESSION_SUBMITTED,
            expect.objectContaining({
              displayId: 'tr-1234',
              sessionName: 'Session one',
              emailTo: [`collab${id}@test.gov`],
              templatePath: 'tr_session_submitted',
              eventName: 'Event one',
              reportPath: `${process.env.TTA_SMART_HUB_URI}/training-report/view/tr-1234`,
            })
          );
        });
      });

      it('skips collaborators who have not opted in to immediate emails', async () => {
        userSettingOverridesById.mockImplementation((id) =>
          Promise.resolve(
            id === 2 ? immediately : { ...immediately, value: USER_SETTINGS.EMAIL.VALUES.NEVER }
          )
        );
        userById.mockResolvedValue({ email: 'collab@test.gov' });
        await trSessionSubmittedToCollaborators(collabEvent, submittedSession);
        expect(userById).toHaveBeenCalledTimes(1);
        expect(notificationQueueMock.add).toHaveBeenCalledTimes(1);
      });

      it('skips no-send collaborators', async () => {
        userSettingOverridesById.mockResolvedValue(immediately);
        userById.mockResolvedValue({ email: 'no-send_collab@test.gov' });
        await trSessionSubmittedToCollaborators(collabEvent, submittedSession);
        expect(notificationQueueMock.add).not.toHaveBeenCalled();
      });

      it('does nothing when there are no collaborators', async () => {
        await trSessionSubmittedToCollaborators(
          { ...collabEvent, collaboratorIds: null },
          submittedSession
        );
        expect(userSettingOverridesById).not.toHaveBeenCalled();
      });

      it('returns early on CI', async () => {
        process.env.CI = 'true';
        await trSessionSubmittedToCollaborators(collabEvent, submittedSession);
        expect(userSettingOverridesById).not.toHaveBeenCalled();
      });
    });

    describe('trSessionResubmitted', () => {
      // 1 owns the event, 2 and 3 are collaborators, 4 is a POC, and 8 is the approver
      const event = {
        id: 1,
        ownerId: 1,
        collaboratorIds: [2, 3],
        pocIds: [1, 4],
        eventId: 'tr-1234',
        data: {
          eventName: 'Event one',
          eventOrganizer: 'Regional PD Event (with National Centers)',
        },
      };
      const session = { id: 7, approverId: 8, data: { sessionName: 'Session one' } };
      const { IMMEDIATELY, DAILY_DIGEST } = USER_SETTINGS.EMAIL.VALUES;
      const emailedTo = () =>
        notificationQueueMock.add.mock.calls.map(([, data]) => data.emailTo[0]).sort();

      beforeEach(() => {
        userSettingOverridesById.mockResolvedValue({ value: IMMEDIATELY });
        userById.mockImplementation((id) => Promise.resolve({ email: `user${id}@test.gov` }));
      });

      it('emails the approver and collaborators when the creator resubmits (TR-5b, TR-5d)', async () => {
        await trSessionResubmitted(event, session, 1);

        expect(emailedTo()).toEqual(['user2@test.gov', 'user3@test.gov', 'user8@test.gov']);
        const shared = {
          displayId: 'tr-1234',
          eventName: 'Event one',
          sessionName: 'Session one',
          templatePath: 'tr_session_resubmitted',
        };
        expect(notificationQueueMock.add).toHaveBeenCalledWith(
          EMAIL_ACTIONS.TRAINING_REPORT_SESSION_SUBMITTED,
          expect.objectContaining({
            ...shared,
            isApprover: true,
            emailTo: ['user8@test.gov'],
            reportPath: `${process.env.TTA_SMART_HUB_URI}/training-report/tr-1234/session/7`,
          })
        );
        expect(notificationQueueMock.add).toHaveBeenCalledWith(
          EMAIL_ACTIONS.TRAINING_REPORT_SESSION_SUBMITTED,
          expect.objectContaining({
            ...shared,
            isApprover: false,
            emailTo: ['user2@test.gov'],
            reportPath: `${process.env.TTA_SMART_HUB_URI}/training-report/view/tr-1234`,
          })
        );
      });

      it('also emails the creator and POCs, once each, when a collaborator resubmits (TR-6d)', async () => {
        await trSessionResubmitted(event, session, 2);

        expect(emailedTo()).toEqual([
          'user1@test.gov',
          'user3@test.gov',
          'user4@test.gov',
          'user8@test.gov',
        ]);
      });

      it('emails an approver who is also a collaborator once, as the approver', async () => {
        await trSessionResubmitted(event, { ...session, approverId: 3 }, 1);

        expect(emailedTo()).toEqual(['user2@test.gov', 'user3@test.gov']);
        expect(notificationQueueMock.add).toHaveBeenCalledWith(
          EMAIL_ACTIONS.TRAINING_REPORT_SESSION_SUBMITTED,
          expect.objectContaining({ isApprover: true, emailTo: ['user3@test.gov'] })
        );
      });

      it('follows the first-submission settings and skips anyone not set to immediately', async () => {
        userSettingOverridesById.mockImplementation((id) =>
          Promise.resolve({ 8: { value: DAILY_DIGEST }, 3: { value: IMMEDIATELY } }[id])
        );

        await trSessionResubmitted(event, session, 1);

        expect(userSettingOverridesById).toHaveBeenCalledWith(
          8,
          EMAIL_ACTIONS.SESSION_REVIEW_REQUESTED_TRAINING_REPORT
        );
        expect(userSettingOverridesById).toHaveBeenCalledWith(
          2,
          EMAIL_ACTIONS.SESSION_SUBMITTED_COLLABORATOR_TRAINING_REPORT
        );
        expect(emailedTo()).toEqual(['user3@test.gov']);
      });

      it('skips missing users, no-send addresses and sessions without an approver', async () => {
        userById.mockImplementation((id) =>
          Promise.resolve(id === 2 ? null : { email: `no-send_user${id}@test.gov` })
        );

        await trSessionResubmitted(event, { ...session, approverId: null }, 1);

        expect(userById).not.toHaveBeenCalledWith(8, true);
        expect(notificationQueueMock.add).not.toHaveBeenCalled();
        expect(auditLogger.error).not.toHaveBeenCalled();
      });

      it('logs errors, and returns early on CI', async () => {
        userSettingOverridesById.mockRejectedValue(new Error('boom'));
        await trSessionResubmitted(event, session, 1);
        expect(auditLogger.error).toHaveBeenCalledTimes(1);

        process.env.CI = 'true';
        userSettingOverridesById.mockClear();
        await trSessionResubmitted(event, session, 1);
        expect(userSettingOverridesById).not.toHaveBeenCalled();
      });
    });

    describe('trPocAdded', () => {
      const immediately = {
        key: EMAIL_ACTIONS.ADDED_AS_POC_TRAINING_REPORT,
        value: USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY,
      };

      it('emails each opted-in new POC', async () => {
        userSettingOverridesById.mockResolvedValue(immediately);
        userById.mockImplementation((id) => Promise.resolve({ email: `poc${id}@test.gov` }));
        await trPocAdded(mockEvent, [4, 5]);
        expect(userSettingOverridesById).toHaveBeenCalledWith(
          4,
          EMAIL_ACTIONS.ADDED_AS_POC_TRAINING_REPORT
        );
        expect(notificationQueueMock.add).toHaveBeenCalledTimes(2);
        [4, 5].forEach((id) => {
          expect(notificationQueueMock.add).toHaveBeenCalledWith(
            EMAIL_ACTIONS.TRAINING_REPORT_POC_ADDED,
            expect.objectContaining({
              displayId: 'tr-1234',
              emailTo: [`poc${id}@test.gov`],
              templatePath: 'tr_poc_added',
              eventName: 'Event one',
              reportPath: `${process.env.TTA_SMART_HUB_URI}/training-report/view/tr-1234`,
            })
          );
        });
      });

      it('skips POCs who have not opted in to immediate emails', async () => {
        userSettingOverridesById.mockImplementation((id) =>
          Promise.resolve(
            id === 4
              ? immediately
              : { ...immediately, value: USER_SETTINGS.EMAIL.VALUES.DAILY_DIGEST }
          )
        );
        userById.mockResolvedValue({ email: 'poc@test.gov' });
        await trPocAdded(mockEvent, [4, 5]);
        expect(userById).toHaveBeenCalledTimes(1);
        expect(notificationQueueMock.add).toHaveBeenCalledTimes(1);
      });

      it('skips no-send POCs and missing users', async () => {
        userSettingOverridesById.mockResolvedValue(immediately);
        userById.mockImplementation((id) =>
          Promise.resolve(id === 4 ? { email: 'no-send_poc@test.gov' } : null)
        );
        await trPocAdded(mockEvent, [4, 5]);
        expect(notificationQueueMock.add).not.toHaveBeenCalled();
      });

      it('logs and swallows errors', async () => {
        userSettingOverridesById.mockRejectedValue(new Error('boom'));
        await trPocAdded(mockEvent, [4]);
        expect(auditLogger.error).toHaveBeenCalled();
        expect(notificationQueueMock.add).not.toHaveBeenCalled();
      });

      it('returns early on CI', async () => {
        process.env.CI = 'true';
        await trPocAdded(mockEvent, [4]);
        expect(userSettingOverridesById).not.toHaveBeenCalled();
      });
    });

    describe('trSessionChangesRequested', () => {
      const mockNeedsActionSession = {
        id: 7,
        approverId: 8,
        data: { sessionName: 'Session one', managerNotes: '<p>Fix the dates</p>' },
      };
      const immediately = {
        key: EMAIL_ACTIONS.SESSION_CHANGES_REQUESTED_TRAINING_REPORT,
        value: USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY,
      };

      it('notifies an opted-in owner with the approver name and comments', async () => {
        userSettingOverridesById.mockResolvedValue(immediately);
        userById.mockImplementation((id) =>
          Promise.resolve(
            id === 8
              ? { name: 'approver', fullName: 'Approver Person' }
              : { email: 'owner@test.gov' }
          )
        );
        await trSessionChangesRequested(
          { ...mockEvent, ownerId: 3, data: { eventName: 'Event one' } },
          mockNeedsActionSession
        );
        expect(userSettingOverridesById).toHaveBeenCalledWith(
          3,
          EMAIL_ACTIONS.SESSION_CHANGES_REQUESTED_TRAINING_REPORT
        );
        expect(notificationQueueMock.add).toHaveBeenCalledWith(
          EMAIL_ACTIONS.TRAINING_REPORT_SESSION_NEEDS_ACTION,
          expect.objectContaining({
            displayId: 'tr-1234',
            eventName: 'Event one',
            sessionName: 'Session one',
            approverName: 'Approver Person',
            comments: '<p>Fix the dates</p>',
            emailTo: ['owner@test.gov'],
            templatePath: 'tr_session_changes_requested',
            reportPath: `${process.env.TTA_SMART_HUB_URI}/training-report/tr-1234/session/7`,
          })
        );
      });

      it('does not notify an owner who has not opted in', async () => {
        userSettingOverridesById.mockResolvedValue(undefined);
        await trSessionChangesRequested(mockEvent, mockNeedsActionSession);
        expect(userById).not.toHaveBeenCalled();
        expect(notificationQueueMock.add).not.toHaveBeenCalled();
      });

      it('does not notify an owner opted in to a digest', async () => {
        userSettingOverridesById.mockResolvedValue({
          ...immediately,
          value: USER_SETTINGS.EMAIL.VALUES.DAILY_DIGEST,
        });
        await trSessionChangesRequested(mockEvent, mockNeedsActionSession);
        expect(notificationQueueMock.add).not.toHaveBeenCalled();
      });

      it('does not notify a no-send owner', async () => {
        userSettingOverridesById.mockResolvedValue(immediately);
        userById.mockResolvedValue({ email: 'no-send_owner@test.gov' });
        await trSessionChangesRequested(mockEvent, mockNeedsActionSession);
        expect(notificationQueueMock.add).not.toHaveBeenCalled();
      });

      it('logs an error when the owner does not exist', async () => {
        userSettingOverridesById.mockResolvedValue(immediately);
        userById.mockResolvedValue(null);
        await trSessionChangesRequested(mockEvent, mockNeedsActionSession);
        expect(notificationQueueMock.add).not.toHaveBeenCalled();
        expect(auditLogger.error).toHaveBeenCalledTimes(1);
      });

      it('returns early on CI', async () => {
        process.env.CI = 'true';
        await trSessionChangesRequested(mockEvent, mockNeedsActionSession);
        expect(userSettingOverridesById).not.toHaveBeenCalled();
        expect(notificationQueueMock.add).not.toHaveBeenCalled();
      });
    });

    describe('trSessionChangesRequestedToCollaborators and trSessionChangesRequestedToPocs', () => {
      // owner 1, collaborators 2 and 3, POCs 3 (also a collaborator), 4 and 5
      const event = {
        id: 1,
        ownerId: 1,
        collaboratorIds: [1, 2, 3],
        pocIds: [3, 4, 5],
        eventId: 'tr-1234',
        data: {
          eventName: 'Event one',
          eventOrganizer: 'Regional PD Event (with National Centers)',
        },
      };
      const session = {
        id: 7,
        approverId: 8,
        data: { sessionName: 'Session one', managerNotes: '<p>Fix the dates</p>' },
      };
      const immediately = {
        key: EMAIL_ACTIONS.SESSION_CHANGES_REQUESTED_TRAINING_REPORT,
        value: USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY,
      };
      const mockUsers = () =>
        userById.mockImplementation((id) =>
          Promise.resolve(
            id === 8
              ? { name: 'approver', fullName: 'Approver Person' }
              : { email: `user${id}@test.gov` }
          )
        );
      const emailedTo = () => notificationQueueMock.add.mock.calls.map(([, data]) => data.emailTo);

      it('emails each opted-in collaborator except the owner (TR-4d)', async () => {
        userSettingOverridesById.mockResolvedValue(immediately);
        mockUsers();

        await trSessionChangesRequestedToCollaborators(event, session);

        expect(userSettingOverridesById).not.toHaveBeenCalledWith(1, expect.anything());
        expect(emailedTo()).toEqual([['user2@test.gov'], ['user3@test.gov']]);
        expect(notificationQueueMock.add).toHaveBeenCalledWith(
          EMAIL_ACTIONS.TRAINING_REPORT_SESSION_NEEDS_ACTION,
          expect.objectContaining({
            displayId: 'tr-1234',
            eventName: 'Event one',
            sessionName: 'Session one',
            approverName: 'Approver Person',
            comments: '<p>Fix the dates</p>',
            templatePath: 'tr_session_changes_requested',
            reportPath: `${process.env.TTA_SMART_HUB_URI}/training-report/tr-1234/session/7`,
          })
        );
      });

      it('emails each opted-in POC who is not the owner or a collaborator (TR-4f)', async () => {
        userSettingOverridesById.mockResolvedValue(immediately);
        mockUsers();

        await trSessionChangesRequestedToPocs(event, session);

        expect(emailedTo()).toEqual([['user4@test.gov'], ['user5@test.gov']]);
        expect(notificationQueueMock.add).toHaveBeenCalledWith(
          EMAIL_ACTIONS.TRAINING_REPORT_SESSION_NEEDS_ACTION,
          expect.objectContaining({
            approverName: 'Approver Person',
            eventName: 'Event one',
            sessionName: 'Session one',
          })
        );
      });

      it('does not email stale POCs on events without National Centers', async () => {
        userSettingOverridesById.mockResolvedValue(immediately);
        mockUsers();

        await trSessionChangesRequestedToPocs(
          { ...event, data: { eventOrganizer: 'Regional TTA Hosted Event (no National Centers)' } },
          session
        );

        expect(userSettingOverridesById).not.toHaveBeenCalled();
        expect(notificationQueueMock.add).not.toHaveBeenCalled();
      });

      it('skips users who have not opted in to immediate emails', async () => {
        userSettingOverridesById.mockImplementation((id) =>
          Promise.resolve(
            id === 4
              ? immediately
              : { ...immediately, value: USER_SETTINGS.EMAIL.VALUES.WEEKLY_DIGEST }
          )
        );
        mockUsers();

        await trSessionChangesRequestedToCollaborators(event, session);
        await trSessionChangesRequestedToPocs(event, session);

        expect(emailedTo()).toEqual([['user4@test.gov']]);
      });

      it('does not look up the approver when nobody opted in', async () => {
        userSettingOverridesById.mockResolvedValue(undefined);

        await trSessionChangesRequestedToPocs(event, session);

        expect(userById).not.toHaveBeenCalled();
        expect(notificationQueueMock.add).not.toHaveBeenCalled();
      });

      it('skips users who no longer exist and no-send addresses', async () => {
        userSettingOverridesById.mockResolvedValue(immediately);
        userById.mockImplementation((id) =>
          Promise.resolve(
            { 2: null, 3: { email: 'no-send_user3@test.gov' }, 8: { name: 'approver' } }[id]
          )
        );

        await trSessionChangesRequestedToCollaborators(event, session);

        expect(notificationQueueMock.add).not.toHaveBeenCalled();
      });

      it('handles events without collaborators or POCs', async () => {
        await trSessionChangesRequestedToCollaborators(
          { ...event, collaboratorIds: null },
          session
        );
        await trSessionChangesRequestedToPocs({ ...event, pocIds: undefined }, session);

        expect(userSettingOverridesById).not.toHaveBeenCalled();
        expect(notificationQueueMock.add).not.toHaveBeenCalled();
      });

      it('logs errors instead of throwing', async () => {
        userSettingOverridesById.mockRejectedValue(new Error('db down'));

        await trSessionChangesRequestedToCollaborators(event, session);
        await trSessionChangesRequestedToPocs(event, session);

        expect(auditLogger.error).toHaveBeenCalledTimes(2);
      });

      it('returns early on CI', async () => {
        process.env.CI = 'true';
        await trSessionChangesRequestedToCollaborators(event, session);
        await trSessionChangesRequestedToPocs(event, session);
        expect(userSettingOverridesById).not.toHaveBeenCalled();
      });
    });

    it('trOwnerAdded returns if process.env.ci is true', async () => {
      process.env.CI = 'true';
      await trOwnerAdded();
      expect(notificationQueueMock.add).toHaveBeenCalledTimes(0);
    });

    describe('trOwnerAdded', () => {
      const ownerImmediately = {
        key: EMAIL_ACTIONS.EVENT_IMPORTED_TRAINING_REPORT,
        value: USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY,
      };

      it('emails an opted-in Event Creator with the TR-28b template', async () => {
        userSettingOverridesById.mockResolvedValue(ownerImmediately);
        userById.mockImplementationOnce(() => Promise.resolve({ email: 'test.owner@govtest.gov' }));

        await trOwnerAdded({ id: 123, eventId: 'tr-1234', data: { eventName: 'Event one' } }, 7);

        expect(userSettingOverridesById).toHaveBeenCalledWith(
          7,
          EMAIL_ACTIONS.EVENT_IMPORTED_TRAINING_REPORT
        );
        expect(notificationQueueMock.add).toHaveBeenCalledWith(
          EMAIL_ACTIONS.TRAINING_REPORT_EVENT_IMPORTED,
          expect.objectContaining({
            displayId: 'tr-1234',
            emailTo: ['test.owner@govtest.gov'],
            templatePath: 'tr_event_imported',
            eventName: 'Event one',
            reportPath: `${process.env.TTA_SMART_HUB_URI}/training-report/tr-1234/event-summary`,
          })
        );
      });

      it('skips Event Creators who have not opted in to immediate emails', async () => {
        await Promise.all(
          [
            USER_SETTINGS.EMAIL.VALUES.DAILY_DIGEST,
            USER_SETTINGS.EMAIL.VALUES.WEEKLY_DIGEST,
            USER_SETTINGS.EMAIL.VALUES.MONTHLY_DIGEST,
            USER_SETTINGS.EMAIL.VALUES.NEVER,
          ].map(async (value) => {
            userSettingOverridesById.mockResolvedValueOnce({ ...ownerImmediately, value });
            await trOwnerAdded({ id: 123, eventId: 'tr-1234' }, 7);
          })
        );
        // the setting defaults to "never", so no override means no email
        userSettingOverridesById.mockResolvedValueOnce(undefined);
        await trOwnerAdded({ id: 123, eventId: 'tr-1234' }, 7);

        expect(userById).not.toHaveBeenCalled();
        expect(notificationQueueMock.add).not.toHaveBeenCalled();
      });

      it('logs an error when the event has no eventId', async () => {
        await trOwnerAdded({ id: 123 }, 7);
        expect(auditLogger.error).toHaveBeenCalledWith(
          new Error('Missing eventId for trOwnerAdded notification on TR 123')
        );
        expect(notificationQueueMock.add).not.toHaveBeenCalled();
      });

      it('logs an error when the owner does not exist', async () => {
        userSettingOverridesById.mockResolvedValue(ownerImmediately);
        userById.mockResolvedValueOnce(null);
        await trOwnerAdded({ id: 123, eventId: 'tr-1234' }, 7);
        expect(auditLogger.error).toHaveBeenCalledWith(
          new Error(
            'Unable to notify owner 7 that TR 123 was imported, a user with that ID does not exist'
          )
        );
        expect(notificationQueueMock.add).not.toHaveBeenCalled();
      });

      it('logs exceptions from the queue', async () => {
        userSettingOverridesById.mockResolvedValue(ownerImmediately);
        userById.mockImplementationOnce(() => Promise.resolve({ email: 'test@gov.test' }));
        jest.spyOn(notificationQueueMock, 'add').mockImplementationOnce(() => {
          throw new Error('Something is not right');
        });
        await trOwnerAdded({ id: 123, eventId: 'tr-1234' }, 7);
        expect(auditLogger.error).toHaveBeenCalledWith(new Error('Something is not right'));
      });
    });

    it('trEventComplete returns if process.env.ci is true', async () => {
      process.env.CI = 'true';
      await trEventComplete();
      expect(notificationQueueMock.add).toHaveBeenCalledTimes(0);
    });

    it('logs the appropriate message when there are no emails to send to', async () => {
      userById.mockImplementationOnce(() => Promise.resolve({ email: null }));
      await trEventComplete(
        {
          collaboratorIds: [],
          pocIds: [],
          eventId: 'tr-1234',
          data: {},
        },
        jsonTransport
      );
      expect(logger.info).toHaveBeenCalledTimes(1);
      expect(logger.info).toHaveBeenCalledWith(
        'Did not send tr event complete notification for tr-1234 preferences are not set or marked as "no-send"'
      );
    });

    it('trEventComplete correctly gets added to the notificationQueue', async () => {
      userById.mockImplementationOnce(() => Promise.resolve({ email: 'test.complete@test.gov' }));
      const data = {
        eventId: 'tr-1234',
        emailTo: ['test.complete@test.gov'],
        templatePath: 'tr_event_complete',
        debugMessage: 'Congrats dude',
        displayId: 'mockReport-1',
        reportPath: '/asdf/',
        report: {
          id: 123,
          displayId: 'mockReport-1',
        },
      };
      await trEventComplete(
        {
          ownerId: 1,
          collaboratorIds: [2],
          pocIds: [3],
          eventId: 'tr-1234',
          data,
        },
        jsonTransport
      );
      expect(notificationQueueMock.add).toHaveBeenCalledWith(
        EMAIL_ACTIONS.TRAINING_REPORT_EVENT_COMPLETED,
        expect.objectContaining({ displayId: 'tr-1234' })
      );
    });

    it('trEventComplete correctly logs exceptions', async () => {
      userById.mockImplementationOnce(() => Promise.resolve({ email: 'test@gov.test' }));
      const data = {
        emailTo: ['test@gov.test'],
        templatePath: 'tr_event_complete',
        debugMessage: 'Congrats dude',
        displayId: 'mockReport-1',
        reportPath: '/asdf/',
        report: {
          id: 123,
          displayId: 'mockReport-1',
        },
      };

      await trEventComplete(
        {
          data,
        },
        jsonTransport
      );

      expect(auditLogger.error).toHaveBeenCalledTimes(1);
    });

    const collaboratorImmediately = {
      key: EMAIL_ACTIONS.ADDED_AS_COLLABORATOR_TRAINING_REPORT,
      value: USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY,
    };

    it('trCollaboratorAdded success', async () => {
      userSettingOverridesById.mockResolvedValue(collaboratorImmediately);
      userById.mockImplementationOnce(() => Promise.resolve({ email: 'user@user.com' }));
      await trCollaboratorAdded(
        {
          id: 1,
          eventId: 'tr-1234',
          data: { eventName: 'Event one' },
        },
        1
      );
      expect(notificationQueueMock.add).toHaveBeenCalledTimes(1);
      expect(notificationQueueMock.add).toHaveBeenCalledWith(
        EMAIL_ACTIONS.TRAINING_REPORT_COLLABORATOR_ADDED,
        expect.objectContaining({
          displayId: 'tr-1234',
          templatePath: 'tr_collaborator_added',
          eventName: 'Event one',
          reportPath: `${process.env.TTA_SMART_HUB_URI}/training-report/view/tr-1234`,
        })
      );
    });
    it('trCollaboratorAdded skips collaborators who have not opted in to immediate emails', async () => {
      await Promise.all(
        [
          USER_SETTINGS.EMAIL.VALUES.DAILY_DIGEST,
          USER_SETTINGS.EMAIL.VALUES.WEEKLY_DIGEST,
          USER_SETTINGS.EMAIL.VALUES.MONTHLY_DIGEST,
          USER_SETTINGS.EMAIL.VALUES.NEVER,
        ].map(async (value) => {
          userSettingOverridesById.mockResolvedValueOnce({ ...collaboratorImmediately, value });
          await trCollaboratorAdded({ id: 1, eventId: 'tr-1234', data: {} }, 1);
        })
      );
      userSettingOverridesById.mockResolvedValueOnce(undefined);
      await trCollaboratorAdded({ id: 1, eventId: 'tr-1234', data: {} }, 1);

      expect(userSettingOverridesById).toHaveBeenCalledWith(
        1,
        EMAIL_ACTIONS.ADDED_AS_COLLABORATOR_TRAINING_REPORT
      );
      expect(userById).not.toHaveBeenCalled();
      expect(notificationQueueMock.add).not.toHaveBeenCalled();
    });

    it('trCollaboratorAdded error', async () => {
      userSettingOverridesById.mockResolvedValue(collaboratorImmediately);
      userById.mockImplementation(() => Promise.resolve({ email: 'user@user.com' }));
      await trCollaboratorAdded();
      expect(notificationQueueMock.add).toHaveBeenCalledTimes(0);
      expect(auditLogger.error).toHaveBeenCalledTimes(1);
    });

    it('throws an error if the collaborator is not found', async () => {
      userSettingOverridesById.mockResolvedValue(collaboratorImmediately);
      userById.mockImplementationOnce(() => Promise.resolve(null));
      await trCollaboratorAdded(
        {
          id: 1,
          eventId: 'tr-1234',
          data: {},
        },
        1
      );

      expect(auditLogger.error).toHaveBeenCalledTimes(1);
    });

    it('logs info if emailTo is an empty array', async () => {
      userSettingOverridesById.mockResolvedValue(collaboratorImmediately);
      userById.mockImplementationOnce(() => Promise.resolve({ email: null }));
      await trCollaboratorAdded(
        {
          id: 1,
          eventId: 'tr-1234',
          data: {},
        },
        1
      );
      // Expect auditLogger warning to have been called.

      expect(logger.info).toHaveBeenCalledTimes(1);
      expect(logger.info).toHaveBeenCalledWith(
        'Did not send tr collaborator added notification for tr-1234 preferences are not set or marked as "no-send"'
      );
    });

    it('trCollaboratorAdded early return', async () => {
      process.env.CI = 'true';
      userById.mockImplementation(() => Promise.resolve({ email: 'user@user.com' }));
      await trCollaboratorAdded();
      expect(notificationQueueMock.add).toHaveBeenCalledTimes(0);
      expect(auditLogger.error).toHaveBeenCalledTimes(0);
    });
  });

  describe('filterAndDeduplicateEmails', () => {
    it('should return an array with unique emails when given an array with duplicate emails', () => {
      const emails = ['test@example.com', 'test@example.com', 'another@example.com'];
      const result = filterAndDeduplicateEmails(emails);
      expect(result).toEqual(['test@example.com', 'another@example.com']);
    });

    it('should return an array without emails starting with "no-send_"', () => {
      const emails = [
        'test@example.com',
        'test@example.com',
        'another@example.com',
        'unique@example.com',
        'no-send_test@example.com',
      ];
      const result = filterAndDeduplicateEmails(emails);
      expect(result).toEqual(['test@example.com', 'another@example.com', 'unique@example.com']);
    });

    it('should return an empty array when given an empty array', () => {
      const emails = [];
      const result = filterAndDeduplicateEmails(emails);
      expect(result).toEqual([]);
    });
  });

  describe('programSpecialistRecipientReportApprovedNotification', () => {
    afterEach(() => {
      logger.info.mockClear();
    });

    it('audit logs an when an error is thrown from notificationQueue.add', async () => {
      notificationQueueMock.add.mockImplementationOnce(() => {
        throw new Error('Error adding to queue');
      });
      await programSpecialistRecipientReportApprovedNotification(mockProgramSpecialist, mockReport);
      expect(auditLogger.error).toHaveBeenCalledTimes(1);
      expect(auditLogger.error.mock.calls[0][0].message).toContain('Error adding to queue');
    });
  });

  describe('frequencyToInterval', () => {
    it('returns the correct interval for every frequency', () => {
      expect(frequencyToInterval(EMAIL_DIGEST_FREQ.DAILY)).toBe("NOW() - INTERVAL '1 DAY'");
      expect(frequencyToInterval(EMAIL_DIGEST_FREQ.WEEKLY)).toBe("NOW() - INTERVAL '1 WEEK'");
      expect(frequencyToInterval(EMAIL_DIGEST_FREQ.MONTHLY)).toBe("NOW() - INTERVAL '1 MONTH'");
    });
  });
});
