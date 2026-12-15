import { faker } from '@faker-js/faker';
import { REPORT_STATUSES, TRAINING_REPORT_STATUSES } from '@ttahub/common';
import {
  trSessionResubmitted,
  trSessionSubmittedForApproval,
  trSessionSubmittedToCollaborators,
} from '../lib/mailer';
import { auditLogger } from '../logger';
import db, {
  Grant,
  Recipient,
  SessionReportPilot,
  SessionReportPilotFile,
  SessionReportPilotSupportingAttachment,
} from '../models';
import { createGoal, createGrant, createRecipient, createUser, destroyGoal } from '../testUtils';
import * as eventService from './event';
import { createEvent, destroyEvent } from './event';
import { removeOrphanedFiles } from './files';
import {
  archiveSessionNeedsActionNotifications,
  archiveSessionSubmittedNotifications,
  createNotificationForSessionSubmittedCollaborators,
  createSessionNeedsActionNotification,
  createSessionNeedsActionNotificationForCollaborators,
  createSessionNeedsActionNotificationForPocs,
  createSessionResubmittedNotifications,
  createSessionSubmittedNotification,
} from './notifications/trainingReport';
import {
  createSession,
  destroySession,
  findSessionById,
  findSessionHelper,
  findSessionsByEventId,
  getPossibleSessionParticipants,
  getSessionReports,
  getSessionReportsByRecipient,
  isFacilitationChange,
  resetSessionCompletion,
  updateSession,
  validateFields,
} from './sessionReports';

jest.mock('bull');
jest.mock('./files', () => ({
  ...jest.requireActual('./files'),
  removeOrphanedFiles: jest.fn(),
}));
jest.mock('../lib/mailer', () => ({
  trCollaboratorAdded: jest.fn(),
  trEventComplete: jest.fn(),
  trOwnerAdded: jest.fn(),
  trPocAdded: jest.fn(),
  trSessionResubmitted: jest.fn(),
  trSessionSubmittedForApproval: jest.fn(),
  trSessionSubmittedToCollaborators: jest.fn(),
}));
jest.mock('./notifications/trainingReport', () => ({
  ...jest.requireActual('./notifications/trainingReport'),
  archiveSessionNeedsActionNotifications: jest.fn(),
  archiveSessionSubmittedNotifications: jest.fn(),
  createNotificationForSessionSubmittedCollaborators: jest.fn(),
  createSessionNeedsActionNotification: jest.fn(),
  createSessionNeedsActionNotificationForCollaborators: jest.fn(),
  createSessionNeedsActionNotificationForPocs: jest.fn(),
  createSessionResubmittedNotifications: jest.fn(),
  createSessionSubmittedNotification: jest.fn(),
}));

