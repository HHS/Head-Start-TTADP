import {
  trSessionChangesRequested,
  trSessionChangesRequestedToCollaborators,
  trSessionChangesRequestedToPocs,
  trSessionSubmittedForApproval,
} from '../../lib/mailer';
import SCOPES from '../../middleware/scopeConstants';
import db from '../../models';
import EventReport from '../../policies/event';
import RecipientPolicy from '../../policies/recipient';
import { setTrainingReportReadRegions } from '../../services/accessValidation';
import { findEventBySmartsheetId } from '../../services/event';
import { groupsByRegion } from '../../services/groups';
import { recipientById } from '../../services/recipient';
import {
  createSession,
  findSessionById,
  findSessionsByEventId,
  getPossibleSessionParticipants,
  getSessionReports,
  getSessionReportsByRecipient,
  updateSession,
} from '../../services/sessionReports';
import { userById } from '../../services/users';
import {
  createHandler,
  deleteHandler,
  getGroups,
  getHandler,
  getParticipants,
  getSessionReportsHandler,
  updateHandler,
} from './handlers';
import { checkUpdateSessionBody } from './middleware';

jest.mock('../../lib/mailer', () => ({
  trSessionChangesRequested: jest.fn(),
  trSessionChangesRequestedToCollaborators: jest.fn(),
  trSessionChangesRequestedToPocs: jest.fn(),
  trSessionSubmittedForApproval: jest.fn(),
}));
jest.mock('../../services/event');
jest.mock('../../policies/event');
jest.mock('../../policies/recipient');
jest.mock('../../services/sessionReports');
jest.mock('../../services/recipient', () => ({
  recipientById: jest.fn(),
}));
jest.mock('../../services/users', () => ({
  userById: jest.fn(),
  usersWithPermissions: jest.fn(),
}));
jest.mock('../../services/groups', () => ({
  groupsByRegion: jest.fn(),
}));
jest.mock('../../services/accessValidation', () => ({
  getUserReadRegions: jest.fn(),
  setTrainingReportReadRegions: jest.fn(),
}));

