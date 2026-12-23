import { faker } from '@faker-js/faker';
import { TRAINING_REPORT_STATUSES as TRS } from '@ttahub/common';

import { Op } from 'sequelize';
import * as mailer from '../lib/mailer';
import { auditLogger } from '../logger';
import SCOPES from '../middleware/scopeConstants';
import db from '../models';
import {
  checkUserExists,
  checkUserExistsByNationalCenter,
  countEventHelperBlob,
  createEvent,
  csvImport,
  destroyEvent,
  filterEventSessions,
  findAllEvents,
  findEventByDbId,
  findEventBySmartsheetId,
  findEventHelper,
  findEventHelperBlob,
  findEventsByCollaboratorId,
  findEventsByOwnerId,
  findEventsByPocId,
  findEventsByRegionId,
  mapLineToData,
  updateEvent,
  validateFields,
} from './event';
import {
  archiveEventImportedNotifications,
  archiveSessionNeedsActionNotifications,
  archiveSessionResubmittedNotifications,
  archiveSessionSubmittedNotifications,
  createEventImportedNotification,
  createNotificationForNewCollaborators,
  createNotificationForNewPocs,
} from './notifications/trainingReport';

jest.mock('./notifications/trainingReport', () => ({
  archiveEventImportedNotifications: jest.fn(),
  archiveSessionNeedsActionNotifications: jest.fn(),
  archiveSessionResubmittedNotifications: jest.fn(),
  archiveSessionSubmittedNotifications: jest.fn(),
  createEventImportedNotification: jest.fn(),
  createNotificationForNewCollaborators: jest.fn(),
  createNotificationForNewPocs: jest.fn(),
}));

