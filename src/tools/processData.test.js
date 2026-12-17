import { faker } from '@faker-js/faker';
import { REPORT_STATUSES } from '@ttahub/common';
import { v4 as uuidv4 } from 'uuid';
import { EMAIL_ACTIONS } from '../constants';
import SCOPES from '../middleware/scopeConstants';
import {
  ActivityRecipient,
  ActivityReport,
  ActivityReportFile,
  ActivityReportObjective,
  ActivityReportObjectiveCitation,
  Citation,
  CommunicationLog,
  File,
  Grant,
  GrantNumberLink,
  MailerLogs,
  MonitoringClassSummary,
  MonitoringReview,
  MonitoringReviewGrantee,
  MonitoringReviewLink,
  MonitoringReviewStatus,
  MonitoringReviewStatusLink,
  NextStep,
  Notification,
  NotificationUserState,
  Objective,
  Permission,
  Program,
  ProgramPersonnel,
  Recipient,
  RequestErrors,
  sequelize,
  User,
  ZALGoal,
} from '../models';
import processData, {
  bootstrapUsers,
  convertGrantNumberCreate,
  convertGrantNumberDrop,
  convertName, // Kept as it's still used in the main code
  deleteNotifications,
  hideMailerLogs,
  hideProgramPersonnel,
  hideRecipientsGrants,
  hideUsers,
  processCitationGrantNumbers,
  truncateAuditTables,
} from './processData';
import {
  countNonEmptyAuditTables,
  countUnanonymizedMailerLogs,
  countUnanonymizedProgramPersonnel,
} from './verifyProcessedData';

jest.mock('../logger');

const RECIPIENT_ID_ONE = 7777;
const RECIPIENT_ID_TWO = 7776;
const GRANT_ID_ONE = 88888;
const GRANT_ID_TWO = 88887;
const GRANT_NUMBER_ONE = '01GN011311';

const mockUser = {
  id: 3000,
  homeRegionId: 1,
  name: 'user3000',
  hsesUsername: 'user3000',
  hsesUserId: '3000',
  email: 'user3000@test.com',
  lastLogin: new Date(),
};

const mockManager = {
  id: 3001,
  homeRegionId: 1,
  name: 'user3001',
  hsesUsername: 'user3001',
  hsesUserId: '3001',
  email: 'user3001@test.com',
  lastLogin: new Date(),
};

const mockCollaboratorOne = {
  id: 3002,
  homeRegionId: 1,
  name: 'user3002',
  hsesUsername: 'user3002',
  hsesUserId: '3002',
  email: 'user3002@test.com',
  lastLogin: new Date(),
};

const mockCollaboratorTwo = {
  id: 3003,
  homeRegionId: 1,
  name: 'user3003',
  hsesUsername: 'user3003',
  hsesUserId: '3003',
  email: 'user3003@test.com',
  lastLogin: new Date(),
};

// TODO: Use Activity file link table
const mockActivityReportFile = {
  id: 140000,
  activityReportId: 1,
  fileId: 140000,
};

const mockFile = {
  id: 140000,
  originalFileName: 'test.pdf',
  key: '508bdc9e-8dec-4d64-b83d-59a72a4f2353.pdf',
  status: 'APPROVED',
  fileSize: 54417,
};

const reportObject = {
  activityRecipientType: 'recipient',
  userId: mockUser.id,
  regionId: 1,
  lastUpdatedById: mockUser.id,
  ECLKCResourcesUsed: ['test'],
  activityRecipients: [
    { activityRecipientId: RECIPIENT_ID_ONE },
    { activityRecipientId: RECIPIENT_ID_TWO },
  ],
  submissionStatus: REPORT_STATUSES.APPROVED,
  approvingManagerId: mockManager.id,
  numberOfParticipants: 1,
  deliveryMethod: 'method',
  duration: 0,
  endDate: '2000-01-01T12:00:00Z',
  startDate: '2000-01-01T12:00:00Z',
  requester: 'requester',
  targetPopulations: ['pop'],
  reason: ['reason'],
  participants: ['participants'],
  topics: ['topics'],
  ttaType: ['type'],
  imported: {
    additionalNotesForThisActivity: '',
    cdiGranteeName: '',
    contextForThisActivity: '',
    created: '11/02/20 4:47 PM',
    createdBy: 'user3000@test.com',
    duration: '2.5',
    endDate: '10/02/20',
    format: 'Virtual',
    goal1:
      'Collaboration with State Early Childhood stakeholders and other TTA systems to support the social emotional health of children, families and staff.',
    goal2: '',
    granteeFollowUpTasksObjectives: '',
    granteeName: 'Agency One, Inc. | 01GN011311\nAgency Two | 01GN011411',
    granteeParticipants: '',
    granteesLearningLevelGoal1: '',
    granteesLearningLevelGoal2: '',
    manager: 'user3001@test.com',
    managerApproval: 'Approved',
    modified: '01/08/21 1:38 PM',
    modifiedBy: 'user3001@test.com',
    multiGranteeActivities: '',
    nonGranteeActivity: '',
    nonGranteeParticipants: 'HSCO\nRegional TTA Team / Specialists\nState Agency staff',
    nonOhsResources: '',
    numberOfParticipants: '',
    objective11:
      'Participants will have information on Head Start resources, policies and procedures that will support the social emotional well being of children, families and staff.',
    objective11Status: '',
    objective12: '',
    objective12Status: '',
    objective21: '',
    objective21Status: '',
    objective22: '',
    objective22Status: '',
    otherSpecialists: 'user3002@test.com, user3003@test.com',
    otherTopics: '',
    programType: '',
    reasons: 'Need: Professional Development\nNeed: School Readiness',
    reportId: 'R01-AR-000033',
    resourcesUsed: '',
    sourceOfRequest: 'Regional Office',
    specialistFollowUpTasksObjectives: 'The next meeting will be November 6, 2020',
    startDate: '10/02/20',
    tTa: 'Technical Assistance',
    targetPopulations: 'Infant/Toddlers\nPreschool',
    topics:
      'Behavioral / Mental Health | HS, FES\nCLASS / Learning Environments / Classroom Management | ECS\nParent and Family Engagement | ECS, FES, HS',
    ttaProvidedAndGranteeProgressMade:
      'The CT Office of Early Childhood facilitated the meeting. The agenda included:\n•\tReview and completion of Benchmarks of Quality action plan\n•\tWork group reports: Governance, Family Engagement, Training, Marketing\nThe Office of Early Childhood shared the following information: a new project from the National Center for Pyramid Model Innovations on Equity that targets supporting coaches and programs that are implementing Pyramid; the Pyramid Facebook page; and resources on COVID-19 specific to Early Childhood programs. The training work group shared information about changes in program participation for both Cohort 1 & 2. The work group also shared that over 50 participants attended the Leadership Team training facilitated by CT Master Coaches. Dates for the entire cohort 2 training will be sent to members and all are encouraged to participate. The Governance work group asked for feedback on the posted changes to the governance document on Google Drive before the next meeting. The Family Engagement Work group will report on the upcoming Toolkit resources at the next meeting',
  },
  version: 2,
};