describe('session reports service', () => {
  let event;

  const eventId = 'R01-PD-99_888';

  beforeAll(async () => {
    const eventData = {
      ownerId: 99_888,
      regionId: 99_888,
      pocIds: [18],
      collaboratorIds: [18],
      data: {
        eventId,
      },
    };
    const created = await createEvent(eventData);
    event = created;
  });

  afterAll(async () => {
    await destroyEvent(event.id);
    await db.sequelize.close();
  });

  describe('createSession', () => {
    it('works', async () => {
      const created = await createSession({ eventId: event.id, data: { card: 'ace' } });

      expect(created).toMatchObject({
        id: expect.anything(),
        eventId,
      });

      await destroySession(created.id);
    });

    it('throws an error when the event is not found', async () => {
      await expect(createSession({ eventId: 999999, data: { card: 'ace' } })).rejects.toThrow(
        'Event with id 999999 not found'
      );
    });

    it('does not persist hydrated event or approver associations into data', async () => {
      const created = await createSession({
        eventId: event.id,
        data: {
          card: 'ace',
          event: { id: event.id, data: { eventId } },
          approver: { id: 18, name: 'An Approver' },
        },
      });

      expect(created.data.card).toBe('ace');
      expect(created.data.event).toBeUndefined();
      expect(created.data.approver).toBeUndefined();

      await destroySession(created.id);
    });
  });

  describe('createSession additionalRegions', () => {
    let createdEvent;
    let createdEventWithoutAdditionalRegions;
    let createdSession;
    let createdSessionWithoutAdditionalRegions;

    beforeAll(async () => {
      createdEvent = await createEvent({
        ownerId: faker.number.int({ min: 0, max: 99999 }),
        regionId: faker.number.int({ min: 0, max: 99999 }),
        pocIds: [18],
        collaboratorIds: [18],
        data: {
          eventId: `R${faker.number.int({ min: 0, max: 99999 })}-PD-${faker.number.int({ min: 0, max: 99999 })}`,
          additionalRegions: ['11', '12'],
        },
      });

      createdEventWithoutAdditionalRegions = await createEvent({
        ownerId: faker.number.int({ min: 0, max: 99999 }),
        regionId: faker.number.int({ min: 0, max: 99999 }),
        pocIds: [18],
        collaboratorIds: [18],
        data: {
          eventId: `R${faker.number.int({ min: 0, max: 99999 })}-PD-${faker.number.int({ min: 0, max: 99999 })}`,
        },
      });
    });

    afterAll(async () => {
      if (createdSession) {
        await destroySession(createdSession.id);
      }

      if (createdSessionWithoutAdditionalRegions) {
        await destroySession(createdSessionWithoutAdditionalRegions.id);
      }

      await destroyEvent(createdEvent.id);
      await destroyEvent(createdEventWithoutAdditionalRegions.id);
    });

    it('copies additionalRegions from the event into the created session data', async () => {
      createdSession = await createSession({ eventId: createdEvent.id, data: { card: 'ace' } });

      expect(createdSession.data.additionalRegions).toEqual(['11', '12']);
    });

    it('defaults additionalRegions to an empty array when the event does not define it', async () => {
      createdSessionWithoutAdditionalRegions = await createSession({
        eventId: createdEventWithoutAdditionalRegions.id,
        data: { card: 'ace' },
      });

      expect(createdSessionWithoutAdditionalRegions.data.additionalRegions).toEqual([]);
    });
  });

  describe('updateSession', () => {
    it('works', async () => {
      const created = await createSession({ eventId: event.id, data: {} });

      const updatedData = {
        eventId,
        data: {
          harry: 'potter',
        },
      };
      const updated = await updateSession(created.id, updatedData);

      expect(updated).toMatchObject({
        eventId,
        data: updatedData.data,
      });

      await destroySession(created.id);
    });

    it('creates a new Session when the id cannot be found', async () => {
      const found = await findSessionById(99_999);
      expect(found).toBeNull();

      // The route authorizes by the event's display ID, so the fallback must resolve it the same way
      const updatedData = { eventId, data: { harry: 'potter' } };
      const updated = await updateSession(99_999, updatedData);

      expect(updated).toMatchObject({
        id: expect.anything(),
        eventId,
        data: updatedData.data,
      });

      await destroySession(updated.id);
    });

    it('throws when creating a fallback session for an unknown event display ID', async () => {
      await expect(
        updateSession(99_999, { eventId: 'R01-PD-DOES-NOT-EXIST', data: {} })
      ).rejects.toThrow('Event with display ID R01-PD-DOES-NOT-EXIST not found');
    });

    it('throws a clear error without writing when the saved event cannot be loaded', async () => {
      const created = await createSession({ eventId: event.id, data: { harry: 'potter' } });
      const spy = jest.spyOn(eventService, 'findEventByDbId').mockResolvedValueOnce(null);

      try {
        await expect(
          updateSession(created.id, { eventId, data: { harry: 'granger' } })
        ).rejects.toThrow(`Event with database ID ${event.id} for session ${created.id} not found`);

        const stored = await SessionReportPilot.findByPk(created.id);
        expect(stored.data.harry).toBe('potter');
      } finally {
        spy.mockRestore();
        await destroySession(created.id);
      }
    });

    it('never moves a session to the event supplied by the client', async () => {
      const otherEventId = `R01-PD-${faker.number.int({ min: 100_000, max: 999_999 })}`;
      const otherEvent = await createEvent({
        ownerId: 99_887,
        regionId: 99_887,
        pocIds: [],
        collaboratorIds: [],
        data: { eventId: otherEventId },
      });
      const created = await createSession({ eventId: event.id, data: {} });

      try {
        const updated = await updateSession(created.id, {
          eventId: otherEventId,
          data: { harry: 'potter' },
        });

        expect(updated.eventId).toBe(eventId);
        const stored = await SessionReportPilot.findByPk(created.id);
        expect(stored.eventId).toBe(event.id);
      } finally {
        await destroySession(created.id);
        await destroyEvent(otherEvent.id);
      }
    });

    it('strips hydrated event and approver associations from incoming data', async () => {
      const created = await createSession({ eventId: event.id, data: { harry: 'potter' } });

      const updated = await updateSession(created.id, {
        eventId,
        data: {
          harry: 'potter',
          event: { id: event.id, data: { eventId } },
          approver: { id: 18, name: 'An Approver' },
        },
      });

      expect(updated.data.harry).toBe('potter');
      expect(updated.data.event).toBeUndefined();
      expect(updated.data.approver).toBeUndefined();

      await destroySession(created.id);
    });

    // Schema validation lives in the route middleware
    // (src/routes/sessionReports/middleware.ts), not here. A legacy key already
    // stored on a session must survive a partial save that does not mention it,
    // because the form only ever sends one role's subset of the fields.
    it('keeps a stored legacy key when merging a partial update', async () => {
      const created = await createSession({
        eventId: event.id,
        data: { sessionName: 'original', someLegacyKeyNoLongerInTheForm: 'still here' },
      });

      const updated = await updateSession(created.id, {
        eventId,
        data: { sessionName: 'renamed' },
      });

      expect(updated.data.sessionName).toBe('renamed');
      expect(updated.data.someLegacyKeyNoLongerInTheForm).toBe('still here');

      await destroySession(created.id);
    });
  });

  describe('updateSession session needs action notification', () => {
    let needsActionEvent;
    let approver;
    const needsActionEventId = `R01-PD-${faker.number.int({ min: 800_000, max: 899_999 })}`;

    beforeAll(async () => {
      [needsActionEvent, approver] = await Promise.all([
        createEvent({
          ownerId: faker.number.int({ min: 0, max: 99999 }),
          regionId: 1,
          pocIds: [],
          collaboratorIds: [],
          data: { eventId: needsActionEventId },
        }),
        createUser({}),
      ]);
    });

    afterAll(async () => {
      await destroyEvent(needsActionEvent.id);
      await db.User.destroy({ where: { id: approver.id } });
    });

    beforeEach(() => {
      jest.clearAllMocks();
    });

    // A submitted session waiting on the approver
    const createSubmittedSession = async () => {
      const created = await createSession({
        eventId: needsActionEvent.id,
        data: { sessionName: 'Opening session', pocComplete: true, collabComplete: true },
      });
      await SessionReportPilot.update({ approverId: approver.id }, { where: { id: created.id } });
      return created;
    };

    const requestChanges = (id) =>
      updateSession(id, {
        eventId: needsActionEventId,
        data: { status: REPORT_STATUSES.NEEDS_ACTION },
      });

    const resubmit = (id) =>
      updateSession(id, {
        eventId: needsActionEventId,
        data: { collabComplete: true, status: TRAINING_REPORT_STATUSES.IN_PROGRESS },
      });

    it('notifies the owner when the approver requests changes', async () => {
      const created = await createSubmittedSession();

      await requestChanges(created.id);

      expect(createSessionNeedsActionNotification).toHaveBeenCalledTimes(1);
      expect(createSessionNeedsActionNotification).toHaveBeenCalledWith(
        expect.objectContaining({ eventId: needsActionEventId }),
        expect.objectContaining({
          id: created.id,
          approverId: approver.id,
          data: expect.objectContaining({ sessionName: 'Opening session' }),
        })
      );
      expect(createSessionNeedsActionNotificationForCollaborators).toHaveBeenCalledTimes(1);
      expect(createSessionNeedsActionNotificationForCollaborators).toHaveBeenCalledWith(
        expect.objectContaining({ eventId: needsActionEventId }),
        expect.objectContaining({ id: created.id, approverId: approver.id })
      );
      // TR-4e
      expect(createSessionNeedsActionNotificationForPocs).toHaveBeenCalledTimes(1);
      expect(createSessionNeedsActionNotificationForPocs).toHaveBeenCalledWith(
        expect.objectContaining({ eventId: needsActionEventId }),
        expect.objectContaining({ id: created.id, approverId: approver.id })
      );
      expect(archiveSessionNeedsActionNotifications).not.toHaveBeenCalled();

      await destroySession(created.id);
    });

    it('still notifies the owner when the collaborator notification fails', async () => {
      createSessionNeedsActionNotificationForCollaborators.mockRejectedValueOnce(new Error('boom'));
      const created = await createSubmittedSession();

      const updated = await requestChanges(created.id);

      expect(updated.data.status).toBe(REPORT_STATUSES.NEEDS_ACTION);
      expect(createSessionNeedsActionNotification).toHaveBeenCalledTimes(1);

      await destroySession(created.id);
    });

    it('stamps needsActionAt for the TR-22 digest on each request for changes only', async () => {
      const created = await createSubmittedSession();
      const before = new Date();

      await requestChanges(created.id);
      const first = await SessionReportPilot.findByPk(created.id);
      expect(first.needsActionAt).toBeInstanceOf(Date);
      expect(first.needsActionAt.getTime()).toBeGreaterThanOrEqual(before.getTime() - 1000);

      // a save while still in needs action keeps the timestamp
      await updateSession(created.id, {
        eventId: needsActionEventId,
        data: { sessionName: 'Renamed' },
      });
      const unchanged = await SessionReportPilot.findByPk(created.id);
      expect(unchanged.needsActionAt.getTime()).toBe(first.needsActionAt.getTime());

      // resubmitting and requesting changes again moves it forward
      await resubmit(created.id);
      await requestChanges(created.id);
      const second = await SessionReportPilot.findByPk(created.id);
      expect(second.needsActionAt.getTime()).toBeGreaterThanOrEqual(first.needsActionAt.getTime());

      await destroySession(created.id);
    });

    it('does not notify again while the session stays in needs action', async () => {
      const created = await createSubmittedSession();
      await requestChanges(created.id);
      jest.clearAllMocks();

      await updateSession(created.id, {
        eventId: needsActionEventId,
        data: { sessionName: 'Renamed' },
      });

      expect(createSessionNeedsActionNotification).not.toHaveBeenCalled();
      expect(createSessionNeedsActionNotificationForCollaborators).not.toHaveBeenCalled();
      expect(createSessionNeedsActionNotificationForPocs).not.toHaveBeenCalled();
      expect(archiveSessionNeedsActionNotifications).not.toHaveBeenCalled();

      await destroySession(created.id);
    });

    it('archives on resubmit and notifies again on a second request for changes', async () => {
      const created = await createSubmittedSession();
      await requestChanges(created.id);

      await resubmit(created.id);
      expect(archiveSessionNeedsActionNotifications).toHaveBeenCalledWith(created.id);

      await requestChanges(created.id);
      expect(createSessionNeedsActionNotification).toHaveBeenCalledTimes(2);
      expect(createSessionNeedsActionNotificationForCollaborators).toHaveBeenCalledTimes(2);
      expect(createSessionNeedsActionNotificationForPocs).toHaveBeenCalledTimes(2);

      await destroySession(created.id);
    });

    it('notifies the approver and the team on each resubmission (TR-5a, TR-5c, TR-6c)', async () => {
      const created = await createSubmittedSession();
      const actorId = 5;

      await requestChanges(created.id);
      jest.clearAllMocks();
      await updateSession(
        created.id,
        {
          eventId: needsActionEventId,
          data: { status: TRAINING_REPORT_STATUSES.IN_PROGRESS },
        },
        undefined,
        actorId
      );

      const session = expect.objectContaining({ id: created.id, approverId: approver.id });
      expect(createSessionSubmittedNotification).toHaveBeenCalledTimes(1);
      expect(createSessionSubmittedNotification).toHaveBeenCalledWith(
        expect.objectContaining({ eventId: needsActionEventId }),
        session,
        { isResubmission: true }
      );
      // TR-5b, TR-5d and TR-6d, never TR-3b as well
      expect(trSessionResubmitted).toHaveBeenCalledTimes(1);
      expect(trSessionResubmitted).toHaveBeenCalledWith(
        expect.objectContaining({ eventId: needsActionEventId }),
        session,
        actorId
      );
      expect(trSessionSubmittedForApproval).not.toHaveBeenCalled();
      expect(createSessionResubmittedNotifications).toHaveBeenCalledTimes(1);
      expect(createSessionResubmittedNotifications).toHaveBeenCalledWith(
        expect.objectContaining({ eventId: needsActionEventId }),
        session,
        actorId
      );

      // a later save isn't another resubmission, but a second round of changes is
      await updateSession(created.id, {
        eventId: needsActionEventId,
        data: { sessionName: 'Renamed' },
      });
      expect(createSessionResubmittedNotifications).toHaveBeenCalledTimes(1);
      await requestChanges(created.id);
      await resubmit(created.id);
      expect(createSessionSubmittedNotification).toHaveBeenCalledTimes(2);
      expect(createSessionResubmittedNotifications).toHaveBeenCalledTimes(2);
      expect(trSessionResubmitted).toHaveBeenCalledTimes(2);

      await destroySession(created.id);
    });

    it('asks only the current approver to review when they changed during needs action', async () => {
      const [created, newApprover] = await Promise.all([createSubmittedSession(), createUser({})]);
      await requestChanges(created.id);
      jest.clearAllMocks();

      await updateSession(created.id, {
        eventId: needsActionEventId,
        data: { approverId: newApprover.id, status: TRAINING_REPORT_STATUSES.IN_PROGRESS },
      });

      expect(createSessionSubmittedNotification).toHaveBeenCalledTimes(1);
      expect(createSessionSubmittedNotification).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ approverId: newApprover.id }),
        { isResubmission: true }
      );
      expect(trSessionResubmitted).toHaveBeenCalledTimes(1);
      expect(trSessionResubmitted.mock.calls[0][1].approverId).toBe(newApprover.id);
      expect(trSessionSubmittedForApproval).not.toHaveBeenCalled();
      // archiving the former approver's notification must not clear the new one
      expect(archiveSessionSubmittedNotifications.mock.invocationCallOrder[0]).toBeLessThan(
        createSessionSubmittedNotification.mock.invocationCallOrder[0]
      );

      await destroySession(created.id);
      await db.User.destroy({ where: { id: newApprover.id } });
    });

    it('does not treat approving a session in needs action as a resubmission', async () => {
      const created = await createSubmittedSession();
      await requestChanges(created.id);
      jest.clearAllMocks();

      await updateSession(created.id, {
        eventId: needsActionEventId,
        data: { status: TRAINING_REPORT_STATUSES.COMPLETE },
      });

      expect(createSessionSubmittedNotification).not.toHaveBeenCalled();
      expect(createSessionResubmittedNotifications).not.toHaveBeenCalled();
      expect(trSessionResubmitted).not.toHaveBeenCalled();

      await destroySession(created.id);
    });

    it('archives when the session is deleted', async () => {
      const created = await createSubmittedSession();
      await requestChanges(created.id);
      jest.clearAllMocks();

      await destroySession(created.id);

      expect(archiveSessionNeedsActionNotifications).toHaveBeenCalledWith(created.id);
    });

    it('archives the approver notification when changes are requested or the session is approved', async () => {
      const created = await createSubmittedSession();

      await requestChanges(created.id);
      expect(archiveSessionSubmittedNotifications).toHaveBeenCalledTimes(1);
      expect(archiveSessionSubmittedNotifications).toHaveBeenCalledWith(created.id);

      await resubmit(created.id);
      expect(archiveSessionSubmittedNotifications).toHaveBeenCalledTimes(1);

      await updateSession(created.id, {
        eventId: needsActionEventId,
        data: { status: TRAINING_REPORT_STATUSES.COMPLETE },
      });
      expect(archiveSessionSubmittedNotifications).toHaveBeenCalledTimes(2);

      await destroySession(created.id);
    });

    it('records when the session is resubmitted', async () => {
      const created = await createSubmittedSession();
      await requestChanges(created.id);
      const before = new Date();

      await resubmit(created.id);

      const saved = await SessionReportPilot.findByPk(created.id);
      expect(saved.submittedAt.getTime()).toBeGreaterThanOrEqual(before.getTime() - 1000);

      await destroySession(created.id);
    });

    it('archives the approver notification when the session is deleted', async () => {
      const created = await createSubmittedSession();
      jest.clearAllMocks();

      await destroySession(created.id);

      expect(archiveSessionSubmittedNotifications).toHaveBeenCalledWith(created.id);
    });

    it('still saves the session when the notification fails', async () => {
      createSessionNeedsActionNotification.mockRejectedValueOnce(new Error('boom'));
      const created = await createSubmittedSession();

      const updated = await requestChanges(created.id);

      expect(updated.data.status).toBe(REPORT_STATUSES.NEEDS_ACTION);

      await destroySession(created.id);
    });
  });

  describe('updateSession session submitted notification', () => {
    let submitEvent;
    let approver;
    const submitEventId = `R01-PD-${faker.number.int({ min: 900_000, max: 999_999 })}`;
    const collaboratorIds = [
      faker.number.int({ min: 100_000, max: 199_999 }),
      faker.number.int({ min: 200_000, max: 299_999 }),
    ];

    beforeAll(async () => {
      [submitEvent, approver] = await Promise.all([
        createEvent({
          ownerId: faker.number.int({ min: 0, max: 99999 }),
          regionId: 1,
          pocIds: [],
          collaboratorIds,
          data: { eventId: submitEventId },
        }),
        createUser({}),
      ]);
    });

    afterAll(async () => {
      await destroyEvent(submitEvent.id);
      await db.User.destroy({ where: { id: approver.id } });
    });

    beforeEach(() => {
      jest.clearAllMocks();
    });

    // Everything but collabComplete is in place, so completing it submits the session
    const createReadySession = async (data = {}) => {
      const created = await createSession({
        eventId: submitEvent.id,
        data: { sessionName: 'Opening session', pocComplete: true, ...data },
      });
      await SessionReportPilot.update({ approverId: approver.id }, { where: { id: created.id } });
      return created;
    };

    it('notifies collaborators when the session is submitted for the first time', async () => {
      const created = await createReadySession();

      const updated = await updateSession(created.id, {
        eventId: submitEventId,
        data: { collabComplete: true },
      });

      expect(updated.submitted).toBe(true);
      expect(createNotificationForSessionSubmittedCollaborators).toHaveBeenCalledTimes(1);
      expect(createNotificationForSessionSubmittedCollaborators).toHaveBeenCalledWith(
        expect.objectContaining({ eventId: submitEventId, collaboratorIds }),
        expect.objectContaining({
          id: created.id,
          data: expect.objectContaining({ sessionName: 'Opening session' }),
        })
      );
      expect(trSessionSubmittedToCollaborators).toHaveBeenCalledWith(
        expect.objectContaining({ eventId: submitEventId, collaboratorIds }),
        expect.objectContaining({ id: created.id })
      );

      await destroySession(created.id);
    });

    it('notifies the approver and records when the session is submitted for the first time', async () => {
      const created = await createReadySession();

      await updateSession(created.id, {
        eventId: submitEventId,
        data: { collabComplete: true },
      });

      expect(createSessionSubmittedNotification).toHaveBeenCalledTimes(1);
      expect(createSessionSubmittedNotification).toHaveBeenCalledWith(
        expect.objectContaining({ eventId: submitEventId }),
        expect.objectContaining({
          id: created.id,
          approverId: approver.id,
          data: expect.objectContaining({ sessionName: 'Opening session' }),
        })
      );
      // TR-3b
      expect(trSessionSubmittedForApproval).toHaveBeenCalledTimes(1);
      expect(trSessionSubmittedForApproval).toHaveBeenCalledWith(
        expect.objectContaining({ eventId: submitEventId }),
        expect.objectContaining({ id: created.id, approverId: approver.id })
      );
      expect(trSessionResubmitted).not.toHaveBeenCalled();
      const saved = await SessionReportPilot.findByPk(created.id);
      expect(saved.submittedAt).toBeInstanceOf(Date);

      await destroySession(created.id);
    });

    it('does not notify the approver or record a submission on later saves', async () => {
      const created = await createReadySession({ collabComplete: true });

      await updateSession(created.id, {
        eventId: submitEventId,
        data: { sessionName: 'Renamed', collabComplete: true },
      });

      expect(trSessionSubmittedForApproval).not.toHaveBeenCalled();
      expect(createSessionSubmittedNotification).not.toHaveBeenCalled();
      const saved = await SessionReportPilot.findByPk(created.id);
      expect(saved.submittedAt).toBeNull();

      await destroySession(created.id);
    });

    it('does not notify when the session was already submitted', async () => {
      const created = await createReadySession({ collabComplete: true });

      await updateSession(created.id, {
        eventId: submitEventId,
        data: { sessionName: 'Renamed', collabComplete: true },
      });

      expect(createNotificationForSessionSubmittedCollaborators).not.toHaveBeenCalled();

      await destroySession(created.id);
    });

    it('does not notify when the session is not yet submitted', async () => {
      const created = await createReadySession({ pocComplete: false });

      const updated = await updateSession(created.id, {
        eventId: submitEventId,
        data: { collabComplete: true },
      });

      expect(updated.submitted).toBe(false);
      expect(createNotificationForSessionSubmittedCollaborators).not.toHaveBeenCalled();

      await destroySession(created.id);
    });

    it('does not notify on a resubmission after changes were requested', async () => {
      const created = await createReadySession({ status: REPORT_STATUSES.NEEDS_ACTION });

      await updateSession(created.id, {
        eventId: submitEventId,
        data: { collabComplete: true, status: TRAINING_REPORT_STATUSES.IN_PROGRESS },
      });

      expect(createNotificationForSessionSubmittedCollaborators).not.toHaveBeenCalled();
      expect(trSessionSubmittedToCollaborators).not.toHaveBeenCalled();

      await destroySession(created.id);
    });

    it('still saves the session when the notification fails', async () => {
      createNotificationForSessionSubmittedCollaborators.mockRejectedValueOnce(new Error('boom'));
      const created = await createReadySession();

      const updated = await updateSession(created.id, {
        eventId: submitEventId,
        data: { collabComplete: true },
      });

      expect(updated.submitted).toBe(true);

      await destroySession(created.id);
    });

    it('still saves the session when a notification query fails inside the request transaction', async () => {
      // A failed query aborts the surrounding Postgres transaction, so this only
      // passes if the notification is isolated in a savepoint
      createNotificationForSessionSubmittedCollaborators.mockImplementationOnce(() =>
        db.sequelize.query('SELECT * FROM "TableThatDoesNotExist"')
      );
      const created = await createReadySession();

      const updated = await db.sequelize.transaction(() =>
        updateSession(created.id, {
          eventId: submitEventId,
          data: { collabComplete: true, sessionName: 'Saved anyway' },
        })
      );

      expect(updated.submitted).toBe(true);
      const saved = await findSessionById(created.id);
      expect(saved.data.sessionName).toBe('Saved anyway');

      await destroySession(created.id);
    });

    it('defers the collaborator email until after commit so its queries cannot abort the save', async () => {
      // Like the real mailer: a failed query whose error is swallowed. Inside the request
      // transaction this would abort it, so the email must wait for the commit.
      trSessionSubmittedToCollaborators.mockImplementationOnce(async () => {
        try {
          await db.sequelize.query('SELECT * FROM "TableThatDoesNotExist"');
        } catch {
          // swallowed, as the mailer does
        }
      });
      const created = await createReadySession();
      const deferred = [];

      const updated = await db.sequelize.transaction(async () => {
        const result = await updateSession(
          created.id,
          { eventId: submitEventId, data: { collabComplete: true, sessionName: 'Committed' } },
          (work) => {
            deferred.push(work);
          }
        );
        expect(trSessionSubmittedToCollaborators).not.toHaveBeenCalled();
        return result;
      });
      await Promise.all(deferred.map((work) => work()));

      expect(updated.submitted).toBe(true);
      expect(trSessionSubmittedToCollaborators).toHaveBeenCalledTimes(1);
      const saved = await findSessionById(created.id);
      expect(saved.data.sessionName).toBe('Committed');

      await destroySession(created.id);
    });

    // Changes requested, facilitation changed (which resets completion and the
    // approver), then participants submit separately so status leaves NEEDS_ACTION
    // before the session is complete again
    const resetAndResubmitInParts = async (sessionId) => {
      const reset = await updateSession(sessionId, {
        eventId: submitEventId,
        data: { facilitation: 'regional_tta_staff' },
      });
      expect(reset.submitted).toBe(false);

      const partial = await updateSession(sessionId, {
        eventId: submitEventId,
        data: {
          approverId: approver.id,
          pocComplete: true,
          status: TRAINING_REPORT_STATUSES.IN_PROGRESS,
        },
      });
      expect(partial.submitted).toBe(false);

      return updateSession(sessionId, {
        eventId: submitEventId,
        data: {
          collabComplete: true,
          sessionName: 'Renamed session',
          status: TRAINING_REPORT_STATUSES.IN_PROGRESS,
        },
      });
    };

    it('does not notify again when a previously submitted session is reset and resubmitted', async () => {
      const created = await createReadySession();
      await updateSession(created.id, { eventId: submitEventId, data: { collabComplete: true } });
      expect(createNotificationForSessionSubmittedCollaborators).toHaveBeenCalledTimes(1);
      expect((await findSessionById(created.id)).data.hasBeenSubmitted).toBe(true);

      await updateSession(created.id, {
        eventId: submitEventId,
        data: { status: REPORT_STATUSES.NEEDS_ACTION },
      });
      archiveSessionNeedsActionNotifications.mockClear();
      const resubmitted = await resetAndResubmitInParts(created.id);

      expect(resubmitted.submitted).toBe(true);
      expect(createNotificationForSessionSubmittedCollaborators).toHaveBeenCalledTimes(1);
      // status left needs action before the session was complete, so archive on completion
      expect(archiveSessionNeedsActionNotifications).toHaveBeenCalledTimes(1);
      expect(archiveSessionNeedsActionNotifications).toHaveBeenCalledWith(created.id);

      await destroySession(created.id);
    });

    it('does not notify when a session in needs action from before the marker is reset and resubmitted', async () => {
      const created = await createReadySession({ status: REPORT_STATUSES.NEEDS_ACTION });

      const resubmitted = await resetAndResubmitInParts(created.id);

      expect(resubmitted.submitted).toBe(true);
      expect(createNotificationForSessionSubmittedCollaborators).not.toHaveBeenCalled();
      expect(archiveSessionNeedsActionNotifications).toHaveBeenCalledTimes(1);
      expect(archiveSessionNeedsActionNotifications).toHaveBeenCalledWith(created.id);

      await destroySession(created.id);
    });
  });

  describe('updateSession facilitation changes', () => {
    let ncEvent;
    let approver;
    const ncEventId = `R01-PD-${faker.number.int({ min: 900_000, max: 999_999 })}`;
    const completeData = {
      ownerComplete: true,
      ownerCompleteId: 1,
      ownerCompleteDate: '2026-01-01',
      collabComplete: true,
      collabCompleteId: 2,
      collabCompleteDate: '2026-01-01',
    };

    beforeAll(async () => {
      [ncEvent, approver] = await Promise.all([
        createEvent({
          ownerId: faker.number.int({ min: 0, max: 99999 }),
          regionId: 1,
          pocIds: [],
          collaboratorIds: [],
          data: { eventId: ncEventId, eventOrganizer: 'Regional PD Event (with National Centers)' },
        }),
        createUser({}),
      ]);
    });

    afterAll(async () => {
      await destroyEvent(ncEvent.id);
      await db.User.destroy({ where: { id: approver.id } });
    });

    const createSubmittedNcSession = async () => {
      const created = await createSession({
        eventId: ncEvent.id,
        data: { facilitation: 'national_center', ...completeData },
      });
      await SessionReportPilot.update({ approverId: approver.id }, { where: { id: created.id } });
      return created;
    };

    it('resets completion flags and the approver when facilitation changes', async () => {
      const created = await createSubmittedNcSession();
      expect((await findSessionById(created.id)).submitted).toBe(true);

      const updated = await updateSession(created.id, {
        eventId: ncEventId,
        // Stale flags from the client must not survive the workflow change
        data: { facilitation: 'regional_tta_staff', collabComplete: true, approverId: approver.id },
      });

      expect(updated.approverId).toBeNull();
      expect(updated.submitted).toBe(false);
      expect(updated.data).toMatchObject({
        facilitation: 'regional_tta_staff',
        ownerComplete: false,
        collabComplete: false,
        pocComplete: false,
      });
      expect(updated.data.ownerCompleteId).toBeUndefined();
      expect(updated.data.collabCompleteDate).toBeUndefined();

      await destroySession(created.id);
    });

    it('archives the former approver notification when facilitation resets a submitted session', async () => {
      const created = await createSubmittedNcSession();
      jest.clearAllMocks();

      await updateSession(created.id, {
        eventId: ncEventId,
        data: { facilitation: 'regional_tta_staff' },
      });

      expect(archiveSessionSubmittedNotifications).toHaveBeenCalledWith(created.id);

      await destroySession(created.id);
    });

    it('hands a submitted session to a new approver without resetting it', async () => {
      const [created, newApprover] = await Promise.all([
        createSubmittedNcSession(),
        createUser({}),
      ]);
      jest.clearAllMocks();
      const before = new Date();

      const updated = await updateSession(created.id, {
        eventId: ncEventId,
        data: { approverId: newApprover.id },
      });

      expect(updated.submitted).toBe(true);
      expect(updated.data).toMatchObject(completeData);
      expect(archiveSessionSubmittedNotifications).toHaveBeenCalledWith(created.id);
      expect(createSessionSubmittedNotification).toHaveBeenCalledTimes(1);
      expect(createSessionSubmittedNotification).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ id: created.id, approverId: newApprover.id })
      );
      expect(trSessionSubmittedForApproval).toHaveBeenCalledTimes(1);
      expect(trSessionSubmittedForApproval.mock.calls[0][1].approverId).toBe(newApprover.id);
      // the new approver's digest picks it up
      const saved = await SessionReportPilot.findByPk(created.id);
      expect(saved.submittedAt.getTime()).toBeGreaterThanOrEqual(before.getTime() - 1000);

      await destroySession(created.id);
      await db.User.destroy({ where: { id: newApprover.id } });
    });

    it('does not ask a new approver to review a session that needs action', async () => {
      const [created, newApprover] = await Promise.all([
        createSubmittedNcSession(),
        createUser({}),
      ]);
      await updateSession(created.id, {
        eventId: ncEventId,
        data: { status: REPORT_STATUSES.NEEDS_ACTION },
      });
      jest.clearAllMocks();

      await updateSession(created.id, {
        eventId: ncEventId,
        data: { approverId: newApprover.id },
      });

      expect(trSessionSubmittedForApproval).not.toHaveBeenCalled();
      expect(createSessionSubmittedNotification).not.toHaveBeenCalled();

      await destroySession(created.id);
      await db.User.destroy({ where: { id: newApprover.id } });
    });

    it('keeps flags and the approver when facilitation is unchanged', async () => {
      const created = await createSubmittedNcSession();
      jest.clearAllMocks();

      const updated = await updateSession(created.id, {
        eventId: ncEventId,
        data: { facilitation: 'national_center', sessionName: 'Renamed', approverId: '' },
      });

      expect(updated.approverId).toBe(approver.id);
      expect(updated.submitted).toBe(true);
      expect(updated.data).toMatchObject(completeData);
      expect(archiveSessionSubmittedNotifications).not.toHaveBeenCalled();

      await destroySession(created.id);
    });

    it('ignores a null approverId when facilitation is unchanged', async () => {
      const created = await createSubmittedNcSession();

      const updated = await updateSession(created.id, {
        eventId: ncEventId,
        data: { approverId: null },
      });

      expect(updated.approverId).toBe(approver.id);

      await destroySession(created.id);
    });

    it('does not treat stale ownerComplete as submitted outside the NC facilitation flow', async () => {
      // Legacy state written before facilitation changes reset the workflow
      const created = await createSession({
        eventId: ncEvent.id,
        data: { facilitation: 'regional_tta_staff', ...completeData },
      });
      await SessionReportPilot.update({ approverId: approver.id }, { where: { id: created.id } });

      expect((await findSessionById(created.id)).submitted).toBe(false);
      const [listed] = await findSessionsByEventId(ncEvent.id);
      expect(listed.submitted).toBe(false);

      await destroySession(created.id);
    });

    it('detects facilitation changes, treating missing and blank as equal', () => {
      expect(isFacilitationChange({ facilitation: 'both' }, { facilitation: 'both' })).toBe(false);
      expect(isFacilitationChange({ facilitation: 'both' }, {})).toBe(false);
      expect(isFacilitationChange({}, { facilitation: '' })).toBe(false);
      expect(isFacilitationChange({ facilitation: '' }, { facilitation: 'both' })).toBe(true);
    });

    it('resets every completion flag and audit field', () => {
      expect(
        resetSessionCompletion({ sessionName: 'a', pocComplete: true, pocCompleteId: 3 })
      ).toEqual({
        sessionName: 'a',
        ownerComplete: false,
        collabComplete: false,
        pocComplete: false,
      });
    });
  });

  describe('destroySession', () => {
    let goal;
    let grant;
    let createdSession;
    const grantData = {
      id: 5555555,
      number: '1234',
      regionId: 1,
      recipientId: 7,
    };
    const goalData = {
      id: 99_111,
      name: 'Random text goal; Random text',
      grantId: 5555555,
      status: 'Draft',
    };
    beforeAll(async () => {
      createdSession = await createSession({ eventId: event.id, data: {} });
      grant = await createGrant(grantData);
      goal = await createGoal(goalData);
    });

    afterAll(async () => {
      await SessionReportPilot.destroy({ where: { eventId: event.id }, force: true });
      await destroyGoal(goalData);
      await Grant.destroy({ where: { id: 5555555 }, force: true, individualHooks: true });
      await Recipient.destroy({ where: { id: 69514 }, force: true });
    });

    it('should delete files and attachments associated with the session report pilot', async () => {
      const id = 1;
      jest.spyOn(SessionReportPilotFile, 'findAll').mockResolvedValueOnce([{ fileId: 3 }]);
      jest
        .spyOn(SessionReportPilotSupportingAttachment, 'findAll')
        .mockResolvedValueOnce([{ fileId: 4 }]);
      const destroyMock = jest
        .spyOn(SessionReportPilotFile, 'destroy')
        .mockResolvedValue(undefined);
      const destroyAttachmentMock = jest
        .spyOn(SessionReportPilotSupportingAttachment, 'destroy')
        .mockResolvedValue(undefined);

      await destroySession(id);

      expect(destroyMock).toHaveBeenCalledWith({ where: { sessionReportPilotId: id } });
      expect(destroyAttachmentMock).toHaveBeenCalledWith({
        where: { sessionReportPilotId: id },
      });
      // Files no longer linked anywhere are cleaned up explicitly.
      expect(removeOrphanedFiles).toHaveBeenCalledWith([3, 4]);
      destroyMock.mockRestore();
      destroyAttachmentMock.mockRestore();
    });
    it('should delete session', async () => {
      // Verify the session record is present
      expect(createdSession).toBeDefined();

      // Delete the session
      await destroySession(createdSession.id);

      // Verify the session was deleted
      const session = await SessionReportPilot.findByPk(createdSession.id);
      expect(session).toBeNull();
    });

    it('refuses to delete a session on a completed Training Report', async () => {
      const completedEvent = await createEvent({
        ownerId: 99_889,
        regionId: 99_889,
        pocIds: [18],
        collaboratorIds: [18],
        data: { eventId: 'R01-PD-99_889', status: TRAINING_REPORT_STATUSES.IN_PROGRESS },
      });
      // Sessions can't be created on a completed event, so complete it afterwards.
      const session = await createSession({ eventId: completedEvent.id, data: {} });
      await db.EventReportPilot.update(
        { data: { ...completedEvent.data, status: TRAINING_REPORT_STATUSES.COMPLETE } },
        { where: { id: completedEvent.id }, hooks: false }
      );

      try {
        await expect(destroySession(session.id)).rejects.toThrow(
          'Cannot update session report on a completed event'
        );
        expect(await SessionReportPilot.findByPk(session.id)).not.toBeNull();
      } finally {
        await SessionReportPilot.destroy({ where: { id: session.id }, force: true, hooks: false });
        await destroyEvent(completedEvent.id);
      }
    });
  });

  describe('findSessionById', () => {
    it('works', async () => {
      const created = await createSession({ eventId: event.id, data: {} });

      const found = await findSessionById(created.id);

      expect(found).toMatchObject({
        id: created.id,
        eventId,
      });

      await destroySession(created.id);
    });
  });

  describe('findSessionsByEventId', () => {
    it('works', async () => {
      const created1 = await createSession({ eventId: event.id, data: {} });
      const created2 = await createSession({ eventId: event.id, data: {} });

      const found = await findSessionsByEventId(event.id);

      expect(found).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: created1.id,
            eventId: event.id,
          }),
          expect.objectContaining({
            id: created2.id,
            eventId: event.id,
          }),
        ])
      );

      await destroySession(created1.id);
      await destroySession(created2.id);
    });
  });

  describe('getPossibleSessionParticipants', () => {
    const mockRegionId = faker.number.int({ min: 20, max: 20 + 99999 });

    let program;
    let program2;
    let program3;
    let recipient;
    let alternateRecipient;
    let additionalRegionRecipient;
    let arizonaGrantRecipient;

    // Events and sessions created for each scenario.
    let eventBase;
    let eventWithAdditionalRegion;
    let eventWithAdditionalState;
    let eventWithBoth;
    let sessionBase;
    let sessionWithAdditionalRegion;
    let sessionWithAdditionalState;
    let sessionWithBoth;

    beforeAll(async () => {
      await db.Region.create({ id: mockRegionId, name: `Random test region ${mockRegionId}` });
      await db.Region.create({
        id: mockRegionId + 1,
        name: `Random test region ${mockRegionId + 1}`,
      });
      await db.Region.create({
        id: mockRegionId + 2,
        name: `Random test region ${mockRegionId + 2}`,
      });

      recipient = await db.Recipient.create({
        id: faker.number.int({ min: 0, max: 99999 }),
        name: faker.person.firstName(),
      });
      alternateRecipient = await db.Recipient.create({
        id: faker.number.int({ min: 0, max: 99999 }),
        name: faker.person.firstName(),
      });
      additionalRegionRecipient = await db.Recipient.create({
        id: faker.number.int({ min: 0, max: 99999 }),
        name: faker.person.firstName(),
      });
      arizonaGrantRecipient = await db.Recipient.create({
        id: faker.number.int({ min: 0, max: 99999 }),
        name: faker.person.firstName(),
      });

      const grant = await db.Grant.create({
        id: faker.number.int({ min: 0, max: 99999 }),
        number: faker.string.sample(),
        recipientId: recipient.id,
        regionId: mockRegionId,
        status: 'Active',
      });

      await db.Grant.create({
        id: faker.number.int({ min: 0, max: 99999 }),
        number: faker.string.sample(),
        recipientId: alternateRecipient.id,
        regionId: mockRegionId + 1,
        stateCode: 'CA',
        status: 'Active',
      });

      const additionalRegionGrant = await db.Grant.create({
        id: faker.number.int({ min: 0, max: 99999 }),
        number: faker.string.sample(),
        recipientId: additionalRegionRecipient.id,
        regionId: mockRegionId + 2,
        status: 'Active',
      });

      const oldGrant = await db.Grant.create({
        id: faker.number.int({ min: 0, max: 99999 }),
        number: faker.string.sample(),
        recipientId: recipient.id,
        regionId: mockRegionId,
        status: 'Inactive',
      });

      await db.Grant.create({
        id: faker.number.int({ min: 0, max: 99999 }),
        number: faker.string.sample(),
        recipientId: arizonaGrantRecipient.id,
        regionId: mockRegionId + 2,
        status: 'Active',
        stateCode: 'AZ',
      });

      program = await db.Program.create({
        id: faker.number.int({ min: 0, max: 99999 }),
        name: faker.company.name() + faker.company.buzzVerb(),
        grantId: grant.id,
        programType: 'HS',
        startYear: 2016,
        startDate: '2016-11-01',
        endDate: null,
        status: 'Active',
      });

      program2 = await db.Program.create({
        id: faker.number.int({ min: 0, max: 99999 }),
        name: faker.company.name() + faker.company.buzzVerb(),
        grantId: oldGrant.id,
        programType: 'HS',
        startYear: 2016,
        startDate: '2016-11-01',
        endDate: null,
        status: 'Inactive',
      });

      program3 = await db.Program.create({
        id: faker.number.int({ min: 0, max: 99999 }),
        name: faker.company.name() + faker.company.buzzVerb(),
        grantId: additionalRegionGrant.id,
        programType: 'HS',
        startYear: 2016,
        startDate: '2016-11-01',
        endDate: null,
        status: 'Active',
      });

      // Event: base region only
      eventBase = await createEvent({
        ownerId: faker.number.int({ min: 0, max: 99999 }),
        regionId: mockRegionId,
        pocIds: [18],
        collaboratorIds: [18],
        data: {
          eventId: `R${faker.number.int({ min: 0, max: 99999 })}-PD-${faker.number.int({ min: 0, max: 99999 })}`,
        },
      });
      sessionBase = await createSession({ eventId: eventBase.id, data: {} });

      // Event: base region + additionalRegions
      eventWithAdditionalRegion = await createEvent({
        ownerId: faker.number.int({ min: 0, max: 99999 }),
        regionId: mockRegionId,
        pocIds: [18],
        collaboratorIds: [18],
        data: {
          eventId: `R${faker.number.int({ min: 0, max: 99999 })}-PD-${faker.number.int({ min: 0, max: 99999 })}`,
          additionalRegions: [mockRegionId + 2],
        },
      });
      sessionWithAdditionalRegion = await createSession({
        eventId: eventWithAdditionalRegion.id,
        data: {},
      });

      // Event: base region + additionalStates (state code parsed from "Name (CA)" format)
      eventWithAdditionalState = await createEvent({
        ownerId: faker.number.int({ min: 0, max: 99999 }),
        regionId: mockRegionId,
        pocIds: [18],
        collaboratorIds: [18],
        data: {
          eventId: `R${faker.number.int({ min: 0, max: 99999 })}-PD-${faker.number.int({ min: 0, max: 99999 })}`,
          additionalStates: ['California (CA)', 'Arizona'],
        },
      });
      sessionWithAdditionalState = await createSession({
        eventId: eventWithAdditionalState.id,
        data: {},
      });

      // Event: base region + additionalRegions + additionalStates
      eventWithBoth = await createEvent({
        ownerId: faker.number.int({ min: 0, max: 99999 }),
        regionId: mockRegionId,
        pocIds: [18],
        collaboratorIds: [18],
        data: {
          eventId: `R${faker.number.int({ min: 0, max: 99999 })}-PD-${faker.number.int({ min: 0, max: 99999 })}`,
          additionalRegions: [mockRegionId + 2],
          additionalStates: ['California (CA)'],
        },
      });
      sessionWithBoth = await createSession({ eventId: eventWithBoth.id, data: {} });
    });

    afterAll(async () => {
      await destroySession(sessionBase.id);
      await destroySession(sessionWithAdditionalRegion.id);
      await destroySession(sessionWithAdditionalState.id);
      await destroySession(sessionWithBoth.id);

      await destroyEvent(eventBase.id);
      await destroyEvent(eventWithAdditionalRegion.id);
      await destroyEvent(eventWithAdditionalState.id);
      await destroyEvent(eventWithBoth.id);

      await db.Program.destroy({ where: { id: [program.id, program2.id, program3.id] } });

      await db.Grant.destroy({
        where: {
          recipientId: [
            recipient.id,
            alternateRecipient.id,
            additionalRegionRecipient.id,
            arizonaGrantRecipient.id,
          ],
        },
        individualHooks: true,
      });

      await db.Recipient.destroy({
        where: {
          id: [
            recipient.id,
            alternateRecipient.id,
            additionalRegionRecipient.id,
            arizonaGrantRecipient.id,
          ],
        },
      });

      await db.Region.destroy({
        where: { id: [mockRegionId, mockRegionId + 1, mockRegionId + 2] },
      });
    });

    it('retrieves participants for the base region derived from the event', async () => {
      const participants = await getPossibleSessionParticipants(sessionBase.id);
      expect(participants.length).toBe(1);
      expect(participants[0].id).toBe(recipient.id);
      expect(participants[0]).toHaveProperty('id');
      expect(participants[0]).toHaveProperty('name');
      expect(participants[0].grants.length).toBe(1);
    });

    it('includes recipients from additionalRegions stored on the event', async () => {
      const participants = await getPossibleSessionParticipants(sessionWithAdditionalRegion.id);
      expect(participants).toHaveLength(3);
      expect(participants.map((p) => p.id)).toEqual(
        expect.arrayContaining([recipient.id, additionalRegionRecipient.id])
      );
      expect(participants.map((p) => p.id)).not.toContain(alternateRecipient.id);
    });

    it('includes recipients matching state codes parsed from additionalStates on the event', async () => {
      const participants = await getPossibleSessionParticipants(sessionWithAdditionalState.id);
      expect(participants.length).toBe(3);
      expect(participants.map((p) => p.id)).toEqual(
        expect.arrayContaining([recipient.id, alternateRecipient.id, arizonaGrantRecipient.id])
      );
    });

    it('combines additionalRegions and additionalStates from the event', async () => {
      const participants = await getPossibleSessionParticipants(sessionWithBoth.id);
      expect(participants).toHaveLength(4);
      expect(participants.map((p) => p.id)).toEqual(
        expect.arrayContaining([
          recipient.id,
          alternateRecipient.id,
          additionalRegionRecipient.id,
          arizonaGrantRecipient.id,
        ])
      );
    });
  });
  describe('findSessionHelper', () => {
    let createdEvent;
    let sessionIds;
    beforeAll(async () => {
      const eventData = {
        ownerId: 99_989,
        regionId: 99_888,
        pocIds: [18],
        collaboratorIds: [18],
        data: {
          eventId: `R01-PD-${faker.number.int({ min: 0, max: 99999 })}`,
        },
      };
      createdEvent = await createEvent(eventData);

      // Create Sessions.
      const session1 = await createSession({
        eventId: createdEvent.id,
        data: { startDate: '04/20/2022' },
      });
      const session2 = await createSession({
        eventId: createdEvent.id,
        data: { startDate: '01/01/2023' },
      });
      const session3 = await createSession({
        eventId: createdEvent.id,
        data: { startDate: '02/10/2022' },
      });
      sessionIds = [session1.id, session2.id, session3.id];
    });

    afterAll(async () => {
      await SessionReportPilot.destroy({
        where: {
          id: sessionIds,
        },
      });
      destroyEvent(createdEvent.id);
    });

    it('check sessions sort order', async () => {
      const sessions = await findSessionHelper({ eventId: createdEvent.id }, true);
      expect(sessions.length).toBe(3);
      expect(sessions[0].data.startDate).toBe('02/10/2022');
      expect(sessions[1].data.startDate).toBe('04/20/2022');
      expect(sessions[2].data.startDate).toBe('01/01/2023');
    });

    it('should return null if no sessions are found', async () => {
      jest.spyOn(db.SessionReportPilot, 'findAll').mockResolvedValueOnce(null);
      const sessions = await findSessionHelper({ eventId: 999999 }, true);
      expect(sessions).toBeNull();
    });

    it('should return a single session when plural is false', async () => {
      const session = await findSessionHelper({ id: sessionIds[0] }, false);
      expect(session).toHaveProperty('id', sessionIds[0]);
    });

    it('should return multiple sessions when plural is true', async () => {
      const sessions = await findSessionHelper({ eventId: createdEvent.id }, true);
      expect(sessions.length).toBe(3);
    });

    it('should return default values when data, files, supportingAttachments, and event are undefined', async () => {
      const createdSession = await SessionReportPilot.create({
        eventId: createdEvent.id,
        data: {},
      });

      const foundSession = await findSessionHelper({ id: createdSession.id });

      // startDate/endDate are injected from their columns (empty strings when null)
      expect(foundSession).toHaveProperty('data', { startDate: '', endDate: '' });
      expect(foundSession).toHaveProperty('files', []);
      expect(foundSession).toHaveProperty('supportingAttachments', []);

      await SessionReportPilot.destroy({ where: { id: createdSession.id } });
    });

    it('should return null for the eventId when session.event is null', async () => {
      jest.spyOn(db.SessionReportPilot, 'findOne').mockResolvedValueOnce({ id: 999 });
      const foundSession = await findSessionHelper({ id: 'it doesnt matter' });
      expect(foundSession).toHaveProperty('eventId', null);
      expect(foundSession).toHaveProperty('id', 999);
      // startDate/endDate are injected from their columns (empty strings when null/undefined)
      expect(foundSession).toHaveProperty('data', { startDate: '', endDate: '' });
      expect(foundSession).toHaveProperty('files', []);
      expect(foundSession).toHaveProperty('supportingAttachments', []);
    });

    it('returns eventId null when the session has no event', async () => {
      jest.spyOn(db.SessionReportPilot, 'findOne').mockResolvedValueOnce({
        id: 1000,
        data: {},
      });

      await expect(findSessionHelper({ id: 'missing event' })).resolves.toMatchObject({
        id: 1000,
        eventId: null,
      });
    });

    it('returns eventId null when the event data has no eventId', async () => {
      jest.spyOn(db.SessionReportPilot, 'findOne').mockResolvedValueOnce({
        id: 1001,
        data: {},
        event: {
          data: {},
        },
      });

      const foundSession = await findSessionHelper({ id: 'missing eventId' });

      expect(foundSession).toMatchObject({
        id: 1001,
        eventId: null,
      });
    });

    it('returns the eventId when the event data includes it', async () => {
      jest.spyOn(db.SessionReportPilot, 'findOne').mockResolvedValueOnce({
        id: 1002,
        data: {},
        event: {
          eventId: 'R01-PD-1002',
        },
      });

      const foundSession = await findSessionHelper({ id: 'with eventId' });

      expect(foundSession).toMatchObject({
        id: 1002,
        eventId: 'R01-PD-1002',
      });
    });
  });

  describe('session date columns (single source of truth)', () => {
    let dateEvent;
    const createdSessionIds = [];

    beforeAll(async () => {
      dateEvent = await createEvent({
        ownerId: 99_777,
        regionId: 99_777,
        pocIds: [18],
        collaboratorIds: [18],
        data: { eventId: 'R01-PD-99_777' },
      });
    });

    afterAll(async () => {
      await SessionReportPilot.destroy({ where: { id: createdSessionIds } });
      await destroyEvent(dateEvent.id);
    });

    it('createSession writes dates to the startDate/endDate columns and strips them from data', async () => {
      const created = await createSession({
        eventId: dateEvent.id,
        data: { startDate: '03/15/2024', endDate: '03/16/2024', sessionName: 'col test' },
      });
      createdSessionIds.push(created.id);

      const raw = await SessionReportPilot.findByPk(created.id);
      // Columns hold the parsed dates (DATEONLY -> YYYY-MM-DD string).
      expect(raw.startDate).toBe('2024-03-15');
      expect(raw.endDate).toBe('2024-03-16');
      // The JSONB data no longer mirrors the dates on write.
      expect(raw.data.startDate).toBeUndefined();
      expect(raw.data.endDate).toBeUndefined();
    });

    it('findSessionHelper re-derives data dates from the columns', async () => {
      const created = await createSession({
        eventId: dateEvent.id,
        data: { startDate: '07/04/2024', endDate: '07/05/2024' },
      });
      createdSessionIds.push(created.id);

      const found = await findSessionHelper({ id: created.id });
      expect(found.data.startDate).toBe('07/04/2024');
      expect(found.data.endDate).toBe('07/05/2024');
    });

    it('columns win even when stale dates linger in the JSONB data', async () => {
      const created = await createSession({
        eventId: dateEvent.id,
        data: { startDate: '01/01/2024', endDate: '01/02/2024' },
      });
      createdSessionIds.push(created.id);

      // Simulate a legacy/stale JSONB value that disagrees with the columns.
      await SessionReportPilot.update(
        { data: { startDate: '12/31/1999', endDate: '12/31/1999' } },
        { where: { id: created.id }, individualHooks: false }
      );

      const found = await findSessionHelper({ id: created.id });
      // The column value (not the stale JSONB value) is surfaced.
      expect(found.data.startDate).toBe('01/01/2024');
      expect(found.data.endDate).toBe('01/02/2024');
    });

    it('updateSession persists new dates to the columns', async () => {
      const created = await createSession({
        eventId: dateEvent.id,
        data: { startDate: '05/01/2024', endDate: '05/02/2024', sessionName: 'updated session' },
      });
      createdSessionIds.push(created.id);

      await updateSession(created.id, {
        eventId: 'R01-PD-99_777',
        data: {
          startDate: '06/10/2024',
          endDate: '06/11/2024',
          sessionName: 'updated session name',
        },
      });

      const raw = await SessionReportPilot.findByPk(created.id);
      expect(raw.startDate).toBe('2024-06-10');
      expect(raw.endDate).toBe('2024-06-11');
      expect(raw.data.startDate).toBeUndefined();
      expect(raw.data.endDate).toBeUndefined();
      expect(raw.data.sessionName).toBe('updated session name');
    });
  });

  describe('validateFields', () => {
    it('throws an error when there are missingFields', () => {
      expect(() => {
        validateFields({ field1: 'value1' }, ['field1', 'field2']);
      }).toThrow();
    });
  });

  describe('getSessionReports', () => {
    let testEvent;
    let testSessions = [];
    const uniqueOwnerId = 99_800;

    const testEventLongId = 'R01-PD-99800';

    beforeAll(async () => {
      // Create test event
      testEvent = await createEvent({
        ownerId: uniqueOwnerId,
        regionId: 1,
        pocIds: [18],
        collaboratorIds: [18],
        data: {
          eventId: testEventLongId,
          eventName: 'Test Event for Sessions',
          // Use IN_PROGRESS so sessions can be created (the beforeCreate hook blocks
          // session creation on COMPLETE events). IN_PROGRESS still passes getSessionReports'
          // event filter which accepts both COMPLETE and IN_PROGRESS.
          status: TRAINING_REPORT_STATUSES.IN_PROGRESS,
        },
      });

      // Create test sessions with varied data for sorting/filtering
      // Sessions must have status: COMPLETE to be returned by getSessionReports
      testSessions = await Promise.all([
        createSession({
          eventId: testEvent.id,
          data: {
            sessionName: 'Alpha Session',
            startDate: '01/15/2024',
            endDate: '01/16/2024',
            objectiveTopics: ['Topic A', 'Topic B'],
            otherTrainers: 'Guest Trainer',
            status: TRAINING_REPORT_STATUSES.COMPLETE,
          },
        }),
        createSession({
          eventId: testEvent.id,
          data: {
            sessionName: 'Beta Session',
            startDate: '01/10/2024',
            endDate: '01/11/2024',
            objectiveTopics: ['Topic C'],
            otherTrainers: 'Other-only Trainer',
            status: TRAINING_REPORT_STATUSES.COMPLETE,
          },
        }),
        createSession({
          eventId: testEvent.id,
          data: {
            sessionName: 'Gamma Session',
            startDate: '01/20/2024',
            endDate: '01/21/2024',
            objectiveTopics: [],
            otherTrainers: '   ',
            status: TRAINING_REPORT_STATUSES.COMPLETE,
          },
        }),
      ]);
    });

    afterAll(async () => {
      await Promise.all(testSessions.map((session) => destroySession(session.id)));
      await destroyEvent(testEvent.id);
    });

    // Basic Functionality Tests
    it('should return correct structure with count and rows', async () => {
      const result = await getSessionReports({
        'eventId.ctn': [testEventLongId],
      });

      expect(result).toHaveProperty('count');
      expect(result).toHaveProperty('rows');
      expect(typeof result.count).toBe('number');
      expect(Array.isArray(result.rows)).toBe(true);
    });

    it('should work with no parameters (defaults)', async () => {
      const result = await getSessionReports({
        'eventId.ctn': [testEventLongId],
      });

      expect(result.rows.length).toBeGreaterThan(0);
      expect(result.count).toBeGreaterThanOrEqual(result.rows.length);
    });

    it('should return all expected fields per row', async () => {
      const result = await getSessionReports({
        'eventId.ctn': [testEventLongId],
      });

      expect(result.rows.length).toBeGreaterThan(0);
      const row = result.rows[0];
      expect(row).toHaveProperty('id');
      expect(row).toHaveProperty('eventId');
      expect(row).toHaveProperty('eventName');
      expect(row).toHaveProperty('sessionName');
      expect(row).toHaveProperty('startDate');
      expect(row).toHaveProperty('endDate');
      expect(row).toHaveProperty('objectiveTopics');
    });

    // Pagination Tests
    it('should apply default offset of 0 and limit of 10', async () => {
      const result = await getSessionReports({
        'eventId.ctn': [testEventLongId],
      });

      expect(result.rows.length).toBeLessThanOrEqual(10);
    });

    it('should skip records with offset parameter', async () => {
      const firstPage = await getSessionReports({
        limit: 1,
        offset: 0,
        'eventId.ctn': [testEventLongId],
      });
      const secondPage = await getSessionReports({
        limit: 1,
        offset: 1,
        'eventId.ctn': [testEventLongId],
      });

      expect(firstPage.rows.length).toBe(1);
      expect(secondPage.rows.length).toBe(1);
      expect(firstPage.rows[0].id).not.toBe(secondPage.rows[0].id);
    });

    it('should limit results with limit parameter', async () => {
      const limitOne = await getSessionReports({ limit: 1, 'eventId.ctn': [testEventLongId] });
      const limitTwo = await getSessionReports({ limit: 2, 'eventId.ctn': [testEventLongId] });

      expect(limitOne.rows.length).toBeLessThanOrEqual(1);
      expect(limitTwo.rows.length).toBeLessThanOrEqual(2);
    });

    it('should return accurate total count regardless of pagination', async () => {
      const allResults = await getSessionReports({ limit: 1000, 'eventId.ctn': [testEventLongId] });
      const paginatedResults = await getSessionReports({
        limit: 1,
        offset: 0,
        'eventId.ctn': [testEventLongId],
      });

      expect(allResults.count).toBe(paginatedResults.count);
    });

    // Sorting Tests
    it('should sort by id DESC by default', async () => {
      const result = await getSessionReports({ limit: 100, 'eventId.ctn': [testEventLongId] });

      expect(result.rows.length).toBeGreaterThanOrEqual(0);
      const pairs = result.rows.slice(0, -1).map((row, idx) => [row.id, result.rows[idx + 1].id]);
      pairs.forEach(([current, next]) => {
        expect(current).toBeGreaterThanOrEqual(next);
      });
    });

    it('should sort by id ASC', async () => {
      const result = await getSessionReports({
        sortBy: 'id',
        sortDir: 'ASC',
        limit: 100,
        'eventId.ctn': [testEventLongId],
      });

      expect(result.rows.length).toBeGreaterThanOrEqual(0);
      const pairs = result.rows.slice(0, -1).map((row, idx) => [row.id, result.rows[idx + 1].id]);
      pairs.forEach(([current, next]) => {
        expect(current).toBeLessThanOrEqual(next);
      });
    });

    it('should sort by sessionName ASC', async () => {
      const result = await getSessionReports({
        sortBy: 'sessionName',
        sortDir: 'ASC',
        limit: 100,
        'eventId.ctn': [testEventLongId],
      });

      expect(result.rows.length).toBeGreaterThanOrEqual(0);
      const pairs = result.rows
        .slice(0, -1)
        .map((row, idx) => [row.sessionName || '', result.rows[idx + 1].sessionName || '']);
      pairs.forEach(([current, next]) => {
        expect(current.localeCompare(next)).toBeLessThanOrEqual(0);
      });
    });

    it('should sort by sessionName DESC', async () => {
      const result = await getSessionReports({
        sortBy: 'sessionName',
        sortDir: 'DESC',
        limit: 100,
        'eventId.ctn': [testEventLongId],
      });

      expect(result.rows.length).toBeGreaterThanOrEqual(0);
      const pairs = result.rows
        .slice(0, -1)
        .map((row, idx) => [row.sessionName || '', result.rows[idx + 1].sessionName || '']);
      pairs.forEach(([current, next]) => {
        expect(current.localeCompare(next)).toBeGreaterThanOrEqual(0);
      });
    });

    it('should sort by startDate ASC with date casting', async () => {
      const result = await getSessionReports({
        sortBy: 'startDate',
        sortDir: 'ASC',
        limit: 100,
        'eventId.ctn': [testEventLongId],
      });

      expect(result.rows.length).toBeGreaterThanOrEqual(0);
      const pairs = result.rows
        .slice(0, -1)
        .map((row, idx) => [
          new Date(row.startDate || 0).getTime(),
          new Date(result.rows[idx + 1].startDate || 0).getTime(),
        ]);
      pairs.forEach(([current, next]) => {
        expect(current).toBeLessThanOrEqual(next);
      });
    });

    it('should sort by startDate DESC with date casting', async () => {
      const result = await getSessionReports({
        sortBy: 'startDate',
        sortDir: 'DESC',
        limit: 100,
        'eventId.ctn': [testEventLongId],
      });

      expect(result.rows.length).toBeGreaterThanOrEqual(0);
      const pairs = result.rows
        .slice(0, -1)
        .map((row, idx) => [
          new Date(row.startDate || 0).getTime(),
          new Date(result.rows[idx + 1].startDate || 0).getTime(),
        ]);
      pairs.forEach(([current, next]) => {
        expect(current).toBeGreaterThanOrEqual(next);
      });
    });

    it('should sort by endDate ASC', async () => {
      const result = await getSessionReports({
        sortBy: 'endDate',
        sortDir: 'ASC',
        limit: 100,
        'eventId.ctn': [testEventLongId],
      });

      expect(result.rows.length).toBeGreaterThanOrEqual(0);
      const pairs = result.rows
        .slice(0, -1)
        .map((row, idx) => [
          new Date(row.endDate || 0).getTime(),
          new Date(result.rows[idx + 1].endDate || 0).getTime(),
        ]);
      pairs.forEach(([current, next]) => {
        expect(current).toBeLessThanOrEqual(next);
      });
    });

    it('should sort by eventId ASC', async () => {
      const result = await getSessionReports({
        sortBy: 'eventId',
        sortDir: 'ASC',
        limit: 100,
        'eventId.ctn': [testEventLongId],
      });

      expect(result.rows.length).toBeGreaterThanOrEqual(0);
      const pairs = result.rows
        .slice(0, -1)
        .map((row, idx) => [row.eventId || '', result.rows[idx + 1].eventId || '']);
      pairs.forEach(([current, next]) => {
        expect(current.localeCompare(next)).toBeLessThanOrEqual(0);
      });
    });

    it('should sort by eventName DESC', async () => {
      const result = await getSessionReports({
        sortBy: 'eventName',
        sortDir: 'DESC',
        limit: 100,
        'eventId.ctn': [testEventLongId],
      });

      expect(result.rows.length).toBeGreaterThanOrEqual(0);
      const pairs = result.rows
        .slice(0, -1)
        .map((row, idx) => [row.eventName || '', result.rows[idx + 1].eventName || '']);
      pairs.forEach(([current, next]) => {
        expect(current.localeCompare(next)).toBeGreaterThanOrEqual(0);
      });
    });

    it('should fall back to id sort when sortBy is invalid', async () => {
      const warnSpy = jest.spyOn(auditLogger, 'warn').mockImplementation(() => {});
      const result = await getSessionReports({
        sortBy: 'invalidField',
        sortDir: 'DESC',
        'eventId.ctn': [testEventLongId],
      });

      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('"invalidField"'));
      warnSpy.mockRestore();
      expect(result.rows.length).toBeGreaterThanOrEqual(0);
      // Should not throw and should return results
      expect(result).toHaveProperty('count');
      expect(result).toHaveProperty('rows');
    });

    // Data Extraction Tests
    it('should extract JSONB sessionName correctly from SessionReportPilot.data', async () => {
      const result = await getSessionReports({ limit: 100, 'eventId.ctn': [testEventLongId] });

      const alphaSession = result.rows.find((r) => r.sessionName === 'Alpha Session');
      expect(alphaSession).toBeDefined();
      expect(alphaSession.sessionName).toBe('Alpha Session');
    });

    it('should extract JSONB eventId correctly from EventReportPilot.data', async () => {
      const result = await getSessionReports({ limit: 100, 'eventId.ctn': [testEventLongId] });

      const sessions = result.rows.filter((r) => r.eventId === 'R01-PD-99800');
      expect(sessions.length).toBeGreaterThan(0);
      expect(sessions[0].eventId).toBe('R01-PD-99800');
    });

    it('should extract JSONB eventName correctly from EventReportPilot.data', async () => {
      const result = await getSessionReports({ limit: 100, 'eventId.ctn': [testEventLongId] });

      const sessions = result.rows.filter((r) => r.eventName === 'Test Event for Sessions');
      expect(sessions.length).toBeGreaterThan(0);
      expect(sessions[0].eventName).toBe('Test Event for Sessions');
    });

    it('should return objectiveTopics array correctly', async () => {
      const result = await getSessionReports({ limit: 100, 'eventId.ctn': [testEventLongId] });

      const alphaSession = result.rows.find((r) => r.sessionName === 'Alpha Session');
      expect(alphaSession).toBeDefined();
      expect(Array.isArray(alphaSession.objectiveTopics)).toBe(true);
      expect(alphaSession.objectiveTopics.length).toBe(2);
    });

    it('should return empty objectiveTopics array when not set', async () => {
      const result = await getSessionReports({ limit: 100, 'eventId.ctn': [testEventLongId] });

      const gammaSession = result.rows.find((r) => r.sessionName === 'Gamma Session');
      expect(gammaSession).toBeDefined();
      expect(Array.isArray(gammaSession.objectiveTopics)).toBe(true);
      expect(gammaSession.objectiveTopics.length).toBe(0);
    });

    it('should handle null/undefined JSONB fields gracefully', async () => {
      const result = await getSessionReports({ limit: 100, 'eventId.ctn': [testEventLongId] });

      // Should not throw and should return results
      expect(result.rows.length).toBeGreaterThanOrEqual(0);
      result.rows.forEach((row) => {
        expect(row).toHaveProperty('id');
      });
    });

    it('should handle large offset returning empty rows but correct count', async () => {
      const allResults = await getSessionReports({ limit: 1000, 'eventId.ctn': [testEventLongId] });
      const largeOffset = await getSessionReports({
        limit: 10,
        offset: allResults.count + 100,
        'eventId.ctn': [testEventLongId],
      });

      expect(largeOffset.rows.length).toBe(0);
      expect(largeOffset.count).toBe(allResults.count);
    });

    it('should return single result correctly', async () => {
      const result = await getSessionReports({ limit: 1, 'eventId.ctn': [testEventLongId] });

      expect(result.rows.length).toBeLessThanOrEqual(1);
      result.rows.forEach((row) => {
        expect(row).toHaveProperty('id');
        expect(row).toHaveProperty('sessionName');
      });
    });

    it('should apply sessionReportScopes consistently to both count and data queries', async () => {
      // Get all sessions for the test event first
      const allResults = await getSessionReports({
        'eventId.ctn': [testEventLongId],
        limit: 1000,
      });

      // Now filter by a specific session ID using sessionId.in filter
      const specificSessionId = allResults.rows[0].id;
      const filteredResults = await getSessionReports({
        'eventId.ctn': [testEventLongId],
        'sessionId.in': [String(specificSessionId)],
      });

      // The count should match the actual rows returned
      expect(filteredResults.count).toBe(filteredResults.rows.length);
      expect(filteredResults.count).toBe(1);
      expect(filteredResults.rows[0].id).toBe(specificSessionId);
    });

    it('resolves the "TR event creator" myReports filter using the passed-in userId', async () => {
      // testEvent is owned by uniqueOwnerId; a report by another owner must be excluded.
      const otherOwnerEvent = await createEvent({
        ownerId: 99_801,
        regionId: 1,
        pocIds: [18],
        collaboratorIds: [18],
        data: {
          eventId: 'R01-PD-99801-myreports',
          eventName: 'Other Owner Event',
          status: TRAINING_REPORT_STATUSES.IN_PROGRESS,
        },
      });
      const otherOwnerSession = await createSession({
        eventId: otherOwnerEvent.id,
        data: {
          sessionName: 'Other Owner Session',
          status: TRAINING_REPORT_STATUSES.COMPLETE,
        },
      });

      try {
        const result = await getSessionReports({
          'myReports.in': ['TR event creator'],
          userId: uniqueOwnerId,
        });

        expect(result.rows.map((r) => r.id)).toEqual(
          expect.arrayContaining(testSessions.map((s) => s.id))
        );
        expect(result.rows.map((r) => r.id)).not.toEqual(
          expect.arrayContaining([otherOwnerSession.id])
        );
      } finally {
        await destroySession(otherOwnerSession.id);
        await destroyEvent(otherOwnerEvent.id);
      }
    });

    describe('sort by startDate with mixed date formats', () => {
      // These three formats were all found in production data.
      // MM/DD/YYYY is the dominant format (428 rows).
      // YYYY-MM-DD (ISO) caused error 22008 when sorted — TO_DATE read '20' as month.
      // M/D/YY (short two-digit year) silently sorted to year 0026 before the fix.
      const mixedEventLongId = 'R01-PD-99801';
      let mixedEvent;
      let mixedSessions = [];

      beforeAll(async () => {
        mixedEvent = await createEvent({
          ownerId: 99_801,
          regionId: 1,
          pocIds: [18],
          collaboratorIds: [18],
          data: {
            eventId: mixedEventLongId,
            eventName: 'Mixed Date Format Event',
            status: TRAINING_REPORT_STATUSES.IN_PROGRESS,
          },
        });

        mixedSessions = await Promise.all([
          createSession({
            eventId: mixedEvent.id,
            data: {
              sessionName: 'US Format Session',
              startDate: '11/20/2024', // MM/DD/YYYY — most common format in DB
              status: TRAINING_REPORT_STATUSES.COMPLETE,
            },
          }),
          createSession({
            eventId: mixedEvent.id,
            data: {
              sessionName: 'ISO Format Session',
              startDate: '2026-03-13', // YYYY-MM-DD — was causing error 22008
              status: TRAINING_REPORT_STATUSES.COMPLETE,
            },
          }),
          createSession({
            eventId: mixedEvent.id,
            data: {
              sessionName: 'Short Year Session',
              startDate: '4/21/26', // M/D/YY — was silently sorting to year 0026
              status: TRAINING_REPORT_STATUSES.COMPLETE,
            },
          }),
          createSession({
            eventId: mixedEvent.id,
            data: {
              sessionName: 'Empty String Session',
              startDate: '', // empty string — NULLIF guards this
              status: TRAINING_REPORT_STATUSES.COMPLETE,
            },
          }),
          createSession({
            eventId: mixedEvent.id,
            data: {
              sessionName: 'Null Session',
              // startDate absent — stored as null in JSONB
              status: TRAINING_REPORT_STATUSES.COMPLETE,
            },
          }),
        ]);
      });

      afterAll(async () => {
        await Promise.all(mixedSessions.map((s) => destroySession(s.id)));
        await destroyEvent(mixedEvent.id);
      });

      it('should not throw and should return results sorted DESC when startDate formats are mixed', async () => {
        const result = await getSessionReports({
          sortBy: 'Session_start_date',
          sortDir: 'DESC',
          limit: 100,
          'eventId.ctn': [mixedEventLongId],
        });

        expect(result.rows.length).toBe(5);

        const names = result.rows.map((r) => r.sessionName);
        // PostgreSQL sorts NULLs first on DESC; dated sessions follow newest-to-oldest
        // DESC order: [null, empty string (both NULL)] then 4/21/26 > 2026-03-13 > 11/20/2024
        expect(names.slice(0, 2)).toEqual(
          expect.arrayContaining(['Null Session', 'Empty String Session'])
        );
        expect(names.slice(2)).toEqual([
          'Short Year Session',
          'ISO Format Session',
          'US Format Session',
        ]);
      });

      it('should not throw and should return results sorted ASC when startDate formats are mixed', async () => {
        const result = await getSessionReports({
          sortBy: 'Session_start_date',
          sortDir: 'ASC',
          limit: 100,
          'eventId.ctn': [mixedEventLongId],
        });

        expect(result.rows.length).toBe(5);

        const names = result.rows.map((r) => r.sessionName);
        // PostgreSQL sorts NULLs last on ASC; dated sessions come first oldest-to-newest
        // ASC order: 11/20/2024 < 2026-03-13 < 4/21/26 then [null, empty string]
        expect(names.slice(0, 3)).toEqual([
          'US Format Session',
          'ISO Format Session',
          'Short Year Session',
        ]);
        expect(names.slice(3)).toEqual(
          expect.arrayContaining(['Null Session', 'Empty String Session'])
        );
      });
    });
    describe('sort by endDate with mixed date formats', () => {
      // endDate shares the same CASE casting logic as startDate and had the same
      // production-error surface.  These tests verify it is equally robust.
      const mixedEndEventLongId = 'R01-PD-99802';
      let mixedEndEvent;
      let mixedEndSessions = [];

      beforeAll(async () => {
        mixedEndEvent = await createEvent({
          ownerId: 99_802,
          regionId: 1,
          pocIds: [18],
          collaboratorIds: [18],
          data: {
            eventId: mixedEndEventLongId,
            eventName: 'Mixed End Date Format Event',
            status: TRAINING_REPORT_STATUSES.IN_PROGRESS,
          },
        });

        mixedEndSessions = await Promise.all([
          createSession({
            eventId: mixedEndEvent.id,
            data: {
              sessionName: 'US Format End Session',
              endDate: '11/20/2024', // MM/DD/YYYY
              status: TRAINING_REPORT_STATUSES.COMPLETE,
            },
          }),
          createSession({
            eventId: mixedEndEvent.id,
            data: {
              sessionName: 'ISO Format End Session',
              endDate: '2026-03-13', // YYYY-MM-DD
              status: TRAINING_REPORT_STATUSES.COMPLETE,
            },
          }),
          createSession({
            eventId: mixedEndEvent.id,
            data: {
              sessionName: 'Short Year End Session',
              endDate: '4/21/26', // M/D/YY
              status: TRAINING_REPORT_STATUSES.COMPLETE,
            },
          }),
          createSession({
            eventId: mixedEndEvent.id,
            data: {
              sessionName: 'Malformed End Session',
              endDate: 'not-a-date', // unrecognized — should sort as NULL
              status: TRAINING_REPORT_STATUSES.COMPLETE,
            },
          }),
          createSession({
            eventId: mixedEndEvent.id,
            data: {
              sessionName: 'Empty End Session',
              endDate: '', // empty string — NULLIF guards this
              status: TRAINING_REPORT_STATUSES.COMPLETE,
            },
          }),
        ]);
      });

      afterAll(async () => {
        await Promise.all(mixedEndSessions.map((s) => destroySession(s.id)));
        await destroyEvent(mixedEndEvent.id);
      });

      it('should not throw and should return results sorted DESC when endDate formats are mixed', async () => {
        const result = await getSessionReports({
          sortBy: 'Session_end_date',
          sortDir: 'DESC',
          limit: 100,
          'eventId.ctn': [mixedEndEventLongId],
        });

        expect(result.rows.length).toBe(5);

        const names = result.rows.map((r) => r.sessionName);
        // NULLs (empty, malformed) first on DESC; then newest-to-oldest
        expect(names.slice(0, 2)).toEqual(
          expect.arrayContaining(['Malformed End Session', 'Empty End Session'])
        );
        expect(names.slice(2)).toEqual([
          'Short Year End Session',
          'ISO Format End Session',
          'US Format End Session',
        ]);
      });

      it('should not throw and should return results sorted ASC when endDate formats are mixed', async () => {
        const result = await getSessionReports({
          sortBy: 'Session_end_date',
          sortDir: 'ASC',
          limit: 100,
          'eventId.ctn': [mixedEndEventLongId],
        });

        expect(result.rows.length).toBe(5);

        const names = result.rows.map((r) => r.sessionName);
        // Dated sessions come first oldest-to-newest; NULLs (empty, malformed) last on ASC
        expect(names.slice(0, 3)).toEqual([
          'US Format End Session',
          'ISO Format End Session',
          'Short Year End Session',
        ]);
        expect(names.slice(3)).toEqual(
          expect.arrayContaining(['Malformed End Session', 'Empty End Session'])
        );
      });
    });

    describe('trainers', () => {
      let trainer;

      beforeAll(async () => {
        trainer = await createUser({});
        await db.SessionReportPilotTrainer.create({
          sessionReportPilotId: testSessions[0].id,
          userId: trainer.id,
        });
      });

      afterAll(async () => {
        await db.SessionReportPilotTrainer.destroy({ where: { userId: trainer.id } });
        await db.User.destroy({ where: { id: trainer.id } });
      });

      it('includes associated and other trainer names on each row', async () => {
        const result = await getSessionReports({
          'eventId.ctn': [testEventLongId],
          limit: 'all',
        });

        const rowsBySession = result.rows.reduce(
          (acc, row) => ({ ...acc, [row.sessionName]: row }),
          {}
        );
        const expectedTrainer = await db.User.findByPk(trainer.id, {
          include: [{ model: db.Role, as: 'roles' }],
        });

        expect(rowsBySession['Alpha Session'].trainers.map((t) => t.fullName)).toEqual([
          expectedTrainer.fullName,
          'Guest Trainer',
        ]);
        expect(rowsBySession['Beta Session'].trainers).toEqual([
          { fullName: 'Other-only Trainer' },
        ]);
        expect(rowsBySession['Gamma Session'].trainers).toEqual([]);
      });
    });

    describe('participant counts with non-numeric data', () => {
      // The session form writes '' into whichever participant fields don't apply to the
      // selected delivery method, so these values are routine. Casting them to ::integer in
      // SQL raised "invalid input syntax for type integer" and failed the whole table.
      const participantEventLongId = 'R01-PD-99803';
      let participantEvent;
      let participantSessions = [];

      beforeAll(async () => {
        participantEvent = await createEvent({
          ownerId: 99_803,
          regionId: 1,
          pocIds: [18],
          collaboratorIds: [18],
          data: {
            eventId: participantEventLongId,
            eventName: 'Participant Count Event',
            status: TRAINING_REPORT_STATUSES.IN_PROGRESS,
          },
        });

        participantSessions = await Promise.all([
          createSession({
            eventId: participantEvent.id,
            data: {
              sessionName: 'In Person Session',
              deliveryMethod: 'in-person',
              numberOfParticipants: 12,
              // blanked by the form because they don't apply to this delivery method
              numberOfParticipantsInPerson: '',
              numberOfParticipantsVirtually: '',
              status: TRAINING_REPORT_STATUSES.COMPLETE,
            },
          }),
          createSession({
            eventId: participantEvent.id,
            data: {
              sessionName: 'Empty Count Session',
              deliveryMethod: 'virtual',
              numberOfParticipants: '', // the row that was breaking the whole query
              status: TRAINING_REPORT_STATUSES.COMPLETE,
            },
          }),
          createSession({
            eventId: participantEvent.id,
            data: {
              sessionName: 'Missing Count Session',
              deliveryMethod: 'virtual',
              // numberOfParticipants absent — stored as null in JSONB
              status: TRAINING_REPORT_STATUSES.COMPLETE,
            },
          }),
          createSession({
            eventId: participantEvent.id,
            data: {
              sessionName: 'Hybrid Session',
              deliveryMethod: 'hybrid',
              numberOfParticipants: '',
              numberOfParticipantsInPerson: 3,
              numberOfParticipantsVirtually: 4,
              status: TRAINING_REPORT_STATUSES.COMPLETE,
            },
          }),
        ]);
      });

      afterAll(async () => {
        await Promise.all(participantSessions.map((s) => destroySession(s.id)));
        await destroyEvent(participantEvent.id);
      });

      it('should not throw and should derive participantCount the same way other pages do', async () => {
        const result = await getSessionReports({
          limit: 100,
          'eventId.ctn': [participantEventLongId],
        });

        expect(result.rows.length).toBe(4);

        const counts = result.rows.reduce(
          (acc, row) => ({ ...acc, [row.sessionName]: row.participantCount }),
          {}
        );

        expect(counts['In Person Session']).toBe(12);
        expect(counts['Empty Count Session']).toBe(0);
        expect(counts['Missing Count Session']).toBe(0);
        expect(counts['Hybrid Session']).toBe(7);
      });
    });
  });

  describe('getSessionReports pagination stability', () => {
    // Every session under an event shares that event's eventId, so sorting by Event ID -- the
    // default for the training reports table -- is nothing but ties. Dates, topics and goals tie
    // just as freely. Without a unique tiebreaker Postgres may order those ties differently for
    // each LIMIT/OFFSET query, which served the same session on more than one page and hid
    // others entirely.
    let tiedEvent;
    let tiedSessions = [];
    const tiedEventLongId = 'R01-PD-99801';

    beforeAll(async () => {
      tiedEvent = await createEvent({
        ownerId: 99_801,
        regionId: 1,
        pocIds: [18],
        collaboratorIds: [18],
        data: {
          eventId: tiedEventLongId,
          eventName: 'Tied Sort Values Event',
          status: TRAINING_REPORT_STATUSES.IN_PROGRESS,
        },
      });

      // enough rows that each page is a differently sized sort
      tiedSessions = await Promise.all(
        ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((letter) =>
          createSession({
            eventId: tiedEvent.id,
            data: {
              sessionName: `Tied Session ${letter}`,
              startDate: '02/01/2024',
              endDate: '02/02/2024',
              objectiveTopics: ['Shared Topic'],
              status: TRAINING_REPORT_STATUSES.COMPLETE,
            },
          })
        )
      );
    });

    afterAll(async () => {
      await Promise.all(tiedSessions.map((session) => destroySession(session.id)));
      await destroyEvent(tiedEvent.id);
    });

    const pageThrough = async (sortBy, sortDir, limit) => {
      const offsets = tiedSessions
        .map((_session, index) => index * limit)
        .filter((offset) => offset < tiedSessions.length);

      const pages = await Promise.all(
        offsets.map((offset) =>
          getSessionReports({
            sortBy,
            sortDir,
            limit,
            offset,
            'eventId.ctn': [tiedEventLongId],
          })
        )
      );

      return pages.map((page) => page.rows.map((row) => row.id));
    };

    it('breaks ties on session id', async () => {
      const ascending = await getSessionReports({
        sortBy: 'Event_ID',
        sortDir: 'ASC',
        limit: 100,
        'eventId.ctn': [tiedEventLongId],
      });
      const ascendingIds = ascending.rows.map((row) => row.id);

      expect(ascendingIds.length).toBe(tiedSessions.length);
      expect(ascendingIds).toEqual([...ascendingIds].sort((a, b) => a - b));

      const descending = await getSessionReports({
        sortBy: 'Event_ID',
        sortDir: 'DESC',
        limit: 100,
        'eventId.ctn': [tiedEventLongId],
      });

      expect(descending.rows.map((row) => row.id)).toEqual([...ascendingIds].reverse());
    });

    it('returns the same order for identical queries', async () => {
      const query = {
        sortBy: 'Session_start_date',
        sortDir: 'ASC',
        limit: 100,
        'eventId.ctn': [tiedEventLongId],
      };

      const [first, second] = await Promise.all([
        getSessionReports(query),
        getSessionReports(query),
      ]);

      expect(first.rows.map((row) => row.id)).toEqual(second.rows.map((row) => row.id));
    });

    it('returns each session exactly once when paging through tied event ids', async () => {
      const ids = (await pageThrough('Event_ID', 'DESC', 2)).flat();

      expect(new Set(ids).size).toBe(ids.length);
      expect([...ids].sort((a, b) => a - b)).toEqual(
        tiedSessions.map((session) => session.id).sort((a, b) => a - b)
      );
    });

    it('returns each session exactly once when paging through tied start dates', async () => {
      const ids = (await pageThrough('Session_start_date', 'ASC', 3)).flat();

      expect(new Set(ids).size).toBe(ids.length);
      expect([...ids].sort((a, b) => a - b)).toEqual(
        tiedSessions.map((session) => session.id).sort((a, b) => a - b)
      );
    });
  });

  describe('getSessionReportsByRecipient', () => {
    let recipient;
    let otherRecipient;
    let recipientGrantInRegion1;
    let recipientGrantInRegion2;
    let otherRecipientGrant;
    let regionOneEvent;
    let regionTwoEvent;
    let createdSessions = [];

    beforeAll(async () => {
      recipient = await createRecipient({
        name: `Recipient-${faker.string.uuid()}`,
      });

      otherRecipient = await createRecipient({
        name: `Recipient-${faker.string.uuid()}`,
      });

      recipientGrantInRegion1 = await db.Grant.create({
        id: faker.number.int({ min: 0, max: 99999 }),
        number: faker.string.sample(),
        recipientId: recipient.id,
        regionId: 1,
        status: 'Active',
      });

      recipientGrantInRegion2 = await db.Grant.create({
        id: faker.number.int({ min: 0, max: 99999 }),
        number: faker.string.sample(),
        recipientId: recipient.id,
        regionId: 2,
        status: 'Active',
      });

      otherRecipientGrant = await db.Grant.create({
        id: faker.number.int({ min: 0, max: 99999 }),
        number: faker.string.sample(),
        recipientId: otherRecipient.id,
        regionId: 2,
        status: 'Active',
      });

      regionOneEvent = await createEvent({
        ownerId: faker.number.int({ min: 0, max: 99999 }),
        regionId: 1,
        pocIds: [18],
        collaboratorIds: [18],
        data: {
          eventId: `R01-PD-RECIPIENT-${faker.number.int({ min: 0, max: 99999 })}`,
          eventName: 'Recipient Filter Region 1',
          status: TRAINING_REPORT_STATUSES.IN_PROGRESS,
        },
      });

      regionTwoEvent = await createEvent({
        ownerId: faker.number.int({ min: 0, max: 99999 }),
        regionId: 2,
        pocIds: [18],
        collaboratorIds: [18],
        data: {
          eventId: `R02-PD-RECIPIENT-${faker.number.int({ min: 0, max: 99999 })}`,
          eventName: 'Recipient Filter Region 2',
          status: TRAINING_REPORT_STATUSES.IN_PROGRESS,
        },
      });

      createdSessions = await Promise.all([
        createSession({
          eventId: regionOneEvent.id,
          data: {
            sessionName: 'Recipient Session Region 1',
            status: TRAINING_REPORT_STATUSES.COMPLETE,
            recipients: [{ label: 'Grant 1', value: recipientGrantInRegion1.id }],
          },
        }),
        createSession({
          eventId: regionTwoEvent.id,
          data: {
            sessionName: 'Recipient Session Region 2',
            status: TRAINING_REPORT_STATUSES.COMPLETE,
            // store as string to validate cast guard logic
            recipients: [{ label: 'Grant 2', value: String(recipientGrantInRegion2.id) }],
          },
        }),
        createSession({
          eventId: regionTwoEvent.id,
          data: {
            sessionName: 'Other Recipient Session',
            status: TRAINING_REPORT_STATUSES.COMPLETE,
            recipients: [{ label: 'Other Grant', value: otherRecipientGrant.id }],
          },
        }),
      ]);
    });

    afterAll(async () => {
      await Promise.all((createdSessions || []).map((s) => destroySession(s.id)));

      if (regionOneEvent) await destroyEvent(regionOneEvent.id);
      if (regionTwoEvent) await destroyEvent(regionTwoEvent.id);

      await db.Grant.destroy({
        where: {
          id: [
            recipientGrantInRegion1?.id,
            recipientGrantInRegion2?.id,
            otherRecipientGrant?.id,
          ].filter(Boolean),
        },
        individualHooks: true,
      });

      await db.Recipient.destroy({
        where: {
          id: [recipient?.id, otherRecipient?.id].filter(Boolean),
        },
      });
    });

    it('returns sessions where the recipient grant ids are listed in session recipients', async () => {
      const result = await getSessionReportsByRecipient({
        recipientId: recipient.id,
        limit: 100,
        sortBy: 'id',
        sortDir: 'ASC',
      });

      const names = result.rows.map((r) => r.sessionName);

      expect(result.count).toBe(2);
      expect(names).toEqual(
        expect.arrayContaining(['Recipient Session Region 1', 'Recipient Session Region 2'])
      );
      expect(names).not.toContain('Other Recipient Session');
    });

    it('ignores region restrictions and still returns sessions from all regions', async () => {
      const result = await getSessionReportsByRecipient({
        recipientId: recipient.id,
        limit: 100,
        sortBy: 'id',
        sortDir: 'ASC',
        // Deliberately restrictive; cloned function should ignore region filters.
        'region.in': ['1'],
      });

      const names = result.rows.map((r) => r.sessionName);

      expect(result.count).toBe(2);
      expect(names).toEqual(
        expect.arrayContaining(['Recipient Session Region 1', 'Recipient Session Region 2'])
      );
    });
  });
});