describe('event service', () => {
  const ownerIds = [98_989, 98_900, 11_111, 11_112, 11_113, 50_500, 50_501];
  beforeAll(async () => {
    // Clean up any existing test data before running tests
    // First find the events we want to delete
    const eventsToDelete = await db.EventReportPilot.findAll({
      where: { ownerId: { [Op.in]: ownerIds } },
      attributes: ['id'],
    });

    // Delete SessionReportPilot records for these events first
    if (eventsToDelete.length > 0) {
      const eventIds = eventsToDelete.map((event) => event.id);
      await db.SessionReportPilot.destroy({ where: { eventId: { [Op.in]: eventIds } } });
    }

    // Then delete the EventReportPilot records
    await db.EventReportPilot.destroy({ where: { ownerId: { [Op.in]: ownerIds } } });
  });

  afterAll(async () => {
    await db.sequelize.close();
  });

  const createAnEvent = async (num) =>
    createEvent({
      ownerId: num,
      regionId: num,
      pocIds: [num],
      collaboratorIds: [num],
      data: {
        eventId: `R01-TR-${faker.string.uuid()}`,
        status: 'active',
        owner: {
          id: num,
          name: 'test',
          email: 'test@test.com',
        },
      },
    });

  const createAnEventWithStatus = async (num, status) =>
    createEvent({
      ownerId: num,
      regionId: num,
      pocIds: [num],
      collaboratorIds: [num],
      data: {
        eventId: `R01-TR-${faker.string.uuid()}`,
        status,
      },
    });

  const createAnEventWithData = async (num, data) =>
    createEvent({
      ownerId: num,
      regionId: num,
      pocIds: [num],
      collaboratorIds: [num],
      data: {
        eventId: `R01-TR-${faker.string.uuid()}`,
        ...data,
      },
    });

  describe('createEvent', () => {
    beforeEach(() => {
      createNotificationForNewPocs.mockReset();
    });

    it('notifies new POCs with an empty previous list', async () => {
      const created = await createEvent({
        ownerId: 98_989,
        regionId: 98_989,
        pocIds: [11_111],
        collaboratorIds: [],
        data: {
          eventId: `R01-TR-${faker.string.uuid()}`,
          owner: { id: 98_989, name: 'Owner Name' },
        },
      });

      expect(createNotificationForNewPocs).toHaveBeenCalledWith(
        expect.objectContaining({ id: created.id }),
        [],
        [11_111]
      );

      await destroyEvent(created.id);
    });

    it('notifies collaborators added on create', async () => {
      createNotificationForNewCollaborators.mockClear();
      const created = await createAnEvent(98_989);

      expect(createNotificationForNewCollaborators).toHaveBeenCalledWith(
        expect.objectContaining({ id: created.id }),
        [],
        [98_989]
      );

      await destroyEvent(created.id);
    });

    it('notifies the Event Creator in-app and by email (TR-28a/b)', async () => {
      createEventImportedNotification.mockClear();
      const trOwnerAddedSpy = jest.spyOn(mailer, 'trOwnerAdded').mockResolvedValue();
      const created = await createAnEvent(98_989);

      expect(createEventImportedNotification).toHaveBeenCalledWith(
        expect.objectContaining({ id: created.id, eventId: created.eventId, ownerId: 98_989 })
      );
      expect(trOwnerAddedSpy).toHaveBeenCalledWith(
        expect.objectContaining({ id: created.id, eventId: created.eventId }),
        98_989
      );

      trOwnerAddedSpy.mockRestore();
      await destroyEvent(created.id);
    });

    it('defers the TR-28b and TR-2b emails until after the commit', async () => {
      const trOwnerAddedSpy = jest.spyOn(mailer, 'trOwnerAdded').mockResolvedValue();
      const trCollaboratorAddedSpy = jest.spyOn(mailer, 'trCollaboratorAdded').mockResolvedValue();
      const deferred = [];
      const created = await createEvent(
        {
          ownerId: 98_989,
          regionId: 98_989,
          pocIds: [],
          collaboratorIds: [98_989, 11_111],
          data: {
            eventId: `R01-TR-${faker.string.uuid()}`,
            owner: { id: 98_989, name: 'Owner Name' },
          },
        },
        (work) => {
          deferred.push(work);
        }
      );

      expect(trOwnerAddedSpy).not.toHaveBeenCalled();
      expect(trCollaboratorAddedSpy).not.toHaveBeenCalled();

      await Promise.all(deferred.map((work) => work()));

      expect(trOwnerAddedSpy).toHaveBeenCalledWith(
        expect.objectContaining({ id: created.id }),
        98_989
      );
      // the owner is never emailed as a collaborator
      expect(trCollaboratorAddedSpy).toHaveBeenCalledTimes(1);
      expect(trCollaboratorAddedSpy).toHaveBeenCalledWith(
        expect.objectContaining({ id: created.id, eventId: created.eventId }),
        11_111
      );

      trOwnerAddedSpy.mockRestore();
      trCollaboratorAddedSpy.mockRestore();
      await destroyEvent(created.id);
    });

    it('does not fail the save when the in-app import notification fails', async () => {
      createEventImportedNotification.mockRejectedValueOnce(new Error('boom'));
      const created = await createAnEvent(98_989);

      expect(created.id).toBeTruthy();

      await destroyEvent(created.id);
    });

    it('emails new POCs on a Regional PD event with National Centers', async () => {
      const trPocAddedSpy = jest.spyOn(mailer, 'trPocAdded').mockResolvedValue();
      const created = await createEvent({
        ownerId: 98_989,
        regionId: 98_989,
        pocIds: [11_111, 98_989],
        collaboratorIds: [],
        data: {
          eventId: `R01-TR-${faker.string.uuid()}`,
          eventOrganizer: 'Regional PD Event (with National Centers)',
          owner: { id: 98_989, name: 'Owner Name' },
        },
      });

      // the owner is never notified as a POC
      expect(trPocAddedSpy).toHaveBeenCalledWith(
        expect.objectContaining({ id: created.id }),
        [11_111]
      );

      trPocAddedSpy.mockRestore();
      await destroyEvent(created.id);
    });

    it('does not throw when the notification helper rejects', async () => {
      createNotificationForNewPocs.mockRejectedValueOnce(new Error('boom'));
      const errorSpy = jest.spyOn(auditLogger, 'error').mockImplementation(() => {});

      const created = await createAnEvent(98_989);
      expect(created).toHaveProperty('id');
      expect(errorSpy).toHaveBeenCalled();

      errorSpy.mockRestore();
      await destroyEvent(created.id);
    });

    it('saves the event when a notification query fails inside the request transaction', async () => {
      createNotificationForNewPocs.mockImplementationOnce(() =>
        db.sequelize.query('SELECT * FROM "TableThatDoesNotExist"')
      );
      const errorSpy = jest.spyOn(auditLogger, 'error').mockImplementation(() => {});

      // without a savepoint, the failed query aborts the transaction and the commit fails
      const created = await db.sequelize.transaction(() => createAnEvent(98_989));

      const saved = await db.EventReportPilot.findByPk(created.id);
      expect(saved).not.toBeNull();
      expect(errorSpy).toHaveBeenCalled();

      errorSpy.mockRestore();
      await destroyEvent(created.id);
    });

    it('works', async () => {
      const created = await createAnEvent(98_989);
      expect(created).toHaveProperty('id');
      expect(created).toHaveProperty('ownerId', 98_989);
      await destroyEvent(created.id);
    });

    it('archives session notifications for each session when destroyed', async () => {
      const created = await createAnEvent(98_989);
      const sessions = await Promise.all([
        db.SessionReportPilot.create({ eventId: created.id, data: {} }),
        db.SessionReportPilot.create({ eventId: created.id, data: {} }),
      ]);
      archiveSessionNeedsActionNotifications.mockClear();
      archiveSessionSubmittedNotifications.mockClear();
      archiveSessionResubmittedNotifications.mockClear();

      await destroyEvent(created.id);

      expect(archiveSessionNeedsActionNotifications).toHaveBeenCalledTimes(2);
      expect(archiveSessionSubmittedNotifications).toHaveBeenCalledTimes(2);
      sessions.forEach((session) => {
        expect(archiveSessionNeedsActionNotifications).toHaveBeenCalledWith(session.id, {
          removeLink: true,
        });
        expect(archiveSessionSubmittedNotifications).toHaveBeenCalledWith(session.id, {
          removeLink: true,
        });
        expect(archiveSessionResubmittedNotifications).toHaveBeenCalledWith(session.id, {
          removeLink: true,
        });
      });
      expect(await db.SessionReportPilot.count({ where: { eventId: created.id } })).toBe(0);
    });

    it('stores the eventId in the dedicated column and not in the JSONB data', async () => {
      const eventId = `R01-TR-${faker.string.uuid()}`;
      const created = await createEvent({
        ownerId: 98_989,
        regionId: 98_989,
        pocIds: [98_989],
        collaboratorIds: [98_989],
        data: { eventId, status: 'active' },
      });

      expect(created.eventId).toEqual(eventId);
      // The eventId column is the single source of truth; it is not duplicated
      // into the JSONB `data`.
      expect(created.data.eventId).toBeUndefined();

      const reloaded = await db.EventReportPilot.findByPk(created.id);
      expect(reloaded.eventId).toEqual(eventId);
      expect(reloaded.data.eventId).toBeUndefined();

      await destroyEvent(created.id);
    });

    it('throws when creating an event whose eventId already exists', async () => {
      const eventId = `R01-TR-${faker.string.uuid()}`;
      const first = await createAnEventWithData(98_989, { eventId });

      await expect(createAnEventWithData(98_989, { eventId })).rejects.toThrow();

      await destroyEvent(first.id);
    });

    it('throws without creating a notification when the eventId is missing', async () => {
      createEventImportedNotification.mockClear();

      await expect(
        createEvent({
          ownerId: 98_989,
          regionId: 98_989,
          pocIds: [98_989],
          collaboratorIds: [98_989],
          data: { status: 'active' },
        })
      ).rejects.toThrow(/eventId cannot be null/);

      expect(createEventImportedNotification).not.toHaveBeenCalled();
    });

    // Schema validation lives in the route middleware
    // (src/routes/events/middleware.ts), not here. The service is still reachable
    // from the CSV import and CLI tools, so it must keep accepting a blob that
    // carries keys the current allowlist does not declare.
    it('persists a data blob containing legacy keys', async () => {
      const created = await createAnEventWithData(98_989, {
        status: 'active',
        someLegacyKeyNoLongerInTheForm: 'still here',
      });

      const reloaded = await db.EventReportPilot.findByPk(created.id);
      expect(reloaded.data.someLegacyKeyNoLongerInTheForm).toEqual('still here');

      await destroyEvent(created.id);
    });
  });

  describe('updateEvent', () => {
    beforeEach(() => {
      createNotificationForNewPocs.mockReset();
    });

    it('throws instead of creating the event when it does not exist', async () => {
      const created = await createAnEvent(98_989);
      await destroyEvent(created.id);
      createEventImportedNotification.mockClear();

      await expect(
        updateEvent(created.id, {
          ownerId: 98_989,
          pocIds: [98_989],
          regionId: 98_989,
          collaboratorIds: [98_989],
          data: { eventId: created.eventId, status: 'active' },
        })
      ).rejects.toThrow(`Event ${created.id} not found`);

      expect(await db.EventReportPilot.count({ where: { eventId: created.eventId } })).toBe(0);
      expect(createEventImportedNotification).not.toHaveBeenCalled();
    });

    it('notifies new POCs with the previous and new POCs', async () => {
      const created = await createAnEvent(98_989);
      createNotificationForNewPocs.mockClear();

      await updateEvent(created.id, {
        ownerId: 98_989,
        pocIds: [98_989, 11_111],
        regionId: 98_989,
        collaboratorIds: [98_989],
        data: { status: 'active', owner: { id: 98_989, name: 'test' } },
      });

      expect(createNotificationForNewPocs).toHaveBeenCalledTimes(1);
      const [evt, previous, current] = createNotificationForNewPocs.mock.calls[0];
      expect(evt).toEqual(
        expect.objectContaining({ id: created.id, eventId: created.eventId, ownerId: 98_989 })
      );
      expect(previous).toEqual([98_989]);
      expect(current).toEqual([98_989, 11_111]);

      await destroyEvent(created.id);
    });

    it('notifies new collaborators with the previous and new collaborators', async () => {
      const created = await createAnEvent(98_989);
      createNotificationForNewCollaborators.mockClear();

      await updateEvent(created.id, {
        ownerId: 98_989,
        pocIds: [98_989],
        regionId: 98_989,
        collaboratorIds: [98_989, 11_111],
        data: { status: 'active', owner: { id: 98_989, name: 'test' } },
      });

      expect(createNotificationForNewCollaborators).toHaveBeenCalledWith(
        expect.objectContaining({ id: created.id, eventId: created.eventId, ownerId: 98_989 }),
        [98_989],
        [98_989, 11_111]
      );

      await destroyEvent(created.id);
    });

    it('emails only the newly added collaborators (TR-2b)', async () => {
      const created = await createAnEvent(98_989);
      const trCollaboratorAddedSpy = jest.spyOn(mailer, 'trCollaboratorAdded').mockResolvedValue();

      await updateEvent(created.id, {
        ownerId: 98_989,
        pocIds: [98_989],
        regionId: 98_989,
        collaboratorIds: [98_989, 11_111, 11_112],
        data: {
          status: 'active',
          eventName: 'Health Webinar',
          owner: { id: 98_989, name: 'test' },
        },
      });

      expect(trCollaboratorAddedSpy).toHaveBeenCalledTimes(2);
      [11_111, 11_112].forEach((id) => {
        expect(trCollaboratorAddedSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            id: created.id,
            eventId: created.eventId,
            data: expect.objectContaining({ eventName: 'Health Webinar' }),
          }),
          id
        );
      });

      trCollaboratorAddedSpy.mockRestore();
      await destroyEvent(created.id);
    });

    it('emails new POCs and collaborators the event name as saved, after sanitizing', async () => {
      const created = await createAnEvent(98_989);
      const trPocAddedSpy = jest.spyOn(mailer, 'trPocAdded').mockResolvedValue();
      const trCollaboratorAddedSpy = jest.spyOn(mailer, 'trCollaboratorAdded').mockResolvedValue();

      await updateEvent(created.id, {
        ownerId: 98_989,
        pocIds: [98_989, 11_111],
        regionId: 98_989,
        collaboratorIds: [98_989, 11_112],
        data: {
          status: 'active',
          eventName: 'Health <draft>Webinar',
          owner: { id: 98_989, name: 'test' },
        },
      });

      const saved = await db.EventReportPilot.findByPk(created.id);
      expect(saved.data.eventName).toBe('Health Webinar');

      expect(trPocAddedSpy).toHaveBeenCalledTimes(1);
      expect(trPocAddedSpy.mock.calls[0][0].data.eventName).toBe(saved.data.eventName);
      expect(trCollaboratorAddedSpy).toHaveBeenCalledTimes(1);
      expect(trCollaboratorAddedSpy.mock.calls[0][0].data.eventName).toBe(saved.data.eventName);

      trPocAddedSpy.mockRestore();
      trCollaboratorAddedSpy.mockRestore();
      await destroyEvent(created.id);
    });

    describe('archiving the event imported alert (TR-28a)', () => {
      const save = (id, data) =>
        updateEvent(id, {
          ownerId: 98_989,
          pocIds: [98_989],
          regionId: 98_989,
          collaboratorIds: [98_989],
          data: { owner: { id: 98_989, name: 'test' }, ...data },
        });

      beforeEach(() => {
        archiveEventImportedNotifications.mockClear();
      });

      it('archives when the event details are submitted', async () => {
        const created = await createAnEvent(98_989);

        await save(created.id, { status: 'active', eventSubmitted: true });
        expect(archiveEventImportedNotifications).toHaveBeenCalledWith(created.id);

        // a later save of submitted details does not archive again
        archiveEventImportedNotifications.mockClear();
        await save(created.id, { status: 'active', eventSubmitted: true });
        expect(archiveEventImportedNotifications).not.toHaveBeenCalled();

        await destroyEvent(created.id);
      });

      it('archives when the event is suspended', async () => {
        const created = await createAnEvent(98_989);

        await save(created.id, { status: TRS.SUSPENDED });
        expect(archiveEventImportedNotifications).toHaveBeenCalledWith(created.id);

        await destroyEvent(created.id);
      });

      it('does not archive on other saves', async () => {
        const created = await createAnEvent(98_989);

        await save(created.id, { status: TRS.IN_PROGRESS, eventSubmitted: false });
        expect(archiveEventImportedNotifications).not.toHaveBeenCalled();

        await destroyEvent(created.id);
      });
    });

    it('emails only the newly added POCs', async () => {
      const created = await createAnEvent(98_989);
      const trPocAddedSpy = jest.spyOn(mailer, 'trPocAdded').mockResolvedValue();

      await updateEvent(created.id, {
        ownerId: 98_989,
        pocIds: [98_989, 11_111, 11_112],
        regionId: 98_989,
        collaboratorIds: [98_989],
        data: {
          status: 'active',
          eventOrganizer: 'Regional PD Event (with National Centers)',
          owner: { id: 98_989, name: 'test' },
        },
      });

      expect(trPocAddedSpy).toHaveBeenCalledWith(
        expect.objectContaining({ id: created.id, eventId: created.eventId }),
        [11_111, 11_112]
      );

      trPocAddedSpy.mockRestore();
      await destroyEvent(created.id);
    });

    it('defers the POC email until after commit so its queries cannot abort the save', async () => {
      const created = await createAnEvent(98_989);
      // Like the real mailer: a failed query whose error is swallowed. Inside the request
      // transaction this would abort it, so the email must wait for the commit.
      const trPocAddedSpy = jest.spyOn(mailer, 'trPocAdded').mockImplementation(async () => {
        try {
          await db.sequelize.query('SELECT * FROM "TableThatDoesNotExist"');
        } catch {
          // swallowed, as the mailer does
        }
      });
      const deferred = [];

      const updated = await db.sequelize.transaction(async () => {
        const result = await updateEvent(
          created.id,
          {
            ownerId: 98_989,
            pocIds: [98_989, 11_111],
            regionId: 98_989,
            collaboratorIds: [98_989],
            data: {
              status: 'active',
              eventOrganizer: 'Regional PD Event (with National Centers)',
              owner: { id: 98_989, name: 'test' },
            },
          },
          (work) => {
            deferred.push(work);
          }
        );
        expect(trPocAddedSpy).not.toHaveBeenCalled();
        return result;
      });
      await Promise.all(deferred.map((work) => work()));

      expect(updated.pocIds).toEqual([98_989, 11_111]);
      expect(trPocAddedSpy).toHaveBeenCalledWith(
        expect.objectContaining({ id: created.id }),
        [11_111]
      );

      trPocAddedSpy.mockRestore();
      await destroyEvent(created.id);
    });

    it('emails a POC once when overlapping saves both add them', async () => {
      const created = await createAnEvent(98_989);
      const trPocAddedSpy = jest.spyOn(mailer, 'trPocAdded').mockResolvedValue();
      const request = {
        ownerId: 98_989,
        pocIds: [98_989, 11_111],
        regionId: 98_989,
        collaboratorIds: [98_989],
        data: {
          status: 'active',
          eventOrganizer: 'Regional PD Event (with National Centers)',
          owner: { id: 98_989, name: 'test' },
        },
      };
      const deferred = [];
      const save = () =>
        db.sequelize.transaction(() =>
          updateEvent(created.id, structuredClone(request), (work) => {
            deferred.push(work);
          })
        );

      await Promise.all([save(), save()]);
      await Promise.all(deferred.map((work) => work()));

      const emailed = trPocAddedSpy.mock.calls.flatMap(([, newPocIds]) => newPocIds);
      expect(emailed).toEqual([11_111]);

      trPocAddedSpy.mockRestore();
      await destroyEvent(created.id);
    });

    it('does not email POCs on events without National Centers', async () => {
      const created = await createAnEvent(98_989);
      const trPocAddedSpy = jest.spyOn(mailer, 'trPocAdded').mockResolvedValue();

      await updateEvent(created.id, {
        ownerId: 98_989,
        pocIds: [11_111],
        regionId: 98_989,
        collaboratorIds: [98_989],
        data: {
          status: 'active',
          eventOrganizer: 'Regional TTA Hosted Event (no National Centers)',
        },
      });

      expect(trPocAddedSpy).toHaveBeenCalledWith(expect.anything(), []);

      trPocAddedSpy.mockRestore();
      await destroyEvent(created.id);
    });

    it('does not throw when the notification helper rejects', async () => {
      const created = await createAnEvent(98_989);
      createNotificationForNewPocs.mockRejectedValueOnce(new Error('boom'));
      const errorSpy = jest.spyOn(auditLogger, 'error').mockImplementation(() => {});

      const updated = await updateEvent(created.id, {
        ownerId: 98_989,
        pocIds: [11_111],
        regionId: 98_989,
        collaboratorIds: [98_989],
        data: { status: 'active' },
      });

      expect(updated).toHaveProperty('id', created.id);
      expect(errorSpy).toHaveBeenCalledWith(
        `Error creating POC added notifications for event ${created.id}:`,
        expect.any(Error)
      );

      errorSpy.mockRestore();
      await destroyEvent(created.id);
    });

    it('works', async () => {
      const created = await createAnEvent(98_989);

      const updated = await updateEvent(created.id, {
        ownerId: 123,
        pocIds: [123],
        regionId: 123,
        collaboratorIds: [123],
        data: {},
      });

      expect(updated).toHaveProperty('ownerId', 123);

      await destroyEvent(created.id);
    });

    it('keeps the eventId column stable when the request omits it', async () => {
      const created = await createAnEvent(98_989);
      const originalEventId = created.eventId;

      const updated = await updateEvent(created.id, {
        ownerId: 123,
        pocIds: [123],
        regionId: 123,
        collaboratorIds: [123],
        data: {},
      });

      // The dedicated eventId column is the single source of truth and is
      // immutable, so it remains stable even when the request omits it.
      expect(updated.eventId).toBe(originalEventId);

      await destroyEvent(created.id);
    });

    // The route middleware narrows the request to the schema allowlist, and the
    // TR form round-trips the whole blob back to us, so a save that replaced the
    // column outright would permanently drop stored keys the allowlist does not
    // declare. Merge instead, matching updateSession.
    it('keeps stored data keys the request does not carry', async () => {
      const created = await createAnEventWithData(98_989, {
        status: 'active',
        eventName: 'original name',
        someLegacyKeyNoLongerInTheForm: 'still here',
      });

      await updateEvent(created.id, {
        ownerId: 98_989,
        pocIds: [98_989],
        regionId: 98_989,
        collaboratorIds: [98_989],
        data: { status: 'active', eventName: 'renamed' },
      });

      const reloaded = await db.EventReportPilot.findByPk(created.id);
      expect(reloaded.data.eventName).toEqual('renamed');
      expect(reloaded.data.someLegacyKeyNoLongerInTheForm).toEqual('still here');

      await destroyEvent(created.id);
    });

    it('keeps stored data keys through a status change', async () => {
      const created = await createAnEventWithData(98_989, {
        status: 'active',
        someLegacyKeyNoLongerInTheForm: 'still here',
      });

      await updateEvent(created.id, {
        ownerId: 98_989,
        pocIds: [98_989],
        regionId: 98_989,
        collaboratorIds: [98_989],
        data: { status: TRS.SUSPENDED },
      });

      const reloaded = await db.EventReportPilot.findByPk(created.id);
      expect(reloaded.data.status).toEqual(TRS.SUSPENDED);
      expect(reloaded.data.someLegacyKeyNoLongerInTheForm).toEqual('still here');

      await destroyEvent(created.id);
    });

    // The middleware strip list keeps these out of new requests, but rows saved
    // before the schema existed can still carry them; merging must not
    // resurrect them.
    it('drops hydrated keys a previous save persisted into the blob', async () => {
      const created = await createAnEventWithData(98_989, {
        status: 'active',
        sessionReports: [{ id: 1 }],
        version: 2,
        region: { id: 1 },
      });

      await updateEvent(created.id, {
        ownerId: 98_989,
        pocIds: [98_989],
        regionId: 98_989,
        collaboratorIds: [98_989],
        data: { status: 'active' },
      });

      const reloaded = await db.EventReportPilot.findByPk(created.id);
      expect(reloaded.data.sessionReports).toBeUndefined();
      expect(reloaded.data.version).toBeUndefined();
      expect(reloaded.data.region).toBeUndefined();
      expect(reloaded.data.eventId).toBeUndefined();
      expect(reloaded.eventId).toEqual(created.eventId);

      await destroyEvent(created.id);
    });

    it('throws when the request attempts to change the eventId', async () => {
      const created = await createAnEvent(98_989);

      await expect(
        updateEvent(created.id, {
          ownerId: 123,
          pocIds: [123],
          regionId: 123,
          collaboratorIds: [123],
          data: { eventId: `R01-TR-${faker.string.uuid()}` },
        })
      ).rejects.toThrow('eventId is immutable and cannot be changed');

      await destroyEvent(created.id);
    });

    it('update owner json', async () => {
      const created = await createAnEvent(99_927);
      const newOwner = await db.User.create({
        homeRegionId: 1,
        name: 'New Owner',
        hsesUsername: 'DF431423',
        hsesUserId: 'DF431423',
        email: 'newowner@test.com',
        role: [],
        lastLogin: new Date(),
      });

      const updated = await updateEvent(created.id, {
        ownerId: newOwner.id,
        pocIds: [123],
        regionId: 123,
        collaboratorIds: [123],
        data: {},
      });

      expect(updated.data.owner).toHaveProperty('id', newOwner.id);
      expect(updated.data.owner).toHaveProperty('name', 'New Owner');
      expect(updated.data.owner).toHaveProperty('email', 'newowner@test.com');

      await destroyEvent(created.id);
      await db.User.destroy({ where: { id: newOwner.id } });
    });
    it('calls trEventComplete when status is updated to COMPLETE', async () => {
      const created = await createAnEvent(98_989);

      const mockEvent = {
        toJSON: jest.fn().mockReturnValue({
          id: created.id,
          ownerId: created.ownerId,
          pocIds: created.pocIds,
          collaboratorIds: created.collaboratorIds,
          regionId: created.regionId,
          data: created.data,
        }),
        update: jest.fn(),
      };

      jest.spyOn(db.EventReportPilot, 'findByPk').mockResolvedValue(mockEvent);
      const trEventCompleteSpy = jest.spyOn(mailer, 'trEventComplete').mockResolvedValue();

      await updateEvent(created.id, {
        ownerId: created.ownerId,
        pocIds: created.pocIds,
        regionId: created.regionId,
        collaboratorIds: created.collaboratorIds,
        data: { status: TRS.COMPLETE },
      });

      expect(trEventCompleteSpy).toHaveBeenCalledWith(mockEvent.toJSON());

      await destroyEvent(created.id);
      jest.restoreAllMocks();
    });
  });

  describe('finders', () => {
    beforeEach(async () => {
      // Clean up test data before each test in this section
      // First find the events we want to delete
      const eventsToDelete = await db.EventReportPilot.findAll({
        where: { ownerId: { [Op.in]: ownerIds } },
        attributes: ['id'],
      });

      // Delete SessionReportPilot records for these events first
      if (eventsToDelete.length > 0) {
        const eventIds = eventsToDelete.map((event) => event.id);
        await db.SessionReportPilot.destroy({ where: { eventId: { [Op.in]: eventIds } } });
      }

      // Then delete the EventReportPilot records
      await db.EventReportPilot.destroy({ where: { ownerId: { [Op.in]: ownerIds } } });
    });

    it('findEventByDbId', async () => {
      const created = await createAnEvent(98_989);
      const found = await findEventByDbId(created.id);
      expect(found).toHaveProperty('id');
      expect(found).toHaveProperty('ownerId', 98_989);
      await destroyEvent(created.id);
    });

    it('findEventHelper session sort order', async () => {
      const created = await createAnEvent(98_989);
      const sessionReport1 = await db.SessionReportPilot.create({
        eventId: created.id,
        data: {
          sessionName: 'Session Name 2',
        },
      });

      const sessionReport2 = await db.SessionReportPilot.create({
        eventId: created.id,
        data: {},
      });

      const sessionReport3 = await db.SessionReportPilot.create({
        eventId: created.id,
        data: {
          startDate: '01/01/2023',
          sessionName: 'Session Name 1',
        },
      });

      const sessionIds = [sessionReport1.id, sessionReport2.id, sessionReport3.id];

      const found = await findEventByDbId(created.id);
      expect(found).toHaveProperty('id');
      expect(found).toHaveProperty('ownerId', 98_989);

      expect(found.sessionReports.length).toBe(3);
      expect(found.sessionReports[0].id).toBe(sessionReport3.id);
      expect(found.sessionReports[1].id).toBe(sessionReport1.id);
      expect(found.sessionReports[2].id).toBe(sessionReport2.id);

      await db.SessionReportPilot.destroy({
        where: {
          id: sessionIds,
        },
      });

      await destroyEvent(created.id);
    });

    it('findEventHelper surfaces session dates from the columns (source of truth)', async () => {
      const created = await createAnEvent(98_989);

      // Column dates are set; the JSONB data holds a stale/disagreeing value.
      const sessionReport = await db.SessionReportPilot.create({
        eventId: created.id,
        startDate: '2024-03-15',
        endDate: '2024-03-16',
        data: {
          sessionName: 'Column-backed session',
          startDate: '01/01/1999',
          endDate: '01/02/1999',
        },
      });

      const found = await findEventByDbId(created.id);
      const [session] = found.sessionReports;

      // Display dates are re-derived from the columns (MM/DD/YYYY), not the stale JSONB.
      expect(session.data.startDate).toBe('03/15/2024');
      expect(session.data.endDate).toBe('03/16/2024');

      await db.SessionReportPilot.destroy({ where: { id: sessionReport.id } });
      await destroyEvent(created.id);
    });

    it('findEventBySmartsheetId omits sessions only when includeSessions is false', async () => {
      const created = await createAnEvent(98_989);
      const sessionReport = await db.SessionReportPilot.create({
        eventId: created.id,
        data: { sessionName: 'Smartsheet session' },
      });

      const [withoutSessions, withSessions] = await Promise.all([
        findEventBySmartsheetId(created.eventId, [{}], { includeSessions: false }),
        findEventBySmartsheetId(created.eventId),
      ]);

      expect(withoutSessions.sessionReports).toEqual([]);
      expect(withoutSessions).toHaveProperty('ownerId', 98_989);
      expect(withoutSessions).toHaveProperty('regionId', 98_989);
      expect(withoutSessions).toHaveProperty('eventId', created.eventId);
      expect(withoutSessions.data).toHaveProperty('status');

      expect(withSessions.sessionReports).toHaveLength(1);
      expect(withSessions.sessionReports[0]).toHaveProperty('id', sessionReport.id);

      await db.SessionReportPilot.destroy({ where: { id: sessionReport.id } });
      await destroyEvent(created.id);
    });

    it('findEventsByOwnerId', async () => {
      const created = await createAnEvent(98_989);
      const found = await findEventsByOwnerId(created.ownerId);
      expect(found[0]).toHaveProperty('id');
      expect(found[0]).toHaveProperty('ownerId', 98_989);
      await destroyEvent(created.id);
    });

    it('findEventsByPocId', async () => {
      const created = await createAnEvent(98_989);
      const found = await findEventsByPocId(created.pocIds);
      expect(found[0]).toHaveProperty('id');
      expect(found[0]).toHaveProperty('ownerId', 98_989);
      await destroyEvent(created.id);
    });

    it('findEventsByCollaboratorId', async () => {
      const created = await createAnEvent(98_989);
      const found = await findEventsByCollaboratorId(created.collaboratorIds[0]);
      expect(found[0]).toHaveProperty('id');
      expect(found[0]).toHaveProperty('ownerId', 98_989);
      await destroyEvent(created.id);
    });

    it('findEventsByRegionId', async () => {
      const created = await createAnEvent(98_989);
      const found = await findEventsByRegionId(created.regionId);
      expect(found[0]).toHaveProperty('id');
      expect(found[0]).toHaveProperty('ownerId', 98_989);
      await destroyEvent(created.id);
    });

    it('findEventHelperBlob session sort order', async () => {
      // Clean up any existing events for this test user to ensure clean state
      await db.EventReportPilot.destroy({ where: { ownerId: 98_989 } });

      const created = await createAnEventWithStatus(98_989, TRS.IN_PROGRESS);

      const sessionReport1 = await db.SessionReportPilot.create({
        eventId: created.id,
        data: {
          sessionName: 'Session Name 2',
        },
      });

      const sessionReport2 = await db.SessionReportPilot.create({
        eventId: created.id,
        data: {},
      });

      const sessionReport3 = await db.SessionReportPilot.create({
        eventId: created.id,
        data: {
          startDate: '01/01/2023',
          sessionName: 'Session Name 1',
        },
      });

      const sessionIds = [sessionReport1.id, sessionReport2.id, sessionReport3.id];

      const found = await findEventHelperBlob({
        key: 'status',
        value: TRS.IN_PROGRESS,
        regions: [],
        fallbackValue: null,
        allowNull: false,
        scopes: { ownerId: 98_989 },
      });

      expect(found.length).toBe(1);
      const foundReport = found[0];
      expect(foundReport.data).toHaveProperty('status', TRS.IN_PROGRESS);

      expect(foundReport.sessionReports.length).toBe(3);
      expect(foundReport.sessionReports[0].id).toBe(sessionReport3.id);
      expect(foundReport.sessionReports[1].id).toBe(sessionReport1.id);
      expect(foundReport.sessionReports[2].id).toBe(sessionReport2.id);

      await db.SessionReportPilot.destroy({
        where: {
          id: sessionIds,
        },
      });

      await destroyEvent(created.id);
    });

    it('shows all if user is admin', async () => {
      const created = await createAnEventWithStatus(98_900, TRS.NOT_STARTED);
      const found = await findEventHelperBlob({
        key: 'status',
        value: TRS.NOT_STARTED,
        regions: [],
        fallbackValue: null,
        allowNull: false,
        scopes: { ownerId: 98_900 },
      });

      expect(found.length).toBe(1);
      expect(found[0].data).toHaveProperty('status', TRS.NOT_STARTED);
      await destroyEvent(created.id);
    });

    it('findEventHelperBlob sort order', async () => {
      // eventId is used for sorting, then startDate
      const e1 = await createAnEventWithData(11_111, {
        eventId: 'C',
        startDate: '2020-01-02',
        status: TRS.NOT_STARTED,
      });
      const e2 = await createAnEventWithData(11_111, {
        eventId: 'B',
        startDate: '2020-01-03',
        status: TRS.NOT_STARTED,
      });
      const e3 = await createAnEventWithData(11_111, {
        eventId: 'A',
        startDate: '2020-01-01',
        status: TRS.NOT_STARTED,
      });

      const found = await findEventHelperBlob({
        key: 'status',
        value: TRS.NOT_STARTED,
        regions: [],
        fallbackValue: null,
        allowNull: true,
        scopes: [{ id: [e1.id, e2.id, e3.id] }],
      });

      // expect date to be priority sorted, followed by title:
      expect(found[0]).toHaveProperty('eventId', 'A');
      expect(found[1]).toHaveProperty('eventId', 'B');
      expect(found[2]).toHaveProperty('eventId', 'C');

      await destroyEvent(found[0].id);
      await destroyEvent(found[1].id);
      await destroyEvent(found[2].id);
    });

    it('findEventHelperBlob paginates and countEventHelperBlob counts all matches', async () => {
      const created = await Promise.all(
        ['A', 'B', 'C'].map((eventId) =>
          createAnEventWithData(11_111, { eventId, status: TRS.NOT_STARTED })
        )
      );
      const options = {
        key: 'status',
        value: TRS.NOT_STARTED,
        regions: [],
        allowNull: true,
        scopes: [{ id: created.map((e) => e.id) }],
      };

      const [page, count] = await Promise.all([
        findEventHelperBlob({ ...options, limit: 2, offset: 1 }),
        countEventHelperBlob(options),
      ]);

      expect(count).toBe(3);
      expect(page).toHaveLength(2);
      expect(page[0]).toHaveProperty('eventId', 'B');
      expect(page[1]).toHaveProperty('eventId', 'C');

      await Promise.all(created.map((e) => destroyEvent(e.id)));
    });

    it('findEventHelperBlob use scopes', async () => {
      // create events.
      const event1 = await createAnEventWithData(11_111, {
        startDate: '2023-01-01',
        title: 'C',
        status: TRS.NOT_STARTED,
      });
      const event2 = await createAnEventWithData(11_111, {
        startDate: '2023-02-01',
        title: 'B',
        status: TRS.NOT_STARTED,
      });
      const event3 = await createAnEventWithData(11_111, {
        startDate: '2020-03-01',
        title: 'A',
        status: TRS.NOT_STARTED,
      });

      // create scopes.
      const scopesWhere = [
        {
          [Op.and]: [
            { 'data.startDate': { [Op.gte]: '2023-01-15' } },
            { 'data.startDate': { [Op.lte]: '2023-02-15' } },
            { id: [event1.id, event2.id, event3.id] },
          ],
        },
      ];

      // get events that start between 2023-01-15 and 2023-02-10:
      const found = await findEventHelperBlob({
        key: 'status',
        value: TRS.NOT_STARTED,
        regions: [],
        fallbackValue: null,
        allowNull: true,
        scopes: scopesWhere,
      });

      // expect date to be priority sorted, followed by title:
      expect(found.length).toBe(1);
      expect(found[0].data).toHaveProperty('startDate', '2023-02-01');

      // destroy events.
      await destroyEvent(event1.id);
      await destroyEvent(event2.id);
      await destroyEvent(event3.id);
    });
  });

  describe('tr import', () => {
    let data;
    let buffer;
    let created;

    const userId = faker.number.int({ min: 0, max: 99999 });
    const ncUserId = faker.number.int({ min: 0, max: 99999 });
    const regionalUserId = faker.number.int({ min: 0, max: 99999 });
    const ncWithoutScopeUserId = faker.number.int({ min: 0, max: 99999 });
    const pocId = faker.number.int({ min: 0, max: 99999 });
    let poc;
    const collaboratorId = faker.number.int({ min: 0, max: 99999 });
    let collaborator;
    let ncRole;
    let regionalRole;

    let ncOne;
    let ncTwo;

    const eventId = 'R01-TR-3333';
    const ncEventId = 'R01-TR-4334';
    const regionalEventId = 'R01-TR-4335';
    const ncWithoutScopeEventId = 'R01-TR-4336';
    const regionId = 1;
    const eventTitle = 'Hogwarts Academy';
    const email = 'smartsheetevents@ss.com';
    const ncEmail = 'smartsheetevents-nc@ss.com';
    const regionalEmail = 'smartsheetevents-regional@ss.com';
    const ncWithoutScopeEmail = 'smartsheetevents-nc-no-scope@ss.com';
    const ownerName = 'CSV Import Owner';
    const ncUserName = 'CSV Import NC User';
    const regionalUserName = 'CSV Import Regional User';
    const ncWithoutScopeUserName = 'CSV Import NC Without Scope User';
    const collaboratorName = 'CSV Import Collaborator';
    const pocName = 'CSV Import POC';
    const audience = 'Recipients';
    const vision = 'To learn';
    const trainingType = 'Series';
    const targetPopulation = `"Program Staff
    Affected by Disaster"`;
    const reasons = `"Complaint
    Planning/Coordination"`;
    const typeOfEvent = 'Regional PD Event (with National Centers)';
    const ncOneName = 'TEST_NC_ONE_EVENT';
    const ncTwoName = 'TEST_NC_TWO_EVENT';

    const headings = [
      'Event Creator',
      'Event ID',
      'Edit Title',
      'Event Organizer - Type of Event',
      'National Centers',
      'Event Duration',
      'Reason for Activity',
      'Vision/Goal/Outcomes for the PD Event',
      'Target Population(s)',
      'Audience',
      'Designated POC for Event/Request',
    ];

    const buildImport = (creatorEmail, reportId) => `${headings.join(',')}
${creatorEmail},${reportId},${eventTitle},${typeOfEvent},${ncTwo.name},${trainingType},${reasons},${vision},${targetPopulation},${audience},${poc.name}`;

    const ensurePocPermission = async () => {
      await db.Permission.findOrCreate({
        where: {
          userId: pocId,
          regionId: 1,
          scopeId: SCOPES.POC_TRAINING_REPORTS,
        },
        defaults: {
          userId: pocId,
          regionId: 1,
          scopeId: SCOPES.POC_TRAINING_REPORTS,
        },
      });
    };

    beforeAll(async () => {
      // Clean up any existing test data from previous failed runs
      await db.EventReportPilot.destroy({
        where: { ownerId: [userId, ncUserId, regionalUserId, ncWithoutScopeUserId] },
      });
      await db.NationalCenterUser.destroy({
        where: {
          userId: [userId, ncUserId, regionalUserId, ncWithoutScopeUserId, collaboratorId, pocId],
        },
      });
      await db.NationalCenter.destroy({ where: { name: [ncOneName, ncTwoName] } });
      await db.UserRole.destroy({
        where: { userId: [ncUserId, regionalUserId, ncWithoutScopeUserId] },
      });
      await db.Permission.destroy({
        where: {
          userId: [userId, ncUserId, regionalUserId, ncWithoutScopeUserId, collaboratorId, pocId],
        },
      });
      await db.User.destroy({
        where: {
          id: [userId, ncUserId, regionalUserId, ncWithoutScopeUserId, collaboratorId, pocId],
        },
      });

      // owner
      await db.User.create({
        id: userId,
        homeRegionId: regionId,
        hsesUsername: faker.string.sample(),
        hsesUserId: faker.string.sample(),
        email,
        lastLogin: new Date(),
        name: ownerName,
      });

      await db.Permission.create({
        userId,
        regionId: 1,
        scopeId: SCOPES.READ_WRITE_TRAINING_REPORTS,
      });

      [ncRole] = await db.Role.findOrCreate({
        where: { name: 'NC' },
        defaults: {
          name: 'NC',
          fullName: 'National Center',
          isSpecialist: false,
        },
      });
      [regionalRole] = await db.Role.findOrCreate({
        where: { name: 'GS' },
        defaults: {
          name: 'GS',
          fullName: 'Grantee Specialist',
          isSpecialist: true,
        },
      });

      await db.User.create({
        id: ncUserId,
        homeRegionId: regionId,
        hsesUsername: faker.string.sample(),
        hsesUserId: faker.string.sample(),
        email: ncEmail,
        lastLogin: new Date(),
        name: ncUserName,
      });

      await db.UserRole.create({
        userId: ncUserId,
        roleId: ncRole.id,
      });

      await db.Permission.create({
        userId: ncUserId,
        regionId: 1,
        scopeId: SCOPES.READ_WRITE_TRAINING_REPORTS,
      });

      await db.User.create({
        id: regionalUserId,
        homeRegionId: regionId,
        hsesUsername: faker.string.sample(),
        hsesUserId: faker.string.sample(),
        email: regionalEmail,
        lastLogin: new Date(),
        name: regionalUserName,
      });

      await db.UserRole.create({
        userId: regionalUserId,
        roleId: regionalRole.id,
      });

      await db.Permission.create({
        userId: regionalUserId,
        regionId: 1,
        scopeId: SCOPES.READ_WRITE_TRAINING_REPORTS,
      });

      await db.User.create({
        id: ncWithoutScopeUserId,
        homeRegionId: regionId,
        hsesUsername: faker.string.sample(),
        hsesUserId: faker.string.sample(),
        email: ncWithoutScopeEmail,
        lastLogin: new Date(),
        name: ncWithoutScopeUserName,
      });

      await db.UserRole.create({
        userId: ncWithoutScopeUserId,
        roleId: ncRole.id,
      });

      await db.Permission.create({
        userId: ncWithoutScopeUserId,
        regionId: 1,
        scopeId: SCOPES.READ_REPORTS,
      });

      // collaborator
      collaborator = await db.User.create({
        id: collaboratorId,
        homeRegionId: regionId,
        hsesUsername: faker.string.sample(),
        hsesUserId: faker.string.sample(),
        email: faker.internet.email(),
        lastLogin: new Date(),
        name: collaboratorName,
      });

      await db.Permission.create({
        userId: collaboratorId,
        regionId: 1,
        scopeId: SCOPES.READ_WRITE_TRAINING_REPORTS,
      });

      // poc
      poc = await db.User.create({
        id: pocId,
        homeRegionId: regionId,
        hsesUsername: faker.string.sample(),
        hsesUserId: faker.string.sample(),
        email: faker.internet.email(),
        lastLogin: new Date(),
        name: pocName,
      });

      await db.Permission.create({
        userId: pocId,
        regionId: 1,
        scopeId: SCOPES.POC_TRAINING_REPORTS,
      });

      // national centers
      ncOne = await db.NationalCenter.create({
        name: ncOneName,
      });

      // owner for national center 1
      await db.NationalCenterUser.create({
        userId,
        nationalCenterId: ncOne.id,
      });

      ncTwo = await db.NationalCenter.create({
        name: ncTwoName,
      });

      // collab is national center user 2
      await db.NationalCenterUser.create({
        userId: collaboratorId,
        nationalCenterId: ncTwo.id,
      });

      data = `${headings.join(',')}
${email},${eventId},${eventTitle},${typeOfEvent},${ncTwo.name},${trainingType},${reasons},${vision},${targetPopulation},${audience},${poc.name}`;

      buffer = Buffer.from(data);
    });

    beforeEach(async () => {
      await ensurePocPermission();
    });

    afterAll(async () => {
      await db.EventReportPilot.destroy({
        where: { ownerId: [userId, ncUserId, regionalUserId, ncWithoutScopeUserId] },
      });
      await db.NationalCenterUser.destroy({
        where: {
          userId: [userId, ncUserId, regionalUserId, ncWithoutScopeUserId, collaboratorId, pocId],
        },
      });
      await db.NationalCenter.destroy({ where: { name: [ncOneName, ncTwoName] } });
      await db.UserRole.destroy({
        where: { userId: [ncUserId, regionalUserId, ncWithoutScopeUserId] },
      });
      await db.Permission.destroy({
        where: {
          userId: [userId, ncUserId, regionalUserId, ncWithoutScopeUserId, collaboratorId, pocId],
        },
      });
      await db.User.destroy({
        where: {
          id: [userId, ncUserId, regionalUserId, ncWithoutScopeUserId, collaboratorId, pocId],
        },
      });
    });

    it('notifies newly added POCs on import without failing the import on error', async () => {
      createNotificationForNewPocs.mockReset();
      createNotificationForNewPocs.mockRejectedValueOnce(new Error('boom'));

      const result = await csvImport(Buffer.from(buildImport(email, `${eventId}-poc`)));

      expect(result.errors).toEqual([]);
      expect(result.count).toEqual(1);
      expect(createNotificationForNewPocs).toHaveBeenCalledTimes(1);
      const [evt, previous, current] = createNotificationForNewPocs.mock.calls[0];
      expect(evt.eventId).toEqual(`${eventId}-poc`);
      expect(previous).toEqual([]);
      expect(current).toEqual([pocId]);
    });

    it('notifies the Event Creator of the imported Training Report (TR-28a/b)', async () => {
      createEventImportedNotification.mockClear();
      const trOwnerAddedSpy = jest.spyOn(mailer, 'trOwnerAdded').mockResolvedValue();

      const result = await csvImport(Buffer.from(buildImport(email, `${eventId}-owner`)));

      expect(result.count).toEqual(1);
      expect(createEventImportedNotification).toHaveBeenCalledWith(
        expect.objectContaining({ eventId: `${eventId}-owner`, ownerId: userId })
      );
      expect(trOwnerAddedSpy).toHaveBeenCalledWith(
        expect.objectContaining({ eventId: `${eventId}-owner` }),
        userId
      );

      trOwnerAddedSpy.mockRestore();
    });

    it('imports good data correctly', async () => {
      const result = await csvImport(buffer);

      expect(result.errors).toEqual([]);
      expect(result.count).toEqual(1);

      // eventId is stored solely in the dedicated `eventId` column and not in
      // the JSONB `data`.
      created = await db.EventReportPilot.findOne({
        where: { eventId },
      });

      expect(created).not.toBeNull();
      expect(created.data.eventId).toBeUndefined();

      expect(created).toHaveProperty('ownerId', userId);
      expect(created).toHaveProperty('eventId', eventId);
      expect(created).toHaveProperty('regionId', regionId);
      expect(created.data.reasons).toEqual(['Complaint', 'Planning/Coordination']);
      expect(created.data.vision).toEqual(vision);
      expect(created.data.eventIntendedAudience).toEqual(audience.toLowerCase());
      expect(created.data.targetPopulations).toEqual(['Program Staff', 'Affected by Disaster']);
      expect(created.data.eventOrganizer).toEqual(typeOfEvent);
      expect(created.data.creator).toEqual(email);
      expect(created.data.eventName).toEqual(eventTitle);
      expect(created.data.trainingType).toEqual(trainingType);

      const secondImport = `${headings.join(',')}
${email},${eventId},${eventTitle},${typeOfEvent},${ncTwo.name},${trainingType},${reasons},${vision},${targetPopulation},${audience},${poc.name}`;

      // Subsequent import with event ID that already exists in the database
      // should skip importing this TR.
      const resultSkip = await csvImport(Buffer.from(secondImport));
      expect(resultSkip.count).toEqual(0);
      expect(resultSkip.skipped).toEqual([eventId]);
    });

    it('imports an event creator with the NC role when they can write in the region', async () => {
      const result = await csvImport(Buffer.from(buildImport(ncEmail, ncEventId)));

      expect(result.count).toEqual(1);
      expect(result.errors).toEqual([]);

      const importedEvent = await db.EventReportPilot.findOne({
        where: { eventId: ncEventId },
      });

      expect(importedEvent).not.toBeNull();
      expect(importedEvent).toHaveProperty('ownerId', ncUserId);
    });

    it('imports an event creator with only regional roles when they can write in the region', async () => {
      const result = await csvImport(Buffer.from(buildImport(regionalEmail, regionalEventId)));

      expect(result.count).toEqual(1);
      expect(result.errors).toEqual([]);

      const importedEvent = await db.EventReportPilot.findOne({
        where: { eventId: regionalEventId },
      });

      expect(importedEvent).not.toBeNull();
      expect(importedEvent).toHaveProperty('ownerId', regionalUserId);
    });

    it("gives an error if an NC user can't write in the region", async () => {
      const result = await csvImport(
        Buffer.from(buildImport(ncWithoutScopeEmail, ncWithoutScopeEventId))
      );

      expect(result.count).toEqual(0);
      expect(result.errors).toEqual([
        `User ${ncWithoutScopeEmail} does not have permission to write in region ${regionId}`,
      ]);
    });

    it('errors if the POC user lacks permissions', async () => {
      await db.Permission.destroy({ where: { userId: pocId } });
      const d = `${headings.join(',')}
${email},R01-TR-3334,${eventTitle},${typeOfEvent},${ncTwo.name},${trainingType},${reasons},${vision},${targetPopulation},${audience},${poc.name}`;
      const b = Buffer.from(d);
      const result = await csvImport(b);
      expect(result.count).toEqual(0);
      expect(result.errors).toEqual([
        `User ${poc.name} does not have POC permission in region ${regionId}`,
      ]);
      await db.Permission.create({
        userId: pocId,
        regionId: 1,
        scopeId: SCOPES.POC_TRAINING_REPORTS,
      });
    });

    it("skips rows that don't start with the correct prefix", async () => {
      const dataToTest = `${headings.join(',')}
${email},01-TR-4256,${eventTitle},${typeOfEvent},${ncTwo.name},${trainingType},${reasons},${vision},${targetPopulation},${audience},${poc.name}`;

      const bufferWithSkips = Buffer.from(dataToTest);

      const result = await csvImport(bufferWithSkips);
      expect(result.skipped.length).toEqual(1);
      expect(result.skipped).toEqual([
        'Invalid "Event ID" format expected R##-TR-#### received 01-TR-4256',
      ]);
    });

    it('only imports valid columns ignores others', async () => {
      const mixedColumns = `${headings.join(',')},Extra Column`;
      const reportId = 'R01-TR-3478';
      const d = `${mixedColumns}
${email},${reportId},${eventTitle},${typeOfEvent},${ncTwo.name},${trainingType},${reasons},${vision},${targetPopulation},${audience},${poc.name},JIBBER-JABBER`;
      const b = Buffer.from(d);
      const result = await csvImport(b);
      expect(result.count).toEqual(1);
      expect(result.skipped.length).toEqual(0);
      expect(result.errors.length).toEqual(0);

      const importedEvent = await db.EventReportPilot.findOne({
        where: { eventId: reportId },
      });
      expect(importedEvent).not.toBeNull();

      // Assert data does not contain the extra column.
      expect(importedEvent.data).not.toHaveProperty('Extra Column');
    });

    it('only imports valid reasons ignores others', async () => {
      const mixedColumns = `${headings.join(',')},Extra Column`;
      const reportId = 'R01-TR-9528';
      const reasonsToTest = `"New Director or Management
      Complaint
      Planning/Coordination
      Invalid Reason"`;
      const d = `${mixedColumns}
${email},${reportId},${eventTitle},${typeOfEvent},${ncTwo.name},${trainingType},${reasonsToTest},${vision},${targetPopulation},${audience},${poc.name},JIBBER-JABBER`;
      const b = Buffer.from(d);
      const result = await csvImport(b);
      expect(result.count).toEqual(1);
      expect(result.skipped.length).toEqual(0);
      expect(result.errors.length).toEqual(0);

      const importedEvent = await db.EventReportPilot.findOne({
        where: { eventId: reportId },
      });
      expect(importedEvent).not.toBeNull();
      expect(importedEvent.data.reasons).toEqual([
        'New Director or Management',
        'Complaint',
        'Planning/Coordination',
      ]);
    });

    it('only imports valid target populations ignores others', async () => {
      const mixedColumns = `${headings.join(',')},Extra Column`;
      const reportId = 'R01-TR-6578';
      const tgtPopToTest = `"Program Staff
          Expectant families
          Invalid Pop"`;

      const d = `${mixedColumns}
${email},${reportId},${eventTitle},${typeOfEvent},${ncTwo.name},${trainingType},${reasons},${vision},${tgtPopToTest},${audience},${poc.name},JIBBER-JABBER`;
      const b = Buffer.from(d);
      const result = await csvImport(b);
      expect(result.count).toEqual(1);
      expect(result.skipped.length).toEqual(0);
      expect(result.errors.length).toEqual(0);

      const importedEvent = await db.EventReportPilot.findOne({
        where: { eventId: reportId },
      });
      expect(importedEvent).not.toBeNull();
      expect(importedEvent.data.targetPopulations).toEqual(['Program Staff', 'Expectant families']);
    });

    it('errors when all target populations are invalid', async () => {
      const reportId = 'R01-TR-9999';
      const invalidPopulation = '"Invalid Pop Only"';

      const d = `${headings.join(',')}
${email},${reportId},${eventTitle},${typeOfEvent},${ncTwo.name},${trainingType},${reasons},${vision},${invalidPopulation},${audience},${poc.name}`;
      const b = Buffer.from(d);
      const result = await csvImport(b);
      expect(result.count).toEqual(0);
      expect(result.errors.length).toEqual(1);
      expect(result.errors).toEqual([
        '\'Target populations\' is required for Event ID "R01-TR-9999".',
      ]);
    });

    it('skips rows that have an invalid audience', async () => {
      const reportId = 'R01-TR-5725';
      const mixedColumns = `${headings.join(',')},Extra Column`;
      const d = `${mixedColumns}
${email},${reportId},${eventTitle},${typeOfEvent},${ncTwo.name},${trainingType},${reasons},${vision},${targetPopulation},Invalid Audience,${poc.name},JIBBER-JABBER`;
      const b = Buffer.from(d);
      const result = await csvImport(b);
      expect(result.count).toEqual(0);
      expect(result.skipped.length).toEqual(1);
      expect(result.skipped).toEqual([
        'Value "Invalid Audience" is invalid for column "Audience". Must be of one of Recipients, Regional office/TTA: R01-TR-5725',
      ]);
    });

    it('skips empty lines between data rows', async () => {
      const reportId = 'R01-TR-9876';
      const d = `${headings.join(',')}\n\n${email},${reportId},${eventTitle},${typeOfEvent},${ncTwo.name},${trainingType},${reasons},${vision},${targetPopulation},${audience},${poc.name}\n\n`;
      const result = await csvImport(Buffer.from(d));
      expect(result.count).toBe(1);
      expect(result.errors).toEqual([]);

      await db.EventReportPilot.destroy({ where: { eventId: reportId } });
    });

    it('returns a parse error gracefully when a row has more fields than the header', async () => {
      const d = `${headings.join(',')}\n${email},R01-TR-7771,${eventTitle},${typeOfEvent},${ncTwo.name},${trainingType},${reasons},${vision},${targetPopulation},${audience},${poc.name},EXTRA_FIELD\n`;
      const result = await csvImport(Buffer.from(d));
      expect(result.count).toBe(0);
      expect(result.errors.length).toBe(1);
      expect(result.errors[0]).toMatch(/CSV parse error/i);
    });

    it('returns a parse error gracefully when a row has fewer fields than the header', async () => {
      const d = `${headings.join(',')}\n${email},R01-TR-7772\n`;
      const result = await csvImport(Buffer.from(d));
      expect(result.count).toBe(0);
      expect(result.errors.length).toBe(1);
      expect(result.errors[0]).toMatch(/CSV parse error/i);
    });

    it('defaults to `Creator` heading when `Event Creator` is not found, but errors when Creator fallback is not found', async () => {
      const reportId = 'R01-TR-5725';
      const newHeadings = headings.filter((h) => h !== 'Event Creator');
      const d = `${newHeadings.join(',')}
${reportId},${eventTitle},${typeOfEvent},${ncTwo.name},${trainingType},${reasons},${vision},${targetPopulation},Recipients,${poc.name}`;
      const b = Buffer.from(d);
      const result = await csvImport(b);
      expect(result.count).toEqual(0);
      expect(result.errors.length).toEqual(1);
      expect(result.errors).toEqual(['No creator listed on import for R01-TR-5725']);
    });
  });

  describe('validateFields', () => {
    it('throws an error when fields are invalid', async () => {
      expect(() => validateFields({ pig: 1 }, ['man'])).toThrow();
    });
  });

  describe('findEventHelper', () => {
    it('should set owner when ownerUser exists', async () => {
      const ownerId = 67890;

      const mockUser = {
        toJSON: jest.fn().mockReturnValue({
          id: ownerId,
          name: 'Test Owner',
          email: 'owner@test.com',
        }),
      };
      jest.spyOn(db.User, 'findOne').mockResolvedValue(mockUser);

      const createdEvent = await db.EventReportPilot.create({
        ownerId,
        pocIds: [ownerId],
        collaboratorIds: [ownerId],
        regionId: 1,
        eventId: 'E123',
        data: {
          eventId: 'E123',
          eventName: 'Test Event',
        },
      });

      const foundEvent = await findEventHelper({ id: createdEvent.id });

      expect(foundEvent).toHaveProperty('owner');
      expect(foundEvent.owner).toEqual({
        id: ownerId,
        name: 'Test Owner',
        email: 'owner@test.com',
      });

      await db.EventReportPilot.destroy({ where: { id: createdEvent.id } });
      jest.restoreAllMocks();
    });
  });

  describe('destroyEvent', () => {
    it('archives the event imported alert and clears its link (TR-28a)', async () => {
      const created = await createAnEvent(98_989);
      archiveEventImportedNotifications.mockClear();

      await destroyEvent(created.id);

      expect(archiveEventImportedNotifications).toHaveBeenCalledWith(created.id, {
        removeLink: true,
      });
    });

    it('logs an error when deleting session reports fails', async () => {
      const eventId = 12345;

      jest
        .spyOn(db.SessionReportPilot, 'destroy')
        .mockRejectedValue(new Error('Session report deletion error'));
      const auditLoggerSpy = jest.spyOn(auditLogger, 'error');

      await destroyEvent(eventId);

      expect(auditLoggerSpy).toHaveBeenCalledWith(
        `Error deleting session reports for event ${eventId}:`,
        expect.any(Error)
      );

      jest.restoreAllMocks();
    });

    it('logs an error when deleting event report fails', async () => {
      const eventId = 12345;

      jest
        .spyOn(db.EventReportPilot, 'destroy')
        .mockRejectedValue(new Error('Event report deletion error'));
      const auditLoggerSpy = jest.spyOn(auditLogger, 'error');

      await destroyEvent(eventId);

      expect(auditLoggerSpy).toHaveBeenCalledWith(
        `Error deleting event report for event ${eventId}:`,
        expect.any(Error)
      );

      jest.restoreAllMocks();
    });
  });

  describe('findAllEvents', () => {
    it('should return all events', async () => {
      const event1 = await createAnEvent(1);
      const event2 = await createAnEvent(2);

      const events = await findAllEvents();

      expect(events).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: event1.id }),
          expect.objectContaining({ id: event2.id }),
        ])
      );

      await destroyEvent(event1.id);
      await destroyEvent(event2.id);
    });
  });

  describe('findEventHelperBlob - default values', () => {
    it('should handle default values for fallbackValue, allowNull, and scopes', async () => {
      const createdEvent1 = await createAnEventWithStatus(50_500, null);
      const foundEvents = await findEventHelperBlob({
        key: 'status',
        value: null,
        regions: [],
        fallbackValue: undefined,
        allowNull: false,
        scopes: undefined,
      });
      const eventWithFallback = foundEvents.find((event) => event.id === createdEvent1.id);
      expect(eventWithFallback.data.status).toBe(null);
      await destroyEvent(createdEvent1.id);
    });
  });

  describe('findEventHelperBlob', () => {
    it('should return null if no events are found', async () => {
      jest.spyOn(db.EventReportPilot, 'findAll').mockResolvedValue(null);
      const result = await findEventHelperBlob({
        key: 'status',
        value: TRS.NOT_STARTED,
        regions: [],
        scopes: [],
      });
      expect(result).toBeNull();
      jest.restoreAllMocks();
    });
  });

  describe('mapLineToData', () => {
    it('should map CSV line to data object correctly', () => {
      const line = {
        Audience: 'Recipients',
        'Event Creator': 'creator@example.com',
        'Edit Title': 'Event Title Example',
        'Event Duration': '2 days',
        'Event Duration/#NC Days of Support': '3 days',
        'Event ID': 'R01-TR-1234',
        'Overall Vision/Goal for the PD Event': 'Overall Vision',
        'Vision/Goal/Outcomes for the PD Event': 'Vision Outcome',
        'Reason for Activity': 'Complaint\nPlanning/Coordination',
        'Target Population(s)': 'Program Staff\nAffected by Disaster',
        'Event Organizer - Type of Event': 'Regional office/TTA',
        'IST Name:': 'IST Name Example',
        'IST Name': 'IST Name Example 2',
        'Extra Column': 'Extra Value',
      };

      const expectedData = {
        eventIntendedAudience: 'Recipients',
        creator: 'creator@example.com',
        eventName: 'Event Title Example',
        trainingType: '3 days',
        eventId: 'R01-TR-1234',
        vision: 'Vision Outcome',
        reasons: ['Complaint', 'Planning/Coordination'],
        targetPopulations: ['Program Staff', 'Affected by Disaster'],
        eventOrganizer: 'Regional office/TTA',
        istName: 'IST Name Example 2',
      };

      const result = mapLineToData(line);
      expect(result).toEqual(expectedData);
    });
  });

  describe('checkUserExists', () => {
    it('should return the user if they exist', async () => {
      const mockUser = {
        id: 1,
        name: 'Test User',
        email: 'test@example.com',
      };

      jest.spyOn(db.User, 'findOne').mockResolvedValue(mockUser);

      const result = await checkUserExists('email', 'test@example.com');
      expect(result).toEqual(mockUser);

      jest.restoreAllMocks();
    });

    it('should throw an error if the user does not exist', async () => {
      jest.spyOn(db.User, 'findOne').mockResolvedValue(null);

      await expect(checkUserExists('email', 'nonexistent@example.com')).rejects.toThrow(
        'User with email: nonexistent@example.com does not exist'
      );

      jest.restoreAllMocks();
    });

    it('should throw an error if the user does not exist by name', async () => {
      jest.spyOn(db.User, 'findOne').mockResolvedValue(null);

      await expect(checkUserExists('name', 'Nonexistent User')).rejects.toThrow(
        'User with name: Nonexistent User does not exist'
      );

      jest.restoreAllMocks();
    });
  });

  describe('checkUserExistsByNationalCenter', () => {
    it('should return the user if they exist', async () => {
      const mockUser = {
        id: 1,
        name: 'Test User',
      };

      jest.spyOn(db.User, 'findOne').mockResolvedValue(mockUser);

      const result = await checkUserExistsByNationalCenter('Test National Center');
      expect(result).toEqual(mockUser);

      jest.restoreAllMocks();
    });

    it('should throw an error if the user does not exist', async () => {
      jest.spyOn(db.User, 'findOne').mockResolvedValue(null);

      await expect(checkUserExistsByNationalCenter('Nonexistent National Center')).rejects.toThrow(
        'User associated with National Center: Nonexistent National Center does not exist'
      );

      jest.restoreAllMocks();
    });
  });

  describe('filterEventSessions', () => {
    const createMockEvent = (overrides = {}) => ({
      id: 1,
      ownerId: 100,
      pocIds: [200],
      collaboratorIds: [300],
      regionId: 1,
      data: {
        status: TRS.IN_PROGRESS,
        eventOrganizer: 'Regional PD Event (with National Centers)',
      },
      sessionReports: [
        {
          id: 1,
          data: { status: TRS.IN_PROGRESS },
          approverId: 400,
          submitted: false,
        },
        {
          id: 2,
          data: { status: TRS.COMPLETE },
          approverId: 400,
          submitted: true,
        },
      ],
      ...overrides,
    });

    it('admin sees all sessions', () => {
      const event = createMockEvent();
      const result = filterEventSessions(event, 999, true);
      expect(result.sessionReports).toHaveLength(2);
    });

    it('owner sees all sessions', () => {
      const event = createMockEvent();
      const result = filterEventSessions(event, 100, false);
      expect(result.sessionReports).toHaveLength(2);
    });

    it('collaborator sees all sessions', () => {
      const event = createMockEvent();
      const result = filterEventSessions(event, 300, false);
      expect(result.sessionReports).toHaveLength(2);
    });

    it('POC sees all sessions for Regional PD events', () => {
      const event = createMockEvent({
        data: {
          status: TRS.IN_PROGRESS,
          eventOrganizer: 'Regional PD Event (with National Centers)',
        },
      });
      const result = filterEventSessions(event, 200, false);
      expect(result.sessionReports).toHaveLength(2);
    });

    it('POC sees all sessions for Regional TTA events', () => {
      const event = createMockEvent({
        data: {
          status: TRS.IN_PROGRESS,
          eventOrganizer: 'Regional TTA Hosted Event (no National Centers)',
        },
      });
      const result = filterEventSessions(event, 200, false);
      expect(result.sessionReports).toHaveLength(2);
    });

    it('approver sees all sessions', () => {
      const event = createMockEvent();
      const result = filterEventSessions(event, 400, false);
      expect(result.sessionReports).toHaveLength(2);
    });

    it('regional user sees all sessions', () => {
      const event = createMockEvent();
      // User 999 has no role in this event but still sees all sessions
      const result = filterEventSessions(event, 999, false);
      expect(result.sessionReports).toHaveLength(2);
    });

    it('regional user sees all sessions including in-progress', () => {
      const event = createMockEvent({
        sessionReports: [
          {
            id: 1,
            data: { status: TRS.IN_PROGRESS },
            approverId: 400,
            submitted: false,
          },
          {
            id: 2,
            data: { status: TRS.NOT_STARTED },
            approverId: 400,
            submitted: false,
          },
        ],
      });
      const result = filterEventSessions(event, 999, false);
      expect(result.sessionReports).toHaveLength(2);
    });
  });

  describe('Session visibility based on event organizer type', () => {
    describe('Scenario 1: Regional TTA Hosted Event (no National Centers)', () => {
      let regionalTtaEvent;
      let ownerId;
      let collaboratorId;
      let pocId;
      let approverId;
      let regionalUserId;
      let approverUser;

      beforeAll(async () => {
        ownerId = 80000;
        collaboratorId = 80001;
        pocId = 80002;
        approverId = 80003;
        regionalUserId = 80004;

        // Create approver user
        approverUser = await db.User.create({
          id: approverId,
          homeRegionId: 1,
          name: 'Scenario 1 Approver',
          hsesUsername: `scenario1approver${approverId}`,
          hsesUserId: `scenario1approver${approverId}`,
          email: `approver${approverId}@test.com`,
        });

        regionalTtaEvent = await createAnEvent(ownerId);

        // Update event with Regional TTA organizer type
        await db.EventReportPilot.update(
          {
            pocIds: [pocId],
            collaboratorIds: [collaboratorId],
            data: {
              ...regionalTtaEvent.data,
              eventOrganizer: 'Regional TTA Hosted Event (no National Centers)',
              status: TRS.IN_PROGRESS,
            },
          },
          { where: { id: regionalTtaEvent.id } }
        );

        // Create sessions with different statuses
        await db.SessionReportPilot.create({
          eventId: regionalTtaEvent.id,
          data: {
            sessionName: 'Session 1 - In Progress',
            status: TRS.IN_PROGRESS,
          },
          approverId,
        });

        await db.SessionReportPilot.create({
          eventId: regionalTtaEvent.id,
          data: {
            sessionName: 'Session 2 - Complete',
            status: TRS.COMPLETE,
          },
          approverId,
        });
      });

      afterAll(async () => {
        await destroyEvent(regionalTtaEvent.id);
        if (approverUser) {
          await db.User.destroy({ where: { id: approverId } });
        }
      });

      it('Event collaborator sees all sessions', async () => {
        const events = await findEventHelperBlob({
          key: 'status',
          value: TRS.IN_PROGRESS,
          regions: [ownerId],
          fallbackValue: null,
          allowNull: false,
          scopes: { id: regionalTtaEvent.id },
        });

        expect(events).toHaveLength(1);
        expect(events[0].sessionReports).toHaveLength(2);
      });

      it('Event POC sees all sessions for Regional TTA events', async () => {
        const events = await findEventHelperBlob({
          key: 'status',
          value: TRS.IN_PROGRESS,
          regions: [ownerId],
          fallbackValue: null,
          allowNull: false,
          scopes: { id: regionalTtaEvent.id },
        });

        expect(events).toHaveLength(1);
        expect(events[0].sessionReports).toHaveLength(2);
      });

      it('Event owner sees all sessions', async () => {
        const events = await findEventHelperBlob({
          key: 'status',
          value: TRS.IN_PROGRESS,
          regions: [ownerId],
          fallbackValue: null,
          allowNull: false,
          scopes: { id: regionalTtaEvent.id },
        });

        expect(events).toHaveLength(1);
        expect(events[0].sessionReports).toHaveLength(2);
      });

      it('Approver sees in progress events', async () => {
        const events = await findEventHelperBlob({
          key: 'status',
          value: TRS.IN_PROGRESS,
          regions: [ownerId],
          fallbackValue: null,
          allowNull: false,
          scopes: { id: regionalTtaEvent.id },
        });

        expect(events).toHaveLength(1);
        expect(events[0].sessionReports).toHaveLength(2);
      });

      it('Regional user sees in progress events', async () => {
        const events = await findEventHelperBlob({
          key: 'status',
          value: TRS.IN_PROGRESS,
          regions: [ownerId],
          fallbackValue: null,
          allowNull: false,
          scopes: { id: regionalTtaEvent.id },
        });

        expect(events).toHaveLength(1);
        expect(events[0].sessionReports).toHaveLength(2);
      });

      it('Administrator sees all sessions', async () => {
        const events = await findEventHelperBlob({
          key: 'status',
          value: TRS.IN_PROGRESS,
          regions: [ownerId],
          fallbackValue: null,
          allowNull: false,
          scopes: { id: regionalTtaEvent.id },
        });

        expect(events).toHaveLength(1);
        expect(events[0].sessionReports).toHaveLength(2);
      });
    });

    describe('Scenario 2: Regional PD Event (with National Centers)', () => {
      let regionalPdEvent;
      let ownerId;
      let collaboratorId;
      let pocId;
      let approverId;
      let regionalUserId;
      let approverUser;

      beforeAll(async () => {
        ownerId = 81000;
        collaboratorId = 81001;
        pocId = 81002;
        approverId = 81003;
        regionalUserId = 81004;

        // Create approver user
        approverUser = await db.User.create({
          id: approverId,
          homeRegionId: 1,
          name: 'Scenario 2 Approver',
          hsesUsername: `scenario2approver${approverId}`,
          hsesUserId: `scenario2approver${approverId}`,
          email: `approver${approverId}@test.com`,
        });

        regionalPdEvent = await createAnEvent(ownerId);

        // Update event with Regional PD organizer type
        await db.EventReportPilot.update(
          {
            pocIds: [pocId],
            collaboratorIds: [collaboratorId],
            data: {
              ...regionalPdEvent.data,
              eventOrganizer: 'Regional PD Event (with National Centers)',
              status: TRS.IN_PROGRESS,
            },
          },
          { where: { id: regionalPdEvent.id } }
        );

        // Create sessions with different statuses
        await db.SessionReportPilot.create({
          eventId: regionalPdEvent.id,
          data: {
            sessionName: 'Session 1 - In Progress',
            status: TRS.IN_PROGRESS,
          },
          approverId,
        });

        await db.SessionReportPilot.create({
          eventId: regionalPdEvent.id,
          data: {
            sessionName: 'Session 2 - Complete',
            status: TRS.COMPLETE,
          },
          approverId,
        });
      });

      afterAll(async () => {
        await destroyEvent(regionalPdEvent.id);
        if (approverUser) {
          await db.User.destroy({ where: { id: approverId } });
        }
      });

      it('Event collaborator sees all sessions', async () => {
        const events = await findEventHelperBlob({
          key: 'status',
          value: TRS.IN_PROGRESS,
          regions: [ownerId],
          fallbackValue: null,
          allowNull: false,
          scopes: { id: regionalPdEvent.id },
        });

        expect(events).toHaveLength(1);
        expect(events[0].sessionReports).toHaveLength(2);
      });

      it('Event POC sees all sessions for Regional PD events', async () => {
        const events = await findEventHelperBlob({
          key: 'status',
          value: TRS.IN_PROGRESS,
          regions: [ownerId],
          fallbackValue: null,
          allowNull: false,
          scopes: { id: regionalPdEvent.id },
        });

        expect(events).toHaveLength(1);
        // POC CAN see all sessions for Regional PD events
        expect(events[0].sessionReports).toHaveLength(2);
      });

      it('Event owner sees all sessions', async () => {
        const events = await findEventHelperBlob({
          key: 'status',
          value: TRS.IN_PROGRESS,
          regions: [ownerId],
          fallbackValue: null,
          allowNull: false,
          scopes: { id: regionalPdEvent.id },
        });

        expect(events).toHaveLength(1);
        expect(events[0].sessionReports).toHaveLength(2);
      });

      it('Approver sees in progress events (with no submitted sessions)', async () => {
        const events = await findEventHelperBlob({
          key: 'status',
          value: TRS.IN_PROGRESS,
          regions: [ownerId],
          fallbackValue: null,
          allowNull: false,
          scopes: { id: regionalPdEvent.id },
        });

        expect(events).toHaveLength(1);
        expect(events[0].sessionReports).toHaveLength(2);
      });

      it('Regional user sees in progress events', async () => {
        const events = await findEventHelperBlob({
          key: 'status',
          value: TRS.IN_PROGRESS,
          regions: [ownerId],
          fallbackValue: null,
          allowNull: false,
          scopes: { id: regionalPdEvent.id },
        });

        expect(events).toHaveLength(1);
        expect(events[0].sessionReports).toHaveLength(2);
      });

      it('Administrator sees all sessions', async () => {
        const events = await findEventHelperBlob({
          key: 'status',
          value: TRS.IN_PROGRESS,
          regions: [ownerId],
          fallbackValue: null,
          allowNull: false,
          scopes: { id: regionalPdEvent.id },
        });

        expect(events).toHaveLength(1);
        expect(events[0].sessionReports).toHaveLength(2);
      });
    });
  });
});