async function createMonitoringData(grantNumber) {
  await MonitoringClassSummary.findOrCreate({
    where: { grantNumber },
    defaults: {
      reviewId: 'reviewId',
      grantNumber,
      emotionalSupport: 6.2303,
      classroomOrganization: 5.2303,
      instructionalSupport: 3.2303,
      reportDeliveryDate: '2023-05-22 21:00:00-07',
      hash: 'seedhashclasssum3',
      sourceCreatedAt: '2023-05-22 21:00:00-07',
      sourceUpdatedAt: '2023-05-22 21:00:00-07',
    },
  });

  await MonitoringReviewGrantee.findOrCreate({
    where: { grantNumber },
    defaults: {
      reviewId: 'reviewId',
      granteeId: '14FC5A81-8E27-4B06-A107-9C28762BC2F6',
      grantNumber,
      sourceCreatedAt: '2024-02-12 14:31:55.74-08',
      sourceUpdatedAt: '2024-02-12 14:31:55.74-08',
      createTime: '2023-11-14 21:00:00-08',
      updateTime: '2024-02-12 14:31:55.74-08',
      updateBy: 'Support Team',
    },
  });

  await MonitoringReview.findOrCreate({
    where: { reviewId: 'reviewId' },
    defaults: {
      reviewId: 'reviewId',
      contentId: '653DABA6-DE64-4081-B5B3-9A126487E8F',
      statusId: 6006,
      startDate: '2024-02-12',
      endDate: '2024-02-12',
      reviewType: 'FA-1',
      reportDeliveryDate: '2023-02-21 21:00:00-08',
      outcome: 'Complete',
      hash: 'seedhashrev3',
      sourceCreatedAt: '2023-02-22 21:00:00-08',
      sourceUpdatedAt: '2023-02-22 21:00:00-08',
    },
  });

  await MonitoringReviewLink.findOrCreate({
    where: { reviewId: 'reviewId' },
    defaults: {
      reviewId: 'reviewId',
    },
  });

  await MonitoringReviewStatusLink.findOrCreate({
    where: { statusId: 6006 },
    defaults: {
      statusId: 6006,
    },
  });

  await MonitoringReviewStatus.findOrCreate({
    where: { statusId: 6006 },
    defaults: {
      statusId: 6006,
      name: 'Complete',
      sourceCreatedAt: '2024-02-12 14:31:55.74-08',
      sourceUpdatedAt: '2024-02-12 14:31:55.74-08',
    },
  });
}

async function destroyMonitoringData() {
  await MonitoringReviewGrantee.destroy({ where: { reviewId: 'reviewId' }, force: true });
  await MonitoringClassSummary.destroy({ where: { reviewId: 'reviewId' }, force: true });
  await MonitoringReview.destroy({ where: { reviewId: 'reviewId' }, force: true });
  await MonitoringReview.destroy({ where: { statusId: 6006 }, force: true });
  await MonitoringReviewLink.destroy({ where: { reviewId: 'reviewId' }, force: true });
  await MonitoringReviewStatus.destroy({ where: { statusId: 6006 }, force: true });
  await MonitoringReviewStatusLink.destroy({ where: { statusId: 6006 }, force: true });
}