describe('session report handlers', () => {
  const mockEvent = {
    id: 99_998,
    ownerId: 99_998,
    pocIds: 99_998,
    regionId: 99_998,
    collaboratorIds: [99_998],
    data: {},
  };

  const mockSession = {
    id: 99_999,
    eventId: 99_998,
    data: {},
  };

  const mockStatusSend = jest.fn();
  const mockStatusEnd = jest.fn();

  const mockResponse = {
    send: jest.fn(),
    status: jest.fn(() => ({
      send: mockStatusSend,
      end: mockStatusEnd,
    })),
    sendStatus: jest.fn(),
    json: jest.fn(),
    attachment: jest.fn(),
  };

  beforeEach(() => {
    mockResponse.status.mockClear();
    mockResponse.send.mockClear();
    mockStatusSend.mockClear();
    mockStatusEnd.mockClear();
  });

  afterAll(async () => {
    await db.sequelize.close();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('getHandler', () => {
    it('returns the session', async () => {
      EventReport.mockImplementation(() => ({
        canEditSession: () => true,
      }));
      findSessionById.mockResolvedValue(mockSession);
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      await getHandler({ session: { userId: 1 }, params: { id: 99_999 } }, mockResponse);
      expect(mockResponse.status).toHaveBeenCalledWith(200);
    });

    it('returns the session by eventId', async () => {
      EventReport.mockImplementation(() => ({
        canEditSession: () => true,
      }));
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      findSessionsByEventId.mockResolvedValue(mockSession);
      await getHandler({ session: { userId: 1 }, params: { eventId: 99_998 } }, mockResponse);
      expect(mockResponse.status).toHaveBeenCalledWith(200);
    });

    it('400 when no params', async () => {
      await getHandler({ params: {} }, mockResponse);
      expect(mockResponse.status).toHaveBeenCalledWith(400);
    });

    it('returns 404 when not found by id', async () => {
      await getHandler({ params: { id: 0 } }, mockResponse);
      expect(mockResponse.status).toHaveBeenCalledWith(404);
    });

    it('returns 404 when not found by eventId', async () => {
      findSessionsByEventId.mockResolvedValue(null);
      await getHandler({ params: { eventId: 0 } }, mockResponse);
      expect(mockResponse.status).toHaveBeenCalledWith(404);
    });

    it('returns 403 when session is linked to a completed training event', async () => {
      const completedEventSession = {
        ...mockSession,
        event: {
          data: {
            status: 'Complete',
          },
        },
      };
      findSessionById.mockResolvedValue(completedEventSession);
      await getHandler({ session: { userId: 1 }, params: { id: 99_999 } }, mockResponse);
      expect(mockResponse.status).toHaveBeenCalledWith(403);
      expect(mockStatusSend).toHaveBeenCalledWith({
        message: 'Sessions on completed training events cannot be edited.',
      });
    });

    it('returns 403 with completed session event data status', async () => {
      findSessionById.mockResolvedValue({
        ...mockSession,
        event: { data: { status: 'Complete' } },
      });
      await getHandler({ session: { userId: 1 }, params: { id: 99_999 } }, mockResponse);
      expect(mockResponse.status).toHaveBeenCalledWith(403);
      expect(mockStatusSend).toHaveBeenCalledWith({
        message: 'Sessions on completed training events cannot be edited.',
      });
    });

    it('does not return 403 when the session event is undefined', async () => {
      EventReport.mockImplementation(() => ({
        canEditSession: () => true,
      }));
      findSessionById.mockResolvedValue({
        ...mockSession,
        event: undefined,
      });
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      await getHandler({ session: { userId: 1 }, params: { id: 99_999 } }, mockResponse);
      expect(mockResponse.status).toHaveBeenCalledWith(200);
    });

    it('does not return 403 when the session event data is undefined', async () => {
      EventReport.mockImplementation(() => ({
        canEditSession: () => true,
      }));
      findSessionById.mockResolvedValue({
        ...mockSession,
        event: { data: undefined },
      });
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      await getHandler({ session: { userId: 1 }, params: { id: 99_999 } }, mockResponse);
      expect(mockResponse.status).toHaveBeenCalledWith(200);
    });

    it('does not return 403 when the session event status is not complete', async () => {
      EventReport.mockImplementation(() => ({
        canEditSession: () => true,
      }));
      findSessionById.mockResolvedValue({
        ...mockSession,
        event: { data: { status: 'In Progress' } },
      });
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      await getHandler({ session: { userId: 1 }, params: { id: 99_999 } }, mockResponse);
      expect(mockResponse.status).toHaveBeenCalledWith(200);
    });

    it('returns 403 when event is complete', async () => {
      const completedEvent = {
        ...mockEvent,
        data: {
          status: 'Complete',
        },
      };
      findEventBySmartsheetId.mockResolvedValue(completedEvent);
      await getHandler({ session: { userId: 1 }, params: { eventId: 99_998 } }, mockResponse);
      expect(mockResponse.status).toHaveBeenCalledWith(403);
    });
  });

  describe('getGroups', () => {
    it('returns the groups', async () => {
      // Mock userById with correct permissions.
      userById.mockResolvedValueOnce({
        id: 1,
        permissions: [
          {
            scopeId: SCOPES.READ_WRITE_TRAINING_REPORTS,
            regionId: 1,
          },
        ],
      });
      // Mock permissions.
      EventReport.mockImplementationOnce(() => ({
        canGetGroupsForEditingSession: () => true,
      }));
      // Group response.
      const groupsByRegionResponse = [{ name: 'name', id: 1 }];
      groupsByRegion.mockResolvedValueOnce(groupsByRegionResponse);

      await getGroups({ session: { userId: 1 }, params: {}, query: { region: 1 } }, mockResponse);
      expect(mockResponse.json).toHaveBeenCalledWith(groupsByRegionResponse);
    });

    it('returns 403 with incorrect permissions', async () => {
      // Mock userById with correct permissions.
      userById.mockResolvedValueOnce({
        id: 1,
        permissions: [
          {
            scopeId: SCOPES.READ_TRAINING_REPORTS,
            regionId: 1,
          },
        ],
      });
      // Mock permissions.
      EventReport.mockImplementationOnce(() => ({
        canGetGroupsForEditingSession: () => false,
      }));
      await getGroups({ session: { userId: 1 }, params: {}, query: { region: 1 } }, mockResponse);
      expect(mockResponse.sendStatus).toHaveBeenCalledWith(403);
    });
  });

  describe('createHandler', () => {
    const mockRequest = {
      session: { userId: 1 },
      body: {
        eventId: 99_998,
        data: {},
      },
    };

    it('returns the session', async () => {
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      EventReport.mockImplementation(() => ({
        canCreateSession: () => true,
      }));
      createSession.mockResolvedValue(mockSession);
      await createHandler(mockRequest, mockResponse);
      expect(mockResponse.status).toHaveBeenCalledWith(201);
    });

    it('allows a POC to create a session for a regional PD with national centers event', async () => {
      const pocEvent = {
        ...mockEvent,
        eventId: 'R01-PD-100',
        data: {
          eventId: 'R01-PD-100',
          eventName: 'Regional PD Event (with National Centers)',
          eventOrganizer: 'Regional PD Event (with National Centers)',
        },
      };
      const createdSession = {
        ...mockSession,
        eventId: pocEvent.id,
      };

      findEventBySmartsheetId.mockResolvedValue(pocEvent);
      EventReport.mockImplementation(() => ({
        canCreateSession: () => true,
      }));
      createSession.mockResolvedValue(createdSession);

      const request = {
        ...mockRequest,
        body: { ...mockRequest.body, data: { facilitation: 'national_center' } },
      };
      await createHandler(request, mockResponse);

      expect(createSession).toHaveBeenCalledWith({
        eventId: pocEvent.id,
        data: {
          ...request.body.data,
          eventName: pocEvent.data.eventName,
          eventDisplayId: pocEvent.eventId,
          regionId: pocEvent.regionId,
          eventOwner: pocEvent.ownerId,
        },
      });
      expect(mockResponse.status).toHaveBeenCalledWith(201);
    });

    it.each([undefined, null, '', 'national_centers', 'invalid', 1, ['national_center']])(
      'rejects NC event session creation with invalid facilitation %p',
      async (facilitation) => {
        findEventBySmartsheetId.mockResolvedValue({
          ...mockEvent,
          data: { eventOrganizer: 'Regional PD Event (with National Centers)' },
        });
        EventReport.mockImplementation(() => ({ canCreateSession: () => true }));

        await createHandler(
          {
            ...mockRequest,
            body: { ...mockRequest.body, data: { facilitation } },
          },
          mockResponse
        );

        expect(mockResponse.status).toHaveBeenCalledWith(400);
        expect(mockStatusSend).toHaveBeenCalledWith({
          message: expect.stringContaining('Select who is providing the training'),
        });
        expect(createSession).not.toHaveBeenCalled();
      }
    );

    it.each(['national_center', 'regional_tta_staff', 'both'])(
      'creates an NC event session with facilitation %s',
      async (facilitation) => {
        findEventBySmartsheetId.mockResolvedValue({
          ...mockEvent,
          data: { eventOrganizer: 'Regional PD Event (with National Centers)' },
        });
        EventReport.mockImplementation(() => ({ canCreateSession: () => true }));
        createSession.mockResolvedValue(mockSession);

        await createHandler(
          {
            ...mockRequest,
            body: { ...mockRequest.body, data: { facilitation } },
          },
          mockResponse
        );

        expect(mockResponse.status).toHaveBeenCalledWith(201);
        expect(createSession).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({ facilitation }),
          })
        );
      }
    );

    it('allows regional-only session creation without facilitation', async () => {
      findEventBySmartsheetId.mockResolvedValue({
        ...mockEvent,
        data: { eventOrganizer: 'Regional TTA Hosted Event (no National Centers)' },
      });
      EventReport.mockImplementation(() => ({ canCreateSession: () => true }));
      createSession.mockResolvedValue(mockSession);

      await createHandler(mockRequest, mockResponse);

      expect(mockResponse.status).toHaveBeenCalledWith(201);
      expect(createSession).toHaveBeenCalled();
    });

    it('returns 400 when there is no body', async () => {
      await createHandler({ body: null }, mockResponse);
      expect(mockResponse.status).toHaveBeenCalledWith(400);
    });

    it('returns 400 when eventId is not in the body', async () => {
      await createHandler({ body: {} }, mockResponse);
      expect(mockResponse.status).toHaveBeenCalledWith(400);
    });

    it('returns 404 if there is no event', async () => {
      findEventBySmartsheetId.mockResolvedValue(null);
      await createHandler(mockRequest, mockResponse);
      expect(mockResponse.status).toHaveBeenCalledWith(404);
    });

    it('returns 403 when permissions are inadequate', async () => {
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      EventReport.mockImplementation(() => ({
        canCreateSession: () => false,
      }));
      await createHandler(mockRequest, mockResponse);
      expect(mockResponse.sendStatus).toHaveBeenCalledWith(403);
    });
  });

  describe('updateHandler', () => {
    const mockRequest = {
      session: { userId: 1 },
      params: { id: 99_999 },
      body: {
        data: {},
        eventId: 99_998,
      },
    };

    it('returns the session', async () => {
      EventReport.mockImplementation(() => ({
        canEditSession: () => true,
      }));
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      findSessionById.mockResolvedValue(mockSession);
      updateSession.mockResolvedValue(mockSession);
      await updateHandler(mockRequest, mockResponse);
      expect(mockResponse.status).toHaveBeenCalledWith(201);
    });

    it('defers updateSession side effects until the transaction commits', async () => {
      EventReport.mockImplementation(() => ({
        canEditSession: () => true,
      }));
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      findSessionById.mockResolvedValue(mockSession);
      updateSession.mockResolvedValue(mockSession);
      const work = jest.fn();
      const req = { ...mockRequest, inTransactionWrapper: true };

      await updateHandler(req, mockResponse);
      const [, , runAfterCommit, actorId] =
        updateSession.mock.calls[updateSession.mock.calls.length - 1];
      expect(actorId).toBe(1);
      runAfterCommit(work);

      expect(work).not.toHaveBeenCalled();
      expect(req.transactionCommittedCallbacks).toEqual([work]);
    });

    it('notifies the approver when the session becomes submitted', async () => {
      EventReport.mockImplementation(() => ({
        canEditSession: () => true,
      }));
      const submittedSession = { ...mockSession, submitted: true };
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      findSessionById.mockResolvedValue({ ...mockSession, submitted: false });
      updateSession.mockResolvedValue(submittedSession);
      trSessionSubmittedForApproval.mockClear();
      const req = { ...mockRequest, inTransactionWrapper: true };
      await updateHandler(req, mockResponse);
      expect(mockResponse.status).toHaveBeenCalledWith(201);
      expect(trSessionSubmittedForApproval).not.toHaveBeenCalled();
      expect(req.transactionCommittedCallbacks).toHaveLength(1);

      await req.transactionCommittedCallbacks[0]();

      expect(trSessionSubmittedForApproval).toHaveBeenCalledWith(mockEvent, submittedSession);
    });

    it('does not notify the approver when the session was already submitted', async () => {
      EventReport.mockImplementation(() => ({
        canEditSession: () => true,
      }));
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      findSessionById.mockResolvedValue({ ...mockSession, submitted: true });
      updateSession.mockResolvedValue({ ...mockSession, submitted: true });
      trSessionSubmittedForApproval.mockClear();
      await updateHandler(mockRequest, mockResponse);
      expect(trSessionSubmittedForApproval).not.toHaveBeenCalled();
    });

    it('notifies the new approver when a submitted session is reassigned', async () => {
      EventReport.mockImplementation(() => ({
        canEditSession: () => true,
      }));
      const reassignedSession = { ...mockSession, submitted: true, approverId: 2 };
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      findSessionById.mockResolvedValue({ ...mockSession, submitted: true, approverId: 1 });
      updateSession.mockResolvedValue(reassignedSession);
      trSessionSubmittedForApproval.mockClear();
      const req = { ...mockRequest, inTransactionWrapper: true };
      await updateHandler(req, mockResponse);
      expect(trSessionSubmittedForApproval).not.toHaveBeenCalled();
      expect(req.transactionCommittedCallbacks).toHaveLength(1);

      await req.transactionCommittedCallbacks[0]();

      expect(trSessionSubmittedForApproval).toHaveBeenCalledWith(mockEvent, reassignedSession);
    });

    it('does not notify a new approver while the session needs action', async () => {
      EventReport.mockImplementation(() => ({
        canEditSession: () => true,
      }));
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      findSessionById.mockResolvedValue({
        ...mockSession,
        submitted: true,
        approverId: 1,
        data: { status: 'needs_action' },
      });
      updateSession.mockResolvedValue({
        ...mockSession,
        submitted: true,
        approverId: 2,
        data: { status: 'needs_action' },
      });
      trSessionSubmittedForApproval.mockClear();
      await updateHandler(mockRequest, mockResponse);
      expect(trSessionSubmittedForApproval).not.toHaveBeenCalled();
    });

    it('does not notify the approver when the session is not submitted', async () => {
      EventReport.mockImplementation(() => ({
        canEditSession: () => true,
      }));
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      findSessionById.mockResolvedValue({ ...mockSession, submitted: false });
      updateSession.mockResolvedValue({ ...mockSession, submitted: false });
      trSessionSubmittedForApproval.mockClear();
      await updateHandler(mockRequest, mockResponse);
      expect(trSessionSubmittedForApproval).not.toHaveBeenCalled();
    });

    it('emails the owner after commit when the session moves into needs action', async () => {
      EventReport.mockImplementation(() => ({
        canEditSession: () => true,
      }));
      const needsActionSession = { ...mockSession, data: { status: 'needs_action' } };
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      findSessionById.mockResolvedValue({ ...mockSession, data: { status: 'submitted' } });
      updateSession.mockResolvedValue(needsActionSession);
      trSessionChangesRequested.mockClear();
      const req = { ...mockRequest, inTransactionWrapper: true };

      await updateHandler(req, mockResponse);

      expect(mockResponse.status).toHaveBeenCalledWith(201);
      expect(trSessionChangesRequested).not.toHaveBeenCalled();
      expect(req.transactionCommittedCallbacks).toHaveLength(1);

      await req.transactionCommittedCallbacks[0]();

      expect(trSessionChangesRequested).toHaveBeenCalledTimes(1);
      expect(trSessionChangesRequested).toHaveBeenCalledWith(mockEvent, needsActionSession);
      // TR-4d and TR-4f
      expect(trSessionChangesRequestedToCollaborators).toHaveBeenCalledWith(
        mockEvent,
        needsActionSession
      );
      expect(trSessionChangesRequestedToPocs).toHaveBeenCalledWith(mockEvent, needsActionSession);
    });

    it('does not email the owner when the session was already in needs action', async () => {
      EventReport.mockImplementation(() => ({
        canEditSession: () => true,
      }));
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      findSessionById.mockResolvedValue({ ...mockSession, data: { status: 'needs_action' } });
      updateSession.mockResolvedValue({ ...mockSession, data: { status: 'needs_action' } });
      trSessionChangesRequested.mockClear();
      const req = { ...mockRequest, inTransactionWrapper: true };

      await updateHandler(req, mockResponse);

      expect(mockResponse.status).toHaveBeenCalledWith(201);
      expect(req.transactionCommittedCallbacks).toBeUndefined();
      expect(trSessionChangesRequested).not.toHaveBeenCalled();
      expect(trSessionChangesRequestedToCollaborators).not.toHaveBeenCalled();
      expect(trSessionChangesRequestedToPocs).not.toHaveBeenCalled();
    });

    it('allows update for event role only', async () => {
      EventReport.mockImplementation(() => ({
        canEditSession: () => true,
      }));
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      findSessionById.mockResolvedValue(mockSession);
      updateSession.mockResolvedValue(mockSession);
      await updateHandler(mockRequest, mockResponse);
      expect(mockResponse.status).toHaveBeenCalledWith(201);
    });

    it('returns 403 if permissions are inadaquate', async () => {
      EventReport.mockImplementation(() => ({
        canEditSession: () => false,
      }));
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      findSessionById.mockResolvedValue(mockSession);
      await updateHandler(mockRequest, mockResponse);
      expect(mockResponse.sendStatus).toHaveBeenCalledWith(403);
    });

    it('authorizes against the session saved event', async () => {
      EventReport.mockImplementation(() => ({
        canEditSession: () => true,
      }));
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      findSessionById.mockResolvedValue(mockSession);
      updateSession.mockResolvedValue(mockSession);
      await updateHandler(mockRequest, mockResponse);
      expect(findEventBySmartsheetId).toHaveBeenCalledWith(String(mockSession.eventId));
      expect(mockResponse.status).toHaveBeenCalledWith(201);
    });

    it('returns 403 without writing when the body eventId does not match the session', async () => {
      EventReport.mockImplementation(() => ({
        canEditSession: () => true,
      }));
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      findSessionById.mockResolvedValue(mockSession);
      await updateHandler(
        { ...mockRequest, body: { data: {}, eventId: 'R01-PD-SOMEONE-ELSES' } },
        mockResponse
      );
      expect(mockResponse.status).toHaveBeenCalledWith(403);
      expect(findEventBySmartsheetId).not.toHaveBeenCalled();
      expect(updateSession).not.toHaveBeenCalled();
    });

    it('requires create permission on the body event when the session does not exist', async () => {
      const canCreateSession = jest.fn(() => false);
      const canEditSession = jest.fn(() => true);
      EventReport.mockImplementation(() => ({ canCreateSession, canEditSession }));
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      findSessionById.mockResolvedValue(null);
      await updateHandler(mockRequest, mockResponse);
      expect(findEventBySmartsheetId).toHaveBeenCalledWith(String(mockRequest.body.eventId));
      expect(canCreateSession).toHaveBeenCalled();
      expect(canEditSession).not.toHaveBeenCalled();
      expect(mockResponse.sendStatus).toHaveBeenCalledWith(403);
      expect(updateSession).not.toHaveBeenCalled();
    });

    describe('creating a missing session on a Regional PD event with National Centers', () => {
      const ncEvent = {
        ...mockEvent,
        data: { eventOrganizer: 'Regional PD Event (with National Centers)' },
      };

      beforeEach(() => {
        EventReport.mockImplementation(() => ({
          canCreateSession: () => true,
          canEditSession: () => true,
        }));
        findEventBySmartsheetId.mockResolvedValue(ncEvent);
      });

      it.each([undefined, '', 'invalid'])(
        'returns 400 without writing when facilitation is %p',
        async (facilitation) => {
          findSessionById.mockResolvedValue(null);
          await updateHandler(
            { ...mockRequest, body: { ...mockRequest.body, data: { facilitation } } },
            mockResponse
          );
          expect(mockResponse.status).toHaveBeenCalledWith(400);
          expect(mockStatusSend).toHaveBeenCalledWith({
            message:
              'Select who is providing the training: national_center, regional_tta_staff, or both',
          });
          expect(updateSession).not.toHaveBeenCalled();
        }
      );

      it('creates the session when facilitation is valid', async () => {
        findSessionById.mockResolvedValue(null);
        updateSession.mockResolvedValue(mockSession);
        await updateHandler(
          {
            ...mockRequest,
            body: { ...mockRequest.body, data: { facilitation: 'regional_tta_staff' } },
          },
          mockResponse
        );
        expect(updateSession).toHaveBeenCalled();
        expect(mockResponse.status).toHaveBeenCalledWith(201);
      });

      it('does not require facilitation when updating an existing session', async () => {
        findSessionById.mockResolvedValue(mockSession);
        updateSession.mockResolvedValue(mockSession);
        await updateHandler(mockRequest, mockResponse);
        expect(updateSession).toHaveBeenCalled();
        expect(mockResponse.status).toHaveBeenCalledWith(201);
      });
    });

    it('returns 404 when the event is not found', async () => {
      findEventBySmartsheetId.mockResolvedValue(null);
      findSessionById.mockResolvedValue(mockSession);
      await updateHandler(mockRequest, mockResponse);
      expect(mockResponse.status).toHaveBeenCalledWith(404);
      expect(updateSession).not.toHaveBeenCalled();
    });

    it('returns 400 when there is no body', async () => {
      await updateHandler({ params: {}, body: null }, mockResponse);
      expect(mockResponse.status).toHaveBeenCalledWith(400);
    });

    it('returns 400 if there is no id param', async () => {
      await updateHandler({ params: {}, body: {} }, mockResponse);
      expect(mockResponse.status).toHaveBeenCalledWith(400);
    });
  });

  describe('deleteHandler', () => {
    it('returns 200', async () => {
      EventReport.mockImplementation(() => ({
        canDeleteSession: () => true,
      }));
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      findSessionById.mockResolvedValue(mockSession);
      await deleteHandler({ session: { userId: 1 }, params: { id: mockSession.id } }, mockResponse);
      expect(mockResponse.status).toHaveBeenCalledWith(200);
    });
    it('returns 400 if there is no id param', async () => {
      await deleteHandler({ params: {} }, mockResponse);
      expect(mockResponse.status).toHaveBeenCalledWith(400);
    });
    it('returns 403 if permissions are inadaquate', async () => {
      EventReport.mockImplementation(() => ({
        canDeleteSession: () => false,
      }));
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      findSessionById.mockResolvedValue(mockSession);
      await deleteHandler({ session: { userId: 1 }, params: { id: mockSession.id } }, mockResponse);
      expect(mockResponse.sendStatus).toHaveBeenCalledWith(403);
    });
  });

  describe('getParticipants', () => {
    it('returns participants', async () => {
      EventReport.mockImplementation(() => ({
        canEditSession: () => true,
      }));
      findSessionById.mockResolvedValue(mockSession);
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      getPossibleSessionParticipants.mockResolvedValue([]);
      await getParticipants(
        { session: { userId: 1 }, params: { sessionReportId: '42' } },
        mockResponse
      );
      expect(getPossibleSessionParticipants).toHaveBeenCalledWith(42);
      expect(mockResponse.status).toHaveBeenCalledWith(200);
    });

    it('returns 404 when session is not found', async () => {
      findSessionById.mockResolvedValue(null);
      await getParticipants(
        { session: { userId: 1 }, params: { sessionReportId: '42' } },
        mockResponse
      );
      expect(mockResponse.status).toHaveBeenCalledWith(404);
      expect(mockStatusSend).toHaveBeenCalledWith({ message: 'Session not found' });
    });

    it('returns 404 when event is not found', async () => {
      findSessionById.mockResolvedValue(mockSession);
      findEventBySmartsheetId.mockResolvedValue(null);
      await getParticipants(
        { session: { userId: 1 }, params: { sessionReportId: '42' } },
        mockResponse
      );
      expect(mockResponse.status).toHaveBeenCalledWith(404);
      expect(mockStatusSend).toHaveBeenCalledWith({ message: 'Event not found' });
    });

    it('returns 403 when user cannot edit session', async () => {
      EventReport.mockImplementation(() => ({
        canEditSession: () => false,
      }));
      findSessionById.mockResolvedValue(mockSession);
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      await getParticipants(
        { session: { userId: 1 }, params: { sessionReportId: '42' } },
        mockResponse
      );
      expect(mockResponse.sendStatus).toHaveBeenCalledWith(403);
    });

    it('handles errors', async () => {
      EventReport.mockImplementation(() => ({
        canEditSession: () => true,
      }));
      findSessionById.mockResolvedValue(mockSession);
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      getPossibleSessionParticipants.mockRejectedValue(new Error('error'));
      await getParticipants(
        { session: { userId: 1 }, params: { sessionReportId: '42' } },
        mockResponse
      );
      expect(mockResponse.status).toHaveBeenCalledWith(500);
    });
  });

  describe('getSessionReportsHandler', () => {
    const mockTrainingReportResponse = {
      count: 2,
      rows: [
        {
          id: 1,
          eventId: '1037',
          eventName: 'Event 1',
          sessionName: 'Session 1',
          startDate: '2024-01-01',
          endDate: '2024-01-02',
          participantCount: 13,
          deliveryMethod: 'hybrid',
          objectiveTopics: ['Topic 1', 'Topic 2'],
          trainers: [{ fullName: 'Jane Trainer, SS' }, { fullName: 'John Trainer, ECS' }],
        },
        {
          id: 2,
          eventId: '1038',
          eventName: 'Event 2',
          sessionName: 'Session 2',
          startDate: '2024-01-03',
          endDate: '2024-01-04',
          participantCount: 8,
          deliveryMethod: 'virtual',
          objectiveTopics: ['Topic 3'],
          trainers: [],
        },
      ],
    };

    const mockRequest = {
      session: { userId: 1 },
      query: {},
    };

    beforeEach(() => {
      mockResponse.setHeader = jest.fn();
      mockResponse.send = jest.fn();
      mockResponse.json = jest.fn();
    });

    it('returns training reports in JSON format', async () => {
      setTrainingReportReadRegions.mockResolvedValue({});
      getSessionReports.mockResolvedValue(mockTrainingReportResponse);

      await getSessionReportsHandler(mockRequest, mockResponse);

      expect(mockResponse.json).toHaveBeenCalledWith(mockTrainingReportResponse);
    });

    it('returns training reports with default pagination', async () => {
      setTrainingReportReadRegions.mockResolvedValue({});
      getSessionReports.mockResolvedValue(mockTrainingReportResponse);

      await getSessionReportsHandler(mockRequest, mockResponse);

      expect(getSessionReports).toHaveBeenCalledWith(
        expect.objectContaining({
          sortBy: 'id',
          sortDir: 'DESC',
          offset: 0,
          limit: 10,
          format: 'json',
        })
      );
    });

    it('uses the authenticated user ID when the query includes a user ID', async () => {
      setTrainingReportReadRegions.mockResolvedValue({
        userId: 'another-user',
        'myReports.in[]': 'TR POC',
      });
      getSessionReports.mockResolvedValue(mockTrainingReportResponse);

      const requestWithUserIdFilter = {
        session: { userId: 1 },
        query: { userId: 'another-user', 'myReports.in[]': 'TR POC' },
      };

      await getSessionReportsHandler(requestWithUserIdFilter, mockResponse);

      expect(getSessionReports).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 1, 'myReports.in[]': 'TR POC' })
      );
    });

    it('returns training reports with custom pagination', async () => {
      setTrainingReportReadRegions.mockResolvedValue({});
      getSessionReports.mockResolvedValue(mockTrainingReportResponse);

      const requestWithPagination = {
        session: { userId: 1 },
        query: {
          offset: '20',
          limit: '5',
          sortBy: 'startDate',
          sortDir: 'asc',
        },
      };

      await getSessionReportsHandler(requestWithPagination, mockResponse);

      expect(getSessionReports).toHaveBeenCalledWith(
        expect.objectContaining({
          sortBy: 'startDate',
          sortDir: 'asc',
          offset: 20,
          limit: 5,
        })
      );
    });

    it('returns training reports in CSV format', async () => {
      setTrainingReportReadRegions.mockResolvedValue({});
      getSessionReports.mockResolvedValue({
        count: 2,
        rows: mockTrainingReportResponse.rows,
      });

      const requestWithCsv = {
        session: { userId: 1 },
        query: { format: 'csv' },
      };

      await getSessionReportsHandler(requestWithCsv, mockResponse);

      expect(mockResponse.send).toHaveBeenCalled();
      const csvOutput = mockResponse.send.mock.calls[0][0];
      expect(csvOutput).toContain('Event ID');
      expect(csvOutput).toContain('Event Title');
      expect(csvOutput).toContain('Session Name');
      expect(csvOutput).toContain('Session Start Date');
      expect(csvOutput).toContain('Session End Date');
      expect(csvOutput).toContain('Topics');
      expect(csvOutput).toContain('Participant Count');
      expect(csvOutput).toContain('Delivery type');
      expect(csvOutput).toContain('Trainers');

      expect(csvOutput).toContain('1037');
      expect(csvOutput).toContain('Event 1');
      expect(csvOutput).toContain('Session 1');
      expect(csvOutput).toContain('2024-01-01');
      expect(csvOutput).toContain('2024-01-01');
      expect(csvOutput).toContain('Topic 1');
      expect(csvOutput).toContain('Topic 2');
      expect(csvOutput).toContain('13');
      expect(csvOutput).toContain('hybrid');
      expect(csvOutput).toContain('"Jane Trainer, SS; John Trainer, ECS"');

      expect(csvOutput).toContain('1038');
      expect(csvOutput).toContain('Event 2');
      expect(csvOutput).toContain('Session 2');
      expect(csvOutput).toContain('2024-01-03');
      expect(csvOutput).toContain('2024-01-04');
      expect(csvOutput).toContain('Topic 3');
      expect(csvOutput).toContain('8');
      expect(csvOutput).toContain('virtual');
    });

    it('supports sorting by event fields (eventId, eventName)', async () => {
      setTrainingReportReadRegions.mockResolvedValue({});
      getSessionReports.mockResolvedValue(mockTrainingReportResponse);

      const requestWithEventSorting = {
        session: { userId: 1 },
        query: { sortBy: 'eventName', sortDir: 'asc' },
      };

      await getSessionReportsHandler(requestWithEventSorting, mockResponse);

      expect(getSessionReports).toHaveBeenCalledWith(
        expect.objectContaining({
          sortBy: 'eventName',
          sortDir: 'asc',
        })
      );
    });

    it('passes additional filter parameters to service', async () => {
      setTrainingReportReadRegions.mockResolvedValue({
        'startDate.bef': '2024-06-01',
        'eventId.ctn': '1037',
      });
      getSessionReports.mockResolvedValue(mockTrainingReportResponse);

      const requestWithFilters = {
        session: { userId: 1 },
        query: {
          'startDate.bef': '2024-06-01',
          'eventId.ctn': '1037',
        },
      };

      await getSessionReportsHandler(requestWithFilters, mockResponse);

      expect(getSessionReports).toHaveBeenCalledWith(
        expect.objectContaining({
          'startDate.bef': '2024-06-01',
          'eventId.ctn': '1037',
        })
      );
    });

    it('handles errors gracefully', async () => {
      setTrainingReportReadRegions.mockResolvedValue({});
      getSessionReports.mockRejectedValue(new Error('Database error'));

      await getSessionReportsHandler(mockRequest, mockResponse);

      expect(mockResponse.status).toHaveBeenCalledWith(500);
    });

    it('uses recipient-specific service and skips region scoping when recipientId is provided and user is authorized', async () => {
      recipientById.mockResolvedValue({ id: 123, grants: [{ regionId: 1 }] });
      userById.mockResolvedValue({ id: 1, permissions: [] });
      RecipientPolicy.mockImplementation(() => ({ canViewTrainingReports: () => true }));
      getSessionReportsByRecipient.mockResolvedValue(mockTrainingReportResponse);
      const readRegionCallsBefore = setTrainingReportReadRegions.mock.calls.length;

      const requestWithRecipient = {
        session: { userId: 1 },
        query: {
          recipientId: '123',
          'region.in': ['1'],
        },
      };

      await getSessionReportsHandler(requestWithRecipient, mockResponse);

      expect(setTrainingReportReadRegions.mock.calls.length).toBe(readRegionCallsBefore);
      expect(getSessionReportsByRecipient).toHaveBeenCalledWith(
        expect.objectContaining({ recipientId: '123' })
      );
      expect(mockResponse.json).toHaveBeenCalledWith(mockTrainingReportResponse);
    });

    it('returns 404 when recipientId does not resolve to a recipient', async () => {
      recipientById.mockResolvedValue(null);

      const requestWithRecipient = {
        session: { userId: 1 },
        query: { recipientId: '123' },
      };

      await getSessionReportsHandler(requestWithRecipient, mockResponse);

      expect(mockResponse.status).toHaveBeenCalledWith(404);
      expect(getSessionReportsByRecipient).not.toHaveBeenCalled();
    });

    it('returns 403 when user is not authorized to view the recipient training reports', async () => {
      recipientById.mockResolvedValue({ id: 123, grants: [{ regionId: 1 }] });
      userById.mockResolvedValue({ id: 1, permissions: [] });
      RecipientPolicy.mockImplementation(() => ({ canViewTrainingReports: () => false }));

      const requestWithRecipient = {
        session: { userId: 1 },
        query: { recipientId: '123' },
      };

      await getSessionReportsHandler(requestWithRecipient, mockResponse);

      expect(mockResponse.sendStatus).toHaveBeenCalledWith(403);
      expect(getSessionReportsByRecipient).not.toHaveBeenCalled();
    });
  });

  // The tests above call handlers directly, which bypasses the router's
  // middleware. This proves the middleware hands its stripped body to the
  // handler, and therefore to the service.
  describe('schema validation middleware handoff', () => {
    it('passes the stripped body through to updateSession', async () => {
      findEventBySmartsheetId.mockResolvedValue(mockEvent);
      findSessionById.mockResolvedValue(mockSession);
      updateSession.mockResolvedValue(mockSession);
      EventReport.mockImplementation(() => ({
        canEditSession: () => true,
      }));

      const req = {
        params: { id: 99_999 },
        session: { userId: 1 },
        body: {
          eventId: 99_998,
          trainingReportId: 99_998,
          data: {
            sessionName: 'A session',
            approverId: 5,
            event: { id: 99_998 },
            approver: { id: 5 },
            aKeyNobodyDeclared: true,
          },
        },
      };

      await new Promise((resolve) => {
        checkUpdateSessionBody(req, mockResponse, resolve);
      });
      await updateHandler(req, mockResponse);

      expect(updateSession).toHaveBeenCalled();
      const [, payload] = updateSession.mock.calls[0];
      expect(payload.data).not.toHaveProperty('event');
      expect(payload.data).not.toHaveProperty('approver');
      expect(payload.data).not.toHaveProperty('aKeyNobodyDeclared');
      expect(payload.data.sessionName).toBe('A session');
      // still needed by updateSession for the approver column
      expect(payload.data.approverId).toBe(5);
    });
  });
});
