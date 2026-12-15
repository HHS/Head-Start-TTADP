import { NOTIFICATION_TYPES } from '../../constants';
import runInSavepoint from '../../lib/runInSavepoint';
import db from '../../models';
import Users from '../../policies/user';
import { archiveNotificationsByEntityAndType, createNotification } from './index';
import {
  archiveEventImportedNotifications,
  archiveSessionNeedsActionNotifications,
  archiveSessionResubmittedNotifications,
  archiveSessionSubmittedNotifications,
  createEventImportedNotification,
  createNotificationForNewCollaborators,
  createNotificationForNewPocs,
  createNotificationForSessionSubmittedCollaborators,
  createSessionNeedsActionNotification,
  createSessionNeedsActionNotificationForCollaborators,
  createSessionNeedsActionNotificationForPocs,
  createSessionResubmittedNotifications,
  createSessionSubmittedNotification,
} from './trainingReport';

jest.mock('./index', () => ({
  archiveNotificationsByEntityAndType: jest.fn(),
  createNotification: jest.fn(),
}));

jest.mock('../../lib/runInSavepoint', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const mockRunInSavepoint = runInSavepoint as jest.MockedFunction<typeof runInSavepoint>;

const mockCreateNotification = createNotification as jest.MockedFunction<typeof createNotification>;

const REGIONAL_PD = 'Regional PD Event (with National Centers)';

const buildEvent = (eventOrganizer?: string) => ({
  id: 77,
  eventId: 'R01-TR-1234',
  ownerId: 1,
  data: { eventOrganizer },
});

describe('createNotificationForNewPocs', () => {
  let findAllSpy: jest.SpyInstance;
  let flagSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    findAllSpy = jest
      .spyOn(db.User, 'findAll')
      .mockImplementation(({ where }) =>
        Promise.resolve((where.id as number[]).map((id) => ({ id, flags: [], permissions: [] })))
      );
    flagSpy = jest.spyOn(Users.prototype, 'canSeeBehindFeatureFlag').mockReturnValue(true);
    mockRunInSavepoint.mockImplementation(async (fn) => {
      await fn();
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('notifies only newly added POCs with the correct type, entityId and metadata', async () => {
    await createNotificationForNewPocs(buildEvent(REGIONAL_PD), [2], [2, 3, 4]);

    expect(findAllSpy).toHaveBeenCalledWith(expect.objectContaining({ where: { id: [3, 4] } }));
    expect(flagSpy).toHaveBeenCalledWith('actionable_notifications');
    expect(mockCreateNotification).toHaveBeenCalledTimes(2);
    [3, 4].forEach((userId) => {
      expect(mockCreateNotification).toHaveBeenCalledWith(
        userId,
        77,
        NOTIFICATION_TYPES.TRAINING_REPORT_POC_ADDED,
        { metadata: { displayId: 'R01-TR-1234', id: 77 }, skipExisting: 'archived' }
      );
    });
  });

  it('runs each recipient in its own savepoint so one failure does not block the others', async () => {
    mockRunInSavepoint.mockImplementationOnce(async () => {});

    await createNotificationForNewPocs(buildEvent(REGIONAL_PD), [], [3, 4]);

    expect(mockRunInSavepoint).toHaveBeenCalledTimes(2);
    expect(mockRunInSavepoint).toHaveBeenCalledWith(
      expect.any(Function),
      'Error creating POC added notification for user 3 on event 77:'
    );
    expect(mockRunInSavepoint).toHaveBeenCalledWith(
      expect.any(Function),
      'Error creating POC added notification for user 4 on event 77:'
    );
    expect(mockCreateNotification).toHaveBeenCalledTimes(1);
    expect(mockCreateNotification.mock.calls[0][0]).toBe(4);
  });

  it('skips POCs that were already present', async () => {
    await createNotificationForNewPocs(buildEvent(REGIONAL_PD), [2, 3], [2, 3, 4]);

    expect(mockCreateNotification).toHaveBeenCalledTimes(1);
    expect(mockCreateNotification.mock.calls[0][0]).toBe(4);
  });

  it('skips the owner', async () => {
    await createNotificationForNewPocs(buildEvent(REGIONAL_PD), [], [1, 5]);

    expect(mockCreateNotification).toHaveBeenCalledTimes(1);
    expect(mockCreateNotification.mock.calls[0][0]).toBe(5);
  });

  it('removes duplicate ids', async () => {
    await createNotificationForNewPocs(buildEvent(REGIONAL_PD), [], [5, 5]);

    expect(mockCreateNotification).toHaveBeenCalledTimes(1);
  });

  it('skips users without the feature flag', async () => {
    flagSpy.mockReset();
    flagSpy.mockReturnValueOnce(false).mockReturnValueOnce(true);

    await createNotificationForNewPocs(buildEvent(REGIONAL_PD), [], [3, 4]);

    expect(mockCreateNotification).toHaveBeenCalledTimes(1);
    expect(mockCreateNotification.mock.calls[0][0]).toBe(4);
  });

  it.each([['Regional TTA Hosted Event (no National Centers)'], [undefined]])(
    'makes no calls when the organizer is %s',
    async (organizer) => {
      await createNotificationForNewPocs(buildEvent(organizer), [], [3]);

      expect(findAllSpy).not.toHaveBeenCalled();
      expect(mockCreateNotification).not.toHaveBeenCalled();
    }
  );

  it('makes no calls when there are no new POCs', async () => {
    await createNotificationForNewPocs(buildEvent(REGIONAL_PD), [2], [2]);

    expect(findAllSpy).not.toHaveBeenCalled();
    expect(mockCreateNotification).not.toHaveBeenCalled();
  });

  it('handles null previous and current POC ids', async () => {
    await createNotificationForNewPocs(buildEvent(REGIONAL_PD), null, [3]);
    expect(mockCreateNotification).toHaveBeenCalledTimes(1);

    mockCreateNotification.mockClear();
    await createNotificationForNewPocs(buildEvent(REGIONAL_PD), [3], null);
    expect(mockCreateNotification).not.toHaveBeenCalled();
  });
});

describe('createNotificationForNewCollaborators', () => {
  let findAllSpy: jest.SpyInstance;
  let flagSpy: jest.SpyInstance;

  const event = { id: 77, eventId: 'R01-TR-1234', ownerId: 1 };

  beforeEach(() => {
    jest.clearAllMocks();
    findAllSpy = jest
      .spyOn(db.User, 'findAll')
      .mockImplementation(({ where }) =>
        Promise.resolve((where.id as number[]).map((id) => ({ id, flags: [], permissions: [] })))
      );
    jest.spyOn(db.User, 'findOne').mockResolvedValue({ name: 'Event Creator' } as never);
    flagSpy = jest.spyOn(Users.prototype, 'canSeeBehindFeatureFlag').mockReturnValue(true);
    mockRunInSavepoint.mockImplementation(async (fn) => {
      await fn();
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('notifies newly added collaborators, naming the event creator', async () => {
    await createNotificationForNewCollaborators(event, [2], [1, 2, 3, 3]);

    expect(findAllSpy).toHaveBeenCalledWith(expect.objectContaining({ where: { id: [3] } }));
    expect(flagSpy).toHaveBeenCalledWith('actionable_notifications');
    expect(mockCreateNotification).toHaveBeenCalledTimes(1);
    expect(mockCreateNotification).toHaveBeenCalledWith(
      3,
      77,
      NOTIFICATION_TYPES.TRAINING_REPORT_COLLABORATOR_ADDED,
      {
        metadata: { author: 'Event Creator', displayId: 'R01-TR-1234', id: 77 },
        skipExisting: 'archived',
      }
    );
    expect(mockRunInSavepoint).toHaveBeenCalledWith(
      expect.any(Function),
      'Error creating collaborator added notification for user 3 on event 77:'
    );
  });

  it('skips users without the feature flag', async () => {
    flagSpy.mockReturnValueOnce(false).mockReturnValueOnce(true);

    await createNotificationForNewCollaborators(event, [], [3, 4]);

    expect(mockCreateNotification).toHaveBeenCalledTimes(1);
    expect(mockCreateNotification.mock.calls[0][0]).toBe(4);
  });

  it('makes no calls when there are no new collaborators', async () => {
    await createNotificationForNewCollaborators(event, [2], [2]);
    await createNotificationForNewCollaborators(event, null, null);

    expect(findAllSpy).not.toHaveBeenCalled();
    expect(mockCreateNotification).not.toHaveBeenCalled();
  });
});

describe('createEventImportedNotification', () => {
  let findOneSpy: jest.SpyInstance;
  let flagSpy: jest.SpyInstance;

  const event = { id: 77, eventId: 'R01-TR-1234', ownerId: 1 };

  beforeEach(() => {
    jest.clearAllMocks();
    findOneSpy = jest
      .spyOn(db.User, 'findOne')
      .mockImplementation(({ where }) =>
        Promise.resolve({ id: where.id, flags: [], permissions: [] })
      );
    flagSpy = jest.spyOn(Users.prototype, 'canSeeBehindFeatureFlag').mockReturnValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('notifies the Event Creator, skipping only archived notifications', async () => {
    await createEventImportedNotification(event);

    expect(findOneSpy).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 1 } }));
    expect(flagSpy).toHaveBeenCalledWith('actionable_notifications');
    expect(mockCreateNotification).toHaveBeenCalledWith(
      1,
      77,
      NOTIFICATION_TYPES.TRAINING_REPORT_EVENT_IMPORTED,
      { metadata: { displayId: 'R01-TR-1234', id: 77 }, skipExisting: 'archived' }
    );
  });

  it('does not notify an Event Creator without the feature flag', async () => {
    flagSpy.mockReturnValue(false);

    await createEventImportedNotification(event);

    expect(mockCreateNotification).not.toHaveBeenCalled();
  });

  it('does not notify when the Event Creator is not found', async () => {
    findOneSpy.mockResolvedValue(null);

    await createEventImportedNotification(event);

    expect(mockCreateNotification).not.toHaveBeenCalled();
  });
});

describe('archiveEventImportedNotifications', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('archives the TR-28a type for the event', async () => {
    const updateSpy = jest.spyOn(db.Notification, 'update').mockResolvedValue([0]);

    await archiveEventImportedNotifications(77);

    expect(archiveNotificationsByEntityAndType).toHaveBeenCalledWith(77, [
      NOTIFICATION_TYPES.TRAINING_REPORT_EVENT_IMPORTED,
    ]);
    expect(updateSpy).not.toHaveBeenCalled();
    updateSpy.mockRestore();
  });

  it('clears the link when removeLink is set', async () => {
    const updateSpy = jest.spyOn(db.Notification, 'update').mockResolvedValue([1]);

    await archiveEventImportedNotifications(77, { removeLink: true });

    expect(updateSpy).toHaveBeenCalledWith(
      { link: null },
      { where: { entityId: 77, type: [NOTIFICATION_TYPES.TRAINING_REPORT_EVENT_IMPORTED] } }
    );
    updateSpy.mockRestore();
  });
});

describe('createNotificationForSessionSubmittedCollaborators', () => {
  let findAllSpy: jest.SpyInstance;
  let flagSpy: jest.SpyInstance;

  const buildCollabEvent = (collaboratorIds: number[] | null) => ({
    eventId: 'R01-TR-1234',
    ownerId: 1,
    collaboratorIds,
  });

  const session = { id: 55, data: { sessionName: 'Opening session' } };

  beforeEach(() => {
    jest.clearAllMocks();
    findAllSpy = jest
      .spyOn(db.User, 'findAll')
      .mockImplementation(({ where }) =>
        Promise.resolve((where.id as number[]).map((id) => ({ id, flags: [], permissions: [] })))
      );
    flagSpy = jest.spyOn(Users.prototype, 'canSeeBehindFeatureFlag').mockReturnValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('notifies each collaborator with the correct type, entityId and metadata', async () => {
    await createNotificationForSessionSubmittedCollaborators(buildCollabEvent([2, 3]), session);

    expect(findAllSpy).toHaveBeenCalledWith(expect.objectContaining({ where: { id: [2, 3] } }));
    expect(flagSpy).toHaveBeenCalledWith('actionable_notifications');
    expect(mockCreateNotification).toHaveBeenCalledTimes(2);
    [2, 3].forEach((userId) => {
      expect(mockCreateNotification).toHaveBeenCalledWith(
        userId,
        55,
        NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_SUBMITTED_COLLABORATOR,
        { metadata: { sessionName: 'Opening session', displayId: 'R01-TR-1234', id: 55 } }
      );
    });
  });

  it('skips the owner and removes duplicate ids', async () => {
    await createNotificationForSessionSubmittedCollaborators(buildCollabEvent([1, 4, 4]), session);

    expect(mockCreateNotification).toHaveBeenCalledTimes(1);
    expect(mockCreateNotification.mock.calls[0][0]).toBe(4);
  });

  it('skips users without the feature flag', async () => {
    flagSpy.mockReset();
    flagSpy.mockReturnValueOnce(false).mockReturnValueOnce(true);

    await createNotificationForSessionSubmittedCollaborators(buildCollabEvent([3, 4]), session);

    expect(mockCreateNotification).toHaveBeenCalledTimes(1);
    expect(mockCreateNotification.mock.calls[0][0]).toBe(4);
  });

  it.each([[[]], [null], [[1]]])(
    'makes no calls when there are no collaborators to notify (%p)',
    async (collaboratorIds) => {
      await createNotificationForSessionSubmittedCollaborators(
        buildCollabEvent(collaboratorIds),
        session
      );

      expect(findAllSpy).not.toHaveBeenCalled();
      expect(mockCreateNotification).not.toHaveBeenCalled();
    }
  );
});

describe('createSessionNeedsActionNotification', () => {
  let findOneSpy: jest.SpyInstance;
  let flagSpy: jest.SpyInstance;

  const event = { eventId: 'R01-TR-1234', ownerId: 1 };
  const session = { id: 55, approverId: 9, data: { sessionName: 'Opening session' } };

  beforeEach(() => {
    jest.clearAllMocks();
    findOneSpy = jest
      .spyOn(db.User, 'findOne')
      .mockImplementation(({ where }) =>
        Promise.resolve(
          where.id === 9
            ? { name: 'approver', fullName: 'Approver Person' }
            : { id: where.id, flags: [], permissions: [] }
        )
      );
    flagSpy = jest.spyOn(Users.prototype, 'canSeeBehindFeatureFlag').mockReturnValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('notifies the owner with the approver name, skipping only archived notifications', async () => {
    await createSessionNeedsActionNotification(event, session);

    expect(flagSpy).toHaveBeenCalledWith('actionable_notifications');
    expect(mockCreateNotification).toHaveBeenCalledWith(
      1,
      55,
      NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_NEEDS_ACTION,
      {
        metadata: {
          approver: 'Approver Person',
          sessionName: 'Opening session',
          displayId: 'R01-TR-1234',
          id: 55,
        },
        skipExisting: 'archived',
      }
    );
  });

  it('does not notify an owner without the feature flag', async () => {
    flagSpy.mockReturnValue(false);

    await createSessionNeedsActionNotification(event, session);

    expect(mockCreateNotification).not.toHaveBeenCalled();
  });

  it('does not notify when the owner is not found', async () => {
    findOneSpy.mockResolvedValue(null);

    await createSessionNeedsActionNotification(event, { ...session, approverId: null });

    expect(findOneSpy).toHaveBeenCalledTimes(1);
    expect(mockCreateNotification).not.toHaveBeenCalled();
  });
});

describe('createSessionSubmittedNotification', () => {
  let findOneSpy: jest.SpyInstance;
  let flagSpy: jest.SpyInstance;

  const event = { eventId: 'R01-TR-1234' };
  const session = { id: 9, approverId: 6, data: { sessionName: 'Opening session' } };

  beforeEach(() => {
    jest.clearAllMocks();
    findOneSpy = jest
      .spyOn(db.User, 'findOne')
      .mockResolvedValue({ id: 6, flags: [], permissions: [] } as never);
    flagSpy = jest.spyOn(Users.prototype, 'canSeeBehindFeatureFlag').mockReturnValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('notifies the approver with a link to the session', async () => {
    await createSessionSubmittedNotification(event, session);

    expect(flagSpy).toHaveBeenCalledWith('actionable_notifications');
    expect(mockCreateNotification).toHaveBeenCalledWith(
      6,
      9,
      NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_SUBMITTED,
      {
        metadata: { sessionName: 'Opening session', displayId: 'R01-TR-1234', id: 9 },
        skipExisting: 'archived',
      }
    );
  });

  it('uses the resubmitted type for a resubmission (TR-5a)', async () => {
    await createSessionSubmittedNotification(event, session, { isResubmission: true });

    expect(mockCreateNotification).toHaveBeenCalledWith(
      6,
      9,
      NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_RESUBMITTED,
      expect.objectContaining({ skipExisting: 'archived' })
    );
  });

  it('does nothing without an approver', async () => {
    await createSessionSubmittedNotification(event, { ...session, approverId: null });

    expect(findOneSpy).not.toHaveBeenCalled();
    expect(mockCreateNotification).not.toHaveBeenCalled();
  });

  it('skips an approver who is missing or lacks the feature flag', async () => {
    flagSpy.mockReturnValueOnce(false);
    await createSessionSubmittedNotification(event, session);

    findOneSpy.mockResolvedValueOnce(null);
    await createSessionSubmittedNotification(event, session);

    expect(mockCreateNotification).not.toHaveBeenCalled();
  });
});

describe('archiveSessionSubmittedNotifications', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('archives the TR-3a and TR-5a types for the session', async () => {
    const updateSpy = jest.spyOn(db.Notification, 'update').mockResolvedValue([0]);

    await archiveSessionSubmittedNotifications(55);

    expect(archiveNotificationsByEntityAndType).toHaveBeenCalledWith(55, [
      NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_SUBMITTED,
      NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_RESUBMITTED,
    ]);
    expect(updateSpy).not.toHaveBeenCalled();
    updateSpy.mockRestore();
  });

  it('clears the link when removeLink is set', async () => {
    const updateSpy = jest.spyOn(db.Notification, 'update').mockResolvedValue([1]);

    await archiveSessionSubmittedNotifications(55, { removeLink: true });

    expect(updateSpy).toHaveBeenCalledWith(
      { link: null },
      {
        where: {
          entityId: 55,
          type: [
            NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_SUBMITTED,
            NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_RESUBMITTED,
          ],
        },
      }
    );
    updateSpy.mockRestore();
  });
});

describe('archiveSessionNeedsActionNotifications', () => {
  it('archives the TR-4a, TR-4c and TR-4e types for the session', async () => {
    await archiveSessionNeedsActionNotifications(55);

    expect(archiveNotificationsByEntityAndType).toHaveBeenCalledWith(55, [
      NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_NEEDS_ACTION,
      NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_NEEDS_ACTION_COLLABORATOR,
      NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_NEEDS_ACTION_POC,
    ]);
  });

  it('keeps the link by default', async () => {
    const updateSpy = jest.spyOn(db.Notification, 'update').mockResolvedValue([0]);

    await archiveSessionNeedsActionNotifications(55);

    expect(updateSpy).not.toHaveBeenCalled();
    updateSpy.mockRestore();
  });

  it('clears the link when removeLink is set', async () => {
    const updateSpy = jest.spyOn(db.Notification, 'update').mockResolvedValue([1]);

    await archiveSessionNeedsActionNotifications(55, { removeLink: true });

    expect(updateSpy).toHaveBeenCalledWith(
      { link: null },
      {
        where: {
          entityId: 55,
          type: [
            NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_NEEDS_ACTION,
            NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_NEEDS_ACTION_COLLABORATOR,
            NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_NEEDS_ACTION_POC,
          ],
        },
      }
    );
    updateSpy.mockRestore();
  });
});

describe('createSessionNeedsActionNotificationForCollaborators', () => {
  let findAllSpy: jest.SpyInstance;
  let flagSpy: jest.SpyInstance;

  const buildCollabEvent = (collaboratorIds: number[] | null) => ({
    eventId: 'R01-TR-1234',
    ownerId: 1,
    collaboratorIds,
  });

  const session = { id: 55, approverId: 9, data: { sessionName: 'Opening session' } };

  beforeEach(() => {
    jest.clearAllMocks();
    findAllSpy = jest
      .spyOn(db.User, 'findAll')
      .mockImplementation(({ where }) =>
        Promise.resolve((where.id as number[]).map((id) => ({ id, flags: [], permissions: [] })))
      );
    jest
      .spyOn(db.User, 'findOne')
      .mockResolvedValue({ name: 'approver', fullName: 'Approver Person' });
    flagSpy = jest.spyOn(Users.prototype, 'canSeeBehindFeatureFlag').mockReturnValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('notifies each collaborator with the correct type, entityId and metadata', async () => {
    await createSessionNeedsActionNotificationForCollaborators(buildCollabEvent([2, 3]), session);

    expect(flagSpy).toHaveBeenCalledWith('actionable_notifications');
    expect(mockCreateNotification).toHaveBeenCalledTimes(2);
    [2, 3].forEach((userId) => {
      expect(mockCreateNotification).toHaveBeenCalledWith(
        userId,
        55,
        NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_NEEDS_ACTION_COLLABORATOR,
        {
          metadata: {
            approver: 'Approver Person',
            sessionName: 'Opening session',
            displayId: 'R01-TR-1234',
            id: 55,
          },
          skipExisting: 'archived',
        }
      );
    });
  });

  it('skips the owner and removes duplicate ids', async () => {
    await createSessionNeedsActionNotificationForCollaborators(
      buildCollabEvent([1, 4, 4]),
      session
    );

    expect(findAllSpy).toHaveBeenCalledWith(expect.objectContaining({ where: { id: [4] } }));
    expect(mockCreateNotification).toHaveBeenCalledTimes(1);
    expect(mockCreateNotification.mock.calls[0][0]).toBe(4);
  });

  it('skips users without the feature flag', async () => {
    flagSpy.mockReset();
    flagSpy.mockReturnValueOnce(false).mockReturnValueOnce(true);

    await createSessionNeedsActionNotificationForCollaborators(buildCollabEvent([3, 4]), session);

    expect(mockCreateNotification).toHaveBeenCalledTimes(1);
    expect(mockCreateNotification.mock.calls[0][0]).toBe(4);
  });

  it.each([[[]], [null], [[1]]])(
    'makes no calls when there are no collaborators to notify (%p)',
    async (collaboratorIds) => {
      await createSessionNeedsActionNotificationForCollaborators(
        buildCollabEvent(collaboratorIds),
        session
      );

      expect(findAllSpy).not.toHaveBeenCalled();
      expect(mockCreateNotification).not.toHaveBeenCalled();
    }
  );
});

describe('createSessionNeedsActionNotificationForPocs', () => {
  let findAllSpy: jest.SpyInstance;
  let flagSpy: jest.SpyInstance;

  // 1 owns the event, 2 is a collaborator, and 2 and 3 are POCs
  const event = {
    eventId: 'R01-TR-1234',
    ownerId: 1,
    collaboratorIds: [2],
    pocIds: [1, 2, 3, 3],
    data: { eventOrganizer: REGIONAL_PD },
  };
  const session = { id: 55, approverId: 9, data: { sessionName: 'Opening session' } };

  beforeEach(() => {
    jest.clearAllMocks();
    findAllSpy = jest
      .spyOn(db.User, 'findAll')
      .mockImplementation(({ where }) =>
        Promise.resolve((where.id as number[]).map((id) => ({ id, flags: [], permissions: [] })))
      );
    jest
      .spyOn(db.User, 'findOne')
      .mockResolvedValue({ name: 'approver', fullName: 'Approver Person' } as never);
    flagSpy = jest.spyOn(Users.prototype, 'canSeeBehindFeatureFlag').mockReturnValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('notifies POCs who are not the owner or a collaborator, once each', async () => {
    await createSessionNeedsActionNotificationForPocs(event, session);

    expect(findAllSpy).toHaveBeenCalledWith(expect.objectContaining({ where: { id: [3] } }));
    expect(flagSpy).toHaveBeenCalledWith('actionable_notifications');
    expect(mockCreateNotification).toHaveBeenCalledTimes(1);
    expect(mockCreateNotification).toHaveBeenCalledWith(
      3,
      55,
      NOTIFICATION_TYPES.TRAINING_REPORT_SESSION_NEEDS_ACTION_POC,
      {
        metadata: {
          approver: 'Approver Person',
          sessionName: 'Opening session',
          displayId: 'R01-TR-1234',
          id: 55,
        },
        skipExisting: 'archived',
      }
    );
  });

  it('does not query users when there are no other POCs', async () => {
    await createSessionNeedsActionNotificationForPocs({ ...event, pocIds: [1, 2] }, session);
    await createSessionNeedsActionNotificationForPocs({ ...event, pocIds: null }, session);

    expect(findAllSpy).not.toHaveBeenCalled();
    expect(mockCreateNotification).not.toHaveBeenCalled();
  });

  it('does not notify stale POCs on events without National Centers', async () => {
    await createSessionNeedsActionNotificationForPocs(
      { ...event, data: { eventOrganizer: 'Regional TTA Hosted Event (no National Centers)' } },
      session
    );

    expect(findAllSpy).not.toHaveBeenCalled();
    expect(mockCreateNotification).not.toHaveBeenCalled();
  });

  it('does not notify POCs without the feature flag', async () => {
    flagSpy.mockReturnValue(false);

    await createSessionNeedsActionNotificationForPocs(event, session);

    expect(mockCreateNotification).not.toHaveBeenCalled();
  });
});

describe('createSessionResubmittedNotifications', () => {
  let flagSpy: jest.SpyInstance;

  // 1 owns the event, 2 and 3 are collaborators, and 4 is a POC
  const event = {
    eventId: 'R01-TR-1234',
    ownerId: 1,
    collaboratorIds: [2, 3],
    pocIds: [1, 3, 4],
    data: { eventOrganizer: REGIONAL_PD },
  };
  const session = { id: 55, data: { sessionName: 'Opening session' } };
  const created = () => mockCreateNotification.mock.calls.map(([userId, , type]) => [userId, type]);
  const {
    TRAINING_REPORT_SESSION_RESUBMITTED_COLLABORATOR: TR_5C,
    TRAINING_REPORT_SESSION_RESUBMITTED_CREATOR_POC: TR_6C,
  } = NOTIFICATION_TYPES;

  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .spyOn(db.User, 'findAll')
      .mockImplementation(({ where }) =>
        Promise.resolve((where.id as number[]).map((id) => ({ id, flags: [], permissions: [] })))
      );
    flagSpy = jest.spyOn(Users.prototype, 'canSeeBehindFeatureFlag').mockReturnValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('notifies only collaborators when the creator resubmits', async () => {
    await createSessionResubmittedNotifications(event, session, 1);

    expect(created()).toEqual([
      [2, TR_5C],
      [3, TR_5C],
    ]);
    expect(mockCreateNotification).toHaveBeenCalledWith(2, 55, TR_5C, {
      metadata: { sessionName: 'Opening session', displayId: 'R01-TR-1234', id: 55 },
      skipExisting: 'archived',
    });
  });

  it('notifies the other collaborators, the creator and POCs when a collaborator resubmits', async () => {
    await createSessionResubmittedNotifications(event, session, 2);

    expect(created()).toEqual([
      [3, TR_5C],
      [1, TR_6C],
      [4, TR_6C],
    ]);
  });

  it('skips the approver, who gets TR-5a', async () => {
    await createSessionResubmittedNotifications(event, { ...session, approverId: 3 }, 1);

    expect(created()).toEqual([[2, TR_5C]]);
  });

  it('archives the previous resubmission first, so a repeat shows as new', async () => {
    await createSessionResubmittedNotifications(event, session, 1);

    expect(archiveNotificationsByEntityAndType).toHaveBeenCalledWith(55, [TR_5C, TR_6C]);
    expect(
      (archiveNotificationsByEntityAndType as jest.Mock).mock.invocationCallOrder[0]
    ).toBeLessThan(mockCreateNotification.mock.invocationCallOrder[0]);
  });

  it('clears the link of every notification, archived ones included, when removeLink is set', async () => {
    const updateSpy = jest.spyOn(db.Notification, 'update').mockResolvedValue([1]);

    await archiveSessionResubmittedNotifications(55, { removeLink: true });

    expect(archiveNotificationsByEntityAndType).toHaveBeenCalledWith(55, [TR_5C, TR_6C]);
    expect(updateSpy).toHaveBeenCalledWith(
      { link: null },
      { where: { entityId: 55, type: [TR_5C, TR_6C] } }
    );
  });

  it('skips users without the feature flag, and events with nobody to notify', async () => {
    flagSpy.mockReturnValue(false);
    await createSessionResubmittedNotifications(event, session, 1);

    flagSpy.mockReturnValue(true);
    await createSessionResubmittedNotifications({ ...event, collaboratorIds: null }, session, 1);

    expect(mockCreateNotification).not.toHaveBeenCalled();
  });
});