describe('processData', () => {
  beforeAll(async () => {
    await User.upsert(mockUser);
    await User.upsert(mockManager);
    await User.upsert(mockCollaboratorOne);
    await User.upsert(mockCollaboratorTwo);

    await Recipient.upsert({
      name: 'Agency One, Inc.',
      id: RECIPIENT_ID_ONE,
      uei: 'NNA5N2KHMGM2',
    });
    await Recipient.upsert({
      name: 'Agency Two',
      id: RECIPIENT_ID_TWO,
      uei: 'NNA5N2KHMGA2',
    });
    await Grant.upsert({
      id: GRANT_ID_ONE,
      number: GRANT_NUMBER_ONE,
      recipientId: RECIPIENT_ID_ONE,
      regionId: 1,
      status: 'Active',
      programSpecialistName: mockManager.name,
      programSpecialistEmail: mockManager.email,
      startDate: new Date('2000-01-01T12:00:00Z'),
      endDate: new Date('2000-12-31T12:00:00Z'),
    });
    await Grant.upsert({
      id: GRANT_ID_TWO,
      number: '01GN011411',
      recipientId: RECIPIENT_ID_TWO,
      regionId: 1,
      status: 'Active',
      startDate: new Date('2000-01-01T12:00:00Z'),
      endDate: new Date('2000-12-31T12:00:00Z'),
    });
    await createMonitoringData(GRANT_NUMBER_ONE);
  });

  afterAll(async () => {
    try {
      const reports = await ActivityReport.findAll({
        where: {
          userId: [mockUser.id, mockManager.id, mockCollaboratorOne.id, mockCollaboratorTwo.id],
        },
      });
      const ids = reports.map((report) => report.id);
      await NextStep.destroy({ where: { activityReportId: ids } });
      await ActivityRecipient.destroy({ where: { activityReportId: ids } });
      await ActivityRecipient.destroy({ where: { grantId: GRANT_ID_ONE } });
      await ActivityReportFile.destroy({
        where: { id: mockActivityReportFile.id },
      });
      await File.destroy({ where: { id: mockFile.id } });
      await ActivityReport.destroy({ where: { id: ids } });
      await User.destroy({
        where: {
          id: [mockUser.id, mockManager.id, mockCollaboratorOne.id, mockCollaboratorTwo.id],
        },
      });
      await GrantNumberLink.unscoped().destroy({
        where: { grantId: GRANT_ID_ONE },
        force: true,
      });
      await GrantNumberLink.unscoped().destroy({
        where: { grantId: GRANT_ID_TWO },
        force: true,
      });
      await GrantNumberLink.unscoped().destroy({
        where: { grantId: null },
        force: true,
      });
      await Grant.unscoped().destroy({
        where: { id: GRANT_ID_ONE },
        individualHooks: true,
      });
      await Grant.unscoped().destroy({
        where: { id: GRANT_ID_TWO },
        individualHooks: true,
      });
      await Recipient.unscoped().destroy({ where: { id: RECIPIENT_ID_ONE } });
      await Recipient.unscoped().destroy({ where: { id: RECIPIENT_ID_TWO } });
      await destroyMonitoringData();
    } catch (error) {
      // Running a focused subset of this suite can leave partial fixtures in the shared test DB.
      // Best-effort cleanup keeps those runs from failing the suite.
    } finally {
      await sequelize.close();
    }
  });

  it('runs verify inside the transaction and rolls everything back when it fails', async () => {
    const report = await ActivityReport.create(reportObject);
    let emailSeenByVerify;
    const verify = jest.fn(async () => {
      const user = await User.findOne({ where: { id: mockUser.id } });
      emailSeenByVerify = user.email;
      throw new Error('verification failed');
    });

    await expect(processData(report, { verify })).rejects.toThrow('verification failed');

    expect(verify).toHaveBeenCalledTimes(1);
    // verify sees the uncommitted anonymized data...
    expect(emailSeenByVerify).not.toBe(mockUser.email);
    // ...and none of it is committed after the failure
    const user = await User.findOne({ where: { id: mockUser.id } });
    expect(user.email).toBe(mockUser.email);
  });

  it('transforms user emails and recipient names in the ActivityReports table (imported)', async () => {
    const report = await ActivityReport.create(reportObject);
    mockActivityReportFile.activityReportId = report.id;
    await ActivityReportFile.destroy({ where: { id: mockActivityReportFile.id } });
    const file = await File.create(mockFile);
    const notification = await Notification.create({
      userId: null,
      type: 'systemPlannedOutage',
      text: 'Planned outage: the TTA Hub will be closed for maintenance',
    });
    await NotificationUserState.create({
      notificationId: notification.id,
      userId: mockUser.id,
    });
    await processData(report);
    const transformedReport = await ActivityReport.findOne({ where: { id: report.id } });

    expect(transformedReport.imported.createdBy).not.toBe(mockUser.email);
    expect(transformedReport.imported.manager).not.toBe(mockManager.email);
    expect(transformedReport.imported.modifiedBy).not.toBe(mockManager.email);
    expect(transformedReport.imported.otherSpecialists).not.toBe(report.imported.otherSpecialists);
    expect(transformedReport.imported.granteeName).not.toBe(report.imported.granteeName);

    const transformedFile = await File.findOne({ where: { id: file.id } });
    expect(transformedFile.originalFileName).not.toBe(mockFile.originalFileName);

    const requestErrors = await RequestErrors.findAll();
    expect(requestErrors.length).toBe(0);

    expect(await Notification.count()).toBe(0);
    expect(await NotificationUserState.count()).toBe(0);
  });

  it('truncates audit tables', async () => {
    await ZALGoal.create({
      data_id: 1,
      dml_type: 'INSERT',
      new_row_data: { test: 'test' },
      dml_timestamp: new Date().toISOString(),
      dml_by: 1,
      dml_as: 3,
      dml_txid: uuidv4(),
    });

    // Run against the real database: Sequelize returns information_schema table-name queries in a
    // dialect-specific shape that a mocked query would hide
    expect(await countNonEmptyAuditTables()).toBeGreaterThan(0);

    await truncateAuditTables();
    expect(await ZALGoal.count()).toBe(0);
    expect(await countNonEmptyAuditTables()).toBe(0);
  });

  describe('deleteNotifications', () => {
    it('deletes all notifications and their user states', async () => {
      const notification = await Notification.create({
        userId: null,
        type: 'systemPlannedOutage',
        text: 'Planned outage: the TTA Hub will be closed for maintenance',
      });
      await NotificationUserState.create({
        notificationId: notification.id,
        userId: mockUser.id,
      });

      await deleteNotifications();

      expect(await Notification.count()).toBe(0);
      expect(await NotificationUserState.count()).toBe(0);
    });
  });

  describe('hideUsers', () => {
    it('transforms user names and emails in the Users table', async () => {
      await hideUsers([mockUser.id]);
      const transformedMockUser = await User.findOne({ where: { id: mockUser.id } });
      expect(transformedMockUser.email).not.toBe(mockUser.email);
      expect(transformedMockUser.hsesUsername).not.toBe(mockUser.hsesUsername);
      expect(transformedMockUser.name).not.toBe(mockUser.name);
      expect(transformedMockUser.phoneNumber).not.toBe(mockUser.phoneNumber);
    });
  });

  describe('hideRecipientsGrants', () => {
    afterAll(async () => {
      await destroyMonitoringData();
    });

    it('transforms recipient names in the Recipients table', async () => {
      await hideRecipientsGrants(reportObject.imported.granteeName);

      const transformedRecipient = await Recipient.findOne({ where: { id: RECIPIENT_ID_ONE } });
      expect(transformedRecipient.name).not.toBe('Agency One, Inc.');
    });

    it('transforms grant numbers in the Grants table', async () => {
      await hideRecipientsGrants(reportObject.imported.granteeName);

      const transformedGrant = await Grant.findOne({ where: { recipientId: RECIPIENT_ID_ONE } });
      expect(transformedGrant.number).not.toBe(GRANT_NUMBER_ONE);
    });

    it('transforms program specialist name and email in the Grants table', async () => {
      await hideRecipientsGrants(reportObject.imported.granteeName);

      const transformedGrant = await Grant.findOne({ where: { recipientId: RECIPIENT_ID_ONE } });
      expect(transformedGrant.id).toBe(GRANT_ID_ONE);
      const transformedMockManager = await User.findOne({ where: { id: mockManager.id } });

      expect(transformedGrant.programSpecialistName).toBe(transformedMockManager.name);
      expect(transformedGrant.programSpecialistEmail).toBe(transformedMockManager.email);
    });

    it('handles generated specialist names containing single quotes', async () => {
      await Grant.update(
        {
          // earlier tests already anonymized this grant's number, so restore it to be selected
          number: '01GN011411',
          grantSpecialistName: 'Quote Tester',
          grantSpecialistEmail: 'quote.tester@apostrophe.test',
        },
        { where: { id: GRANT_ID_TWO } }
      );
      const fullNameSpy = jest.spyOn(faker.person, 'fullName').mockReturnValue("Dana O'Keefe");

      try {
        await hideRecipientsGrants(reportObject.imported.granteeName);
      } finally {
        fullNameSpy.mockRestore();
      }

      const transformedGrant = await Grant.findOne({ where: { id: GRANT_ID_TWO } });
      expect(transformedGrant.grantSpecialistName).toBe("Dana O'Keefe");
    });

    it('updates grant numbers in the GrantNumberLink table', async () => {
      const grantNumberLinkRecordBefore = await GrantNumberLink.findOne({
        where: { grantId: GRANT_ID_ONE },
      });

      expect(grantNumberLinkRecordBefore.grantId).toBe(GRANT_ID_ONE);

      await hideRecipientsGrants(reportObject.imported.granteeName);

      const grantNumberLinkRecord = await GrantNumberLink.findOne({
        where: { grantId: GRANT_ID_ONE },
      });

      expect(grantNumberLinkRecord.grantNumber).not.toBe(GRANT_NUMBER_ONE);
      expect(grantNumberLinkRecord.grantId).toBe(GRANT_ID_ONE);
    });

    it('updates grant numbers in the MonitoringReviewGrantee table', async () => {
      await hideRecipientsGrants(reportObject.imported.granteeName);

      // Verify that no record with the old grant number exists anymore
      const monitoringReviewGranteeRecord = await MonitoringReviewGrantee.findOne({
        where: { grantNumber: GRANT_NUMBER_ONE },
      });

      expect(monitoringReviewGranteeRecord).toBeNull();

      // Verify that no record with the old grant number exists anymore
      const monitoringClassSummaryRecord = await MonitoringClassSummary.findOne({
        where: { grantNumber: GRANT_NUMBER_ONE },
      });

      expect(monitoringClassSummaryRecord).toBeNull();
    });
  });

  describe('email and communication logs', () => {
    const NOTE_PLACEHOLDER = 'Lorem ipsum dolor sit amet.';
    const mailerLogIds = [];
    let communicationLog;

    const createMailerLog = async (values) => {
      const log = await MailerLogs.create({
        jobId: 'processDataTest',
        emailTo: [],
        action: EMAIL_ACTIONS.NEEDS_ACTION,
        subject: 'Activity Report R01-AR-1: Changes requested',
        activityReports: [],
        success: true,
        ...values,
      });
      mailerLogIds.push(log.id);
      return log;
    };

    afterAll(async () => {
      await MailerLogs.destroy({ where: { id: mailerLogIds } });
      if (communicationLog) await CommunicationLog.destroy({ where: { id: communicationLog.id } });
    });

    it('replaces addresses, names and notes and keeps the other fields', async () => {
      // Start from an already anonymized address, as when a processed database is processed again
      await User.update(
        { email: 'no-send_previous.user3000@example.test' },
        { where: { id: mockUser.id } }
      );
      const [userBefore, managerBefore] = await Promise.all([
        User.findByPk(mockUser.id),
        User.findByPk(mockManager.id),
      ]);
      const report = await ActivityReport.create(reportObject);
      const longRecipientNames = Array.from({ length: 20 }, (_, i) => `Real Agency ${i}`).join(
        ', '
      );
      const [changesRequested, oldApproved, truncatedApproved, currentApproved] = await Promise.all(
        [
          createMailerLog({
            emailTo: [
              userBefore.email,
              ` ${managerBefore.email.toUpperCase()} `,
              'outside.person@recipient.test',
              '',
            ],
            subject: `Activity Report R01-AR-1: Changes requested by ${managerBefore.name}`,
            activityReports: [report.id],
            result: {
              messageId: '<message@test>',
              accepted: [userBefore.email],
              envelope: { to: [userBefore.email] },
            },
          }),
          // Older recipient report approved subjects started with the recipients' names
          createMailerLog({
            action: EMAIL_ACTIONS.RECIPIENT_REPORT_APPROVED,
            subject: 'Example Real Agency: Activity Report approved in TTA Hub',
          }),
          createMailerLog({
            action: EMAIL_ACTIONS.RECIPIENT_REPORT_APPROVED,
            subject: `${longRecipientNames}: Activity Report approved in TTA Hub`.slice(0, 255),
          }),
          createMailerLog({
            action: EMAIL_ACTIONS.RECIPIENT_REPORT_APPROVED,
            subject: 'Activity Report R01-AR-2: Approved',
          }),
        ]
      );
      communicationLog = await CommunicationLog.create({
        userId: mockUser.id,
        data: {
          notes: '<p>Called Realperson 王小明 and José Núñez about enrollment</p>',
          note: '王小明',
          authorName: userBefore.name,
          author: { name: userBefore.name, label: userBefore.name, value: mockUser.id },
          otherStaff: [
            { value: String(mockManager.id), label: managerBefore.name },
            { value: 'notanid', label: 'Realperson' },
          ],
          recipientNextSteps: [
            { note: 'José Núñez follows up', completeDate: '01/02/2026' },
            { note: '', completeDate: '01/04/2026' },
          ],
          specialistNextSteps: [{ note: '王小明 sends notes', completeDate: '01/03/2026' }],
          purpose: 'Monitoring',
          regionId: '1',
        },
      });

      await processData(report);

      const [user, manager, comm, ...logs] = await Promise.all([
        User.findByPk(mockUser.id),
        User.findByPk(mockManager.id),
        CommunicationLog.findByPk(communicationLog.id),
        ...[changesRequested, oldApproved, truncatedApproved, currentApproved].map(({ id }) =>
          MailerLogs.findByPk(id)
        ),
      ]);
      const [mailer, oldApprovedAfter, truncatedApprovedAfter, currentApprovedAfter] = logs;

      // Hub users get their new email, even when the old one was already a no-send_ address, so
      // lookups by user email still match
      expect(user.email).not.toBe(userBefore.email);
      expect(mailer.emailTo[0]).toBe(user.email);
      expect(mailer.emailTo[1]).toBe(manager.email);
      expect(mailer.emailTo[2]).toMatch(/^no-send_[0-9a-f]{32}@example\.com$/);
      expect(mailer.emailTo[3]).toBe('');
      expect(mailer.subject).toBe(`Activity Report R01-AR-1: Changes requested by ${manager.name}`);
      expect(mailer.result).toEqual({ messageId: '<message@test>' });
      expect(mailer.action).toBe(EMAIL_ACTIONS.NEEDS_ACTION);
      expect(oldApprovedAfter.subject).toBe('Activity Report approved in TTA Hub');
      expect(truncatedApprovedAfter.subject).toBe('Activity Report approved in TTA Hub');
      expect(currentApprovedAfter.subject).toBe('Activity Report R01-AR-2: Approved');
      expect(await countUnanonymizedMailerLogs()).toBe(0);

      const { data } = comm;
      expect(data.notes).toBe(`<p>${NOTE_PLACEHOLDER}</p>`);
      expect(data.note).toBe(NOTE_PLACEHOLDER);
      expect(data.authorName).toBe(user.name);
      expect(data.author).toEqual({ name: user.name, label: user.name, value: mockUser.id });
      expect(data.otherStaff).toEqual([
        { value: String(mockManager.id), label: manager.name },
        { value: 'notanid', label: 'Unknown Name' },
      ]);
      expect(data.recipientNextSteps).toEqual([
        { note: NOTE_PLACEHOLDER, completeDate: '01/02/2026' },
        { note: '', completeDate: '01/04/2026' },
      ]);
      expect(data.specialistNextSteps).toEqual([
        { note: NOTE_PLACEHOLDER, completeDate: '01/03/2026' },
      ]);
      expect(data.purpose).toBe('Monitoring');
      expect(data.regionId).toBe('1');
    });

    it('uses the final email when a user changes after hideUsers, as bootstrapUsers does', async () => {
      const userBefore = await User.findByPk(mockCollaboratorTwo.id);
      const log = await createMailerLog({ emailTo: [userBefore.email] });

      await hideUsers([mockCollaboratorTwo.id]);
      const finalEmail = 'no-send_bootstrapped.user3003@example.test';
      await User.update({ email: finalEmail }, { where: { id: mockCollaboratorTwo.id } });
      await hideMailerLogs();

      const logAfter = await MailerLogs.findByPk(log.id);
      expect(logAfter.emailTo).toEqual([finalEmail]);
    });
  });

  describe('hideProgramPersonnel', () => {
    const PROGRAM_ID = 88889;
    const OTHER_PROGRAM_ID = 88890;
    const realDirector = {
      grantId: GRANT_ID_ONE,
      programId: PROGRAM_ID,
      role: 'director',
      prefix: 'Dr.',
      firstName: 'Realfirst',
      lastName: 'Reallast',
      suffix: 'Jr.',
      title: 'Program Director',
      email: 'real.director@recipient.test',
      active: true,
    };
    let personnel = [];

    beforeAll(async () => {
      // Clear rows left by an aborted run, so the fixtures below start clean
      await ProgramPersonnel.destroy({ where: { programId: [PROGRAM_ID, OTHER_PROGRAM_ID] } });
      await Promise.all([
        Program.upsert({
          id: PROGRAM_ID,
          grantId: GRANT_ID_ONE,
          programType: 'HS',
          status: 'Active',
        }),
        Program.upsert({
          id: OTHER_PROGRAM_ID,
          grantId: GRANT_ID_TWO,
          programType: 'HS',
          status: 'Active',
        }),
      ]);
      // Bypass the bulk create hook, which would repoint mapsTo across these rows
      personnel = await Promise.all([
        ProgramPersonnel.create(realDirector),
        ProgramPersonnel.create({
          ...realDirector,
          role: 'cfo',
          title: 'Chief Financial Officer',
          active: false,
        }),
        ProgramPersonnel.create({
          ...realDirector,
          role: 'policy council chair',
          firstName: 'Otherfirst',
          lastName: null,
          email: null,
          suffix: null,
        }),
        ProgramPersonnel.create({
          ...realDirector,
          role: 'ehs director',
          email: '',
        }),
        // The same person after an email change
        ProgramPersonnel.create({
          ...realDirector,
          email: 'new.director@recipient.test',
          active: false,
        }),
        // Two unrelated people on the same grant with only a matching last name
        ProgramPersonnel.create({
          ...realDirector,
          role: 'cfo',
          firstName: null,
          lastName: 'Sharedlast',
          email: 'first.sharedlast@recipient.test',
        }),
        ProgramPersonnel.create({
          ...realDirector,
          role: 'policy council chair',
          firstName: null,
          lastName: 'Sharedlast',
          email: 'second.sharedlast@recipient.test',
        }),
        // An unrelated person with the same name on another grant
        ProgramPersonnel.create({
          ...realDirector,
          grantId: GRANT_ID_TWO,
          programId: OTHER_PROGRAM_ID,
          email: 'namesake@other.test',
        }),
      ]);
    });

    afterAll(async () => {
      await ProgramPersonnel.destroy({ where: { programId: [PROGRAM_ID, OTHER_PROGRAM_ID] } });
      await Program.destroy({ where: { id: [PROGRAM_ID, OTHER_PROGRAM_ID] } });
    });

    it('replaces names and emails and keeps the other fields', async () => {
      await hideProgramPersonnel();

      const [director, cfo, chair, blankEmail, newEmail, lastOnlyOne, lastOnlyTwo, namesake] =
        await Promise.all(personnel.map(({ id }) => ProgramPersonnel.findByPk(id)));

      expect(director.firstName).not.toBe(realDirector.firstName);
      expect(director.lastName).not.toBe(realDirector.lastName);
      expect(director.email).not.toBe(realDirector.email);
      expect(director.email.startsWith('no-send_')).toBe(true);
      expect(director.suffix).toBeNull();
      expect(director.prefix).toBe(realDirector.prefix);
      expect(director.title).toBe(realDirector.title);
      expect(director.role).toBe(realDirector.role);
      expect(director.grantId).toBe(GRANT_ID_ONE);
      expect(director.active).toBe(true);

      // The same real person keeps one fake identity across rows
      expect(cfo.firstName).toBe(director.firstName);
      expect(cfo.lastName).toBe(director.lastName);
      expect(cfo.email).toBe(director.email);

      // Empty fields stay empty
      expect(chair.firstName).not.toBe('Otherfirst');
      expect(chair.lastName).toBeNull();
      expect(chair.email).toBeNull();
      expect(blankEmail.email).toBe('');

      // Rows without an email or with a changed email keep the person's identity
      expect(blankEmail.firstName).toBe(director.firstName);
      expect(blankEmail.lastName).toBe(director.lastName);
      expect(newEmail.firstName).toBe(director.firstName);
      expect(newEmail.lastName).toBe(director.lastName);
      expect(newEmail.email).toBe(director.email);

      // A shared last name alone does not merge people with different emails
      expect(lastOnlyOne.firstName).toBeNull();
      expect(lastOnlyOne.email).not.toBe(lastOnlyTwo.email);
      expect(lastOnlyOne.email.startsWith('no-send_')).toBe(true);
      expect(lastOnlyTwo.email.startsWith('no-send_')).toBe(true);

      // An unrelated namesake on another grant gets a separate identity
      expect(namesake.email).not.toBe(director.email);
      expect(namesake.email.startsWith('no-send_')).toBe(true);
    });

    it('leaves no real email that the verifier would flag', async () => {
      await hideProgramPersonnel();

      expect(await countUnanonymizedProgramPersonnel()).toBe(0);
    });
  });

  describe('processCitationGrantNumbers', () => {
    const TEST_RECIP_ID = 99001;
    const TEST_GRANT_ID = 99002;
    const TEST_GRANT_NUMBER = '01GN099002';
    const TEST_RECIP_NAME = 'Test Recip';
    const TEST_FINDING_ID = 'FINDING-099002';
    const TEST_REVIEW_NAME = 'REVIEW!!!';

    const createCitationFixture = async ({ findingId, grantNumber, grantId = TEST_GRANT_ID }) => {
      const report = await ActivityReport.create(reportObject);
      const objective = await Objective.create({
        title: `Objective ${findingId}`,
        status: 'In Progress',
      });
      const aro = await ActivityReportObjective.create({
        activityReportId: report.id,
        objectiveId: objective.id,
      });
      const normalizedCitation = await Citation.create({
        mfid: Math.floor(Math.random() * 900000) + 100000,
        finding_uuid: findingId,
        citation: 'Citation',
        raw_finding_type: 'Deficiency',
        calculated_finding_type: 'Deficiency',
      });
      const citation = await ActivityReportObjectiveCitation.create({
        activityReportObjectiveId: aro.id,
        citationId: normalizedCitation.id,
        name: 'Citation',
        citation: 'Citation',
        findingId,
        grantId,
        grantNumber,
        reviewName: TEST_REVIEW_NAME,
        standardId: 1,
        findingType: 'Deficiency',
        findingSource: 'Monitoring',
        acro: 'DEF',
        severity: 2,
        reportDeliveryDate: '2025-01-10',
        monitoringFindingStatusName: 'Open',
      });

      return {
        report,
        objective,
        aro,
        normalizedCitation,
        citation,
      };
    };

    const destroyCitationFixture = async ({
      report,
      objective,
      aro,
      normalizedCitation,
      citation,
    }) => {
      await ActivityReportObjectiveCitation.destroy({ where: { id: citation.id } });
      await Citation.destroy({ where: { id: normalizedCitation.id }, force: true });
      await ActivityReportObjective.destroy({ where: { id: aro.id } });
      await Objective.destroy({ where: { id: objective.id } });
      await NextStep.destroy({ where: { activityReportId: report.id } });
      await ActivityRecipient.destroy({ where: { activityReportId: report.id } });
      await ActivityReport.destroy({ where: { id: report.id } });
    };

    beforeAll(async () => {
      await Recipient.findOrCreate({
        where: { id: TEST_RECIP_ID },
        defaults: {
          id: TEST_RECIP_ID,
          name: TEST_RECIP_NAME,
          uei: 'TESTUEI99001',
        },
      });

      await Grant.findOrCreate({
        where: { id: TEST_GRANT_ID },
        defaults: {
          id: TEST_GRANT_ID,
          number: TEST_GRANT_NUMBER,
          recipientId: TEST_RECIP_ID,
          regionId: 1,
          status: 'Active',
          startDate: new Date(),
          endDate: new Date(),
        },
      });
      await GrantNumberLink.findOrCreate({
        where: { grantId: TEST_GRANT_ID },
        defaults: {
          grantId: TEST_GRANT_ID,
          grantNumber: TEST_GRANT_NUMBER,
        },
      });
    });

    afterAll(async () => {
      await GrantNumberLink.destroy({
        where: { grantId: TEST_GRANT_ID },
        force: true,
        individualHooks: true,
      });
      await Grant.unscoped().destroy({
        where: { id: TEST_GRANT_ID },
        force: true,
        individualHooks: true,
      });
      await Recipient.unscoped().destroy({
        where: { id: TEST_RECIP_ID },
        force: true,
      });
    });
    it('obfuscates flattened citation grant numbers', async () => {
      const grantBefore = await Grant.findOne({ where: { id: TEST_GRANT_ID }, raw: true });
      const grantNumberBefore = grantBefore.number;
      const findingId = `${TEST_FINDING_ID}-${uuidv4()}`;
      const fixture = await createCitationFixture({
        findingId,
        grantNumber: grantNumberBefore,
      });
      const obfuscated = `99GN${String(TEST_GRANT_ID).padStart(6, '0')}`;

      try {
        await sequelize.transaction(async (transaction) => {
          await convertGrantNumberCreate();
          await Grant.update({ number: obfuscated }, { where: { id: TEST_GRANT_ID }, transaction });
          await processCitationGrantNumbers();
          await convertGrantNumberDrop();
        });

        const row = await ActivityReportObjectiveCitation.findOne({
          where: { id: fixture.citation.id },
        });

        expect(row).toBeTruthy();
        expect(row.grantNumber).not.toBe(grantNumberBefore);
        expect(row.grantNumber).toBe(obfuscated);
      } finally {
        await Grant.update({ number: grantNumberBefore }, { where: { id: TEST_GRANT_ID } });
        await destroyCitationFixture(fixture);
      }
    });

    it('keeps grant numbers non-null when no grant mapping exists', async () => {
      const findingId = `${TEST_FINDING_ID}-UNMAPPED-${uuidv4()}`;
      const fixture = await createCitationFixture({
        findingId,
        grantId: 123456789,
        grantNumber: `UNMAPPED-${uuidv4()}`,
      });

      try {
        await sequelize.transaction(async () => {
          await convertGrantNumberCreate();
          await processCitationGrantNumbers();
          await convertGrantNumberDrop();
        });

        const row = await ActivityReportObjectiveCitation.findOne({
          where: { id: fixture.citation.id },
          raw: true,
        });
        expect(row).toBeTruthy();
        expect(row.grantNumber).toBe('UnknownGrant');
      } finally {
        await destroyCitationFixture(fixture);
      }
    });
  });

  describe('bootstrapUsers', () => {
    it('creates a user if it does not exist', async () => {
      await bootstrapUsers();

      const user = await User.findOne({ where: { hsesUserId: '51113' } });

      expect(user.homeRegionId).toBe(14);
    });

    it('gives permissions to users', async () => {
      await bootstrapUsers();

      const user = await User.findOne({ where: { hsesUserId: '51113' } });
      const userPermissions = await Permission.findAll({ where: { userId: user.id } });
      expect(userPermissions.length).toBe(16);
    });

    it('gives the all-permissions test user every scope except admin and TTA approver scopes', async () => {
      await bootstrapUsers();

      const user = await User.findOne({ where: { hsesUserId: '53137' } });
      const userPermissions = await Permission.findAll({ where: { userId: user.id } });
      const scopeIds = new Set(userPermissions.map((p) => p.scopeId));

      expect(scopeIds.has(SCOPES.ADMIN)).toBe(false);
      expect(scopeIds.has(SCOPES.APPROVE_TTA_REQUESTS)).toBe(false);
      expect(scopeIds.has(SCOPES.BACKUP_APPROVE_TTA_REQUESTS)).toBe(false);
      expect(scopeIds.has(SCOPES.REVIEW_TTA_REQUESTS)).toBe(true);
    });

    it('repoints grant specialists to the updated bootstrapped user', async () => {
      const user = await User.findOne({ where: { hsesUserId: '51113' } });
      const anonymizedEmail = 'no-send_bootstrap.specialist@test.com';
      await user.update({ email: anonymizedEmail });
      await Grant.update(
        {
          programSpecialistName: 'Anonymized Name',
          programSpecialistEmail: anonymizedEmail.toUpperCase(),
          grantSpecialistName: 'Anonymized Name',
          grantSpecialistEmail: anonymizedEmail,
        },
        { where: { id: GRANT_ID_TWO } }
      );

      await bootstrapUsers();

      const grant = await Grant.findOne({ where: { id: GRANT_ID_TWO } });
      expect(grant.programSpecialistName).toBe('Kelly tta');
      expect(grant.programSpecialistEmail).toBe('kelly.born@adhocteam.us');
      expect(grant.grantSpecialistName).toBe('Kelly tta');
      expect(grant.grantSpecialistEmail).toBe('kelly.born@adhocteam.us');
    });
  });

  describe('convertName', () => {
    it('handles a program specialist not in the hub', async () => {
      const name = await convertName('test', 'test@test.com');
      expect(name).toStrictEqual({
        email: expect.any(String),
        id: expect.any(Number),
        name: expect.any(String),
      });
    });

    it('maps a program specialist to their anonymized user regardless of email casing', async () => {
      await User.update(
        { email: mockCollaboratorOne.email },
        { where: { id: mockCollaboratorOne.id } }
      );
      await hideUsers([mockCollaboratorOne.id]);
      const transformedUser = await User.findOne({ where: { id: mockCollaboratorOne.id } });

      const specialist = convertName('Some Name', ` ${mockCollaboratorOne.email.toUpperCase()} `);
      expect(specialist.id).toBe(mockCollaboratorOne.id);
      expect(specialist.name).toBe(transformedUser.name);
      expect(specialist.email).toBe(transformedUser.email);
    });

    it('gives each specialist not in the hub their own consistent identity', () => {
      const first = convertName('First Person', 'first.person@test.com');
      const second = convertName('Second Person', 'second.person@test.com');
      const firstAgain = convertName('First Person', 'First.Person@test.com');

      expect(first).not.toEqual(second);
      expect(firstAgain).toBe(first);
      expect(first.email).not.toBe('first.person@test.com');
    });

    it('handles a program specialist without an email', () => {
      const specialist = convertName('No Email', null);
      expect(specialist.name).not.toBe('No Email');
      expect(specialist.email).toBeNull();
    });
  });
});
