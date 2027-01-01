import {
  FACILITATION_NATIONAL_CENTER,
  getAddedUserIds,
  getNewPocIds,
  getSessionNeedsActionPocIds,
  getSessionResubmittedRecipientIds,
  isNationalCenterFacilitator,
  isNationalCenterUser,
  isSessionSubmitted,
  NATIONAL_CENTER_ROLE_NAME,
  REGIONAL_PD_WITH_NATIONAL_CENTERS,
} from './eventFlow';
import type { EventShape, SessionShape } from './types/event';

const buildEvent = (overrides: Partial<EventShape['data']> = {}): EventShape => ({
  id: 1,
  ownerId: 1,
  pocIds: [],
  collaboratorIds: [],
  regionId: 1,
  eventId: 'R01-TR-1',
  data: {
    startDate: '2024-01-01',
    endDate: '2024-01-02',
    status: 'In progress',
    eventId: 'R01-TR-1',
    eventName: 'Event',
    eventSubmitted: false,
    additionalStates: [],
    ...overrides,
  },
  updatedAt: '2024-01-01',
  sessionReports: [],
  owner: undefined,
  version: 2,
});

const buildSession = (
  overrides: Partial<SessionShape> = {},
  dataOverrides: Partial<SessionShape['data']> = {}
): SessionShape => ({
  id: 1,
  approverId: undefined,
  submitterId: null,
  data: {
    sessionName: 'session',
    status: 'In progress',
    endDate: '2024-01-02',
    startDate: '2024-01-01',
    useIpdCourses: false,
    isIstVisit: 'no',
    nextSteps: [],
    pocComplete: false,
    collabComplete: false,
    objectiveTrainers: [],
    ...dataOverrides,
  },
  ...overrides,
});

describe('eventFlow', () => {
  describe('getAddedUserIds', () => {
    it('returns users added on the save, without the owner or duplicates', () => {
      expect(getAddedUserIds(1, [2], [1, 2, 3, 3, 4])).toEqual([3, 4]);
    });

    it('handles missing lists', () => {
      expect(getAddedUserIds(1, null, [2])).toEqual([2]);
      expect(getAddedUserIds(1, [2], undefined)).toEqual([]);
    });
  });

  describe('getNewPocIds', () => {
    it('returns new POCs only on Regional PD events with National Centers', () => {
      const event = { ownerId: 1, data: { eventOrganizer: REGIONAL_PD_WITH_NATIONAL_CENTERS } };
      expect(getNewPocIds(event, [2], [1, 2, 3])).toEqual([3]);
      expect(getNewPocIds({ ownerId: 1, data: { eventOrganizer: 'other' } }, [], [3])).toEqual([]);
      expect(getNewPocIds({ ownerId: 1, data: null }, [], [3])).toEqual([]);
    });
  });

  describe('getSessionNeedsActionPocIds', () => {
    const event = {
      ownerId: 1,
      collaboratorIds: [2],
      pocIds: [1, 2, 3, 3],
      data: { eventOrganizer: REGIONAL_PD_WITH_NATIONAL_CENTERS },
    };

    it('returns POCs who are not the owner or a collaborator, once each', () => {
      expect(getSessionNeedsActionPocIds(event)).toEqual([3]);
      expect(getSessionNeedsActionPocIds({ ...event, collaboratorIds: null })).toEqual([2, 3]);
      expect(getSessionNeedsActionPocIds({ ...event, pocIds: null })).toEqual([]);
    });

    it('returns nothing on events without National Centers', () => {
      expect(
        getSessionNeedsActionPocIds({
          ...event,
          data: { eventOrganizer: 'Regional TTA Hosted Event (no National Centers)' },
        })
      ).toEqual([]);
      expect(getSessionNeedsActionPocIds({ ...event, data: null })).toEqual([]);
    });
  });

  describe('getSessionResubmittedRecipientIds', () => {
    // 1 owns the event, 2 and 3 are collaborators, and 3, 4 and 5 are POCs
    const event = {
      ownerId: 1,
      collaboratorIds: [1, 2, 3, 3],
      pocIds: [1, 3, 4, 5],
      data: { eventOrganizer: REGIONAL_PD_WITH_NATIONAL_CENTERS },
    };

    it('tells only collaborators when the creator, a POC or an admin resubmits', () => {
      [1, 4, 99, undefined].forEach((actorId) => {
        expect(getSessionResubmittedRecipientIds(event, actorId)).toEqual({
          collaboratorIds: [2, 3],
          creatorAndPocIds: [],
        });
      });
    });

    it('also tells the creator and POCs, once each, when a collaborator resubmits', () => {
      expect(getSessionResubmittedRecipientIds(event, 2)).toEqual({
        collaboratorIds: [3],
        creatorAndPocIds: [1, 4, 5],
      });
      // a collaborator who is also a POC is not told about their own action
      expect(getSessionResubmittedRecipientIds(event, 3)).toEqual({
        collaboratorIds: [2],
        creatorAndPocIds: [1, 4, 5],
      });
    });

    it('skips an approver who is also a collaborator or POC', () => {
      expect(getSessionResubmittedRecipientIds(event, 2, 3)).toEqual({
        collaboratorIds: [],
        creatorAndPocIds: [1, 4, 5],
      });
      expect(getSessionResubmittedRecipientIds(event, 2, 4)).toEqual({
        collaboratorIds: [3],
        creatorAndPocIds: [1, 5],
      });
      // still a collaborator's action when that collaborator is the approver
      expect(getSessionResubmittedRecipientIds(event, 2, 2)).toEqual({
        collaboratorIds: [3],
        creatorAndPocIds: [1, 4, 5],
      });
    });

    it('skips stale POCs on events without National Centers', () => {
      expect(getSessionResubmittedRecipientIds({ ...event, data: null }, 2)).toEqual({
        collaboratorIds: [3],
        creatorAndPocIds: [1],
      });
    });

    it('handles missing lists', () => {
      expect(getSessionResubmittedRecipientIds({ ownerId: 1 }, 1)).toEqual({
        collaboratorIds: [],
        creatorAndPocIds: [],
      });
    });
  });

  describe('constants', () => {
    it('exposes the expected string values', () => {
      expect(REGIONAL_PD_WITH_NATIONAL_CENTERS).toBe('Regional PD Event (with National Centers)');
      expect(FACILITATION_NATIONAL_CENTER).toBe('national_center');
      expect(NATIONAL_CENTER_ROLE_NAME).toBe('NC');
    });
  });

  describe('isNationalCenterUser', () => {
    it('returns false for null/undefined user', () => {
      expect(isNationalCenterUser(null)).toBe(false);
      expect(isNationalCenterUser(undefined)).toBe(false);
    });

    it('returns false when roles is missing or not an array', () => {
      expect(isNationalCenterUser({})).toBe(false);
      expect(isNationalCenterUser({ roles: null })).toBe(false);
      // @ts-expect-error - intentionally bad shape
      expect(isNationalCenterUser({ roles: 'NC' })).toBe(false);
    });

    it('returns false when no role matches NC', () => {
      expect(isNationalCenterUser({ roles: [] })).toBe(false);
      expect(isNationalCenterUser({ roles: [{ name: 'TTAC' }, { name: 'COR' }] })).toBe(false);
    });

    it('tolerates null/undefined role entries', () => {
      expect(isNationalCenterUser({ roles: [null, undefined, { name: 'COR' }] })).toBe(false);
      expect(isNationalCenterUser({ roles: [null, { name: 'NC' }] })).toBe(true);
    });

    it('returns true when a role has name "NC"', () => {
      expect(isNationalCenterUser({ roles: [{ name: 'NC' }] })).toBe(true);
      expect(isNationalCenterUser({ roles: [{ name: 'COR' }, { name: 'NC' }] })).toBe(true);
    });
  });

  describe('isNationalCenterFacilitator', () => {
    it('returns true when organizer is Regional PD w/ NC and facilitation is national_center', () => {
      const event = buildEvent({ eventOrganizer: REGIONAL_PD_WITH_NATIONAL_CENTERS });
      const session = buildSession({}, { facilitation: FACILITATION_NATIONAL_CENTER });
      expect(isNationalCenterFacilitator(event, session)).toBe(true);
    });

    it('returns false when organizer is different', () => {
      const event = buildEvent({
        eventOrganizer: 'Regional TTA Hosted Event (no National Centers)',
      });
      const session = buildSession({}, { facilitation: FACILITATION_NATIONAL_CENTER });
      expect(isNationalCenterFacilitator(event, session)).toBe(false);
    });

    it('returns false when facilitation is different', () => {
      const event = buildEvent({ eventOrganizer: REGIONAL_PD_WITH_NATIONAL_CENTERS });
      const session = buildSession({}, { facilitation: 'other' });
      expect(isNationalCenterFacilitator(event, session)).toBe(false);
    });
  });

  describe('isSessionSubmitted', () => {
    const event = buildEvent({ eventOrganizer: REGIONAL_PD_WITH_NATIONAL_CENTERS });
    const nonNcEvent = buildEvent({
      eventOrganizer: 'Regional TTA Hosted Event (no National Centers)',
    });

    it('returns false when session.data is missing', () => {
      // @ts-expect-error - intentionally bad shape
      expect(isSessionSubmitted(event, { id: 1, submitterId: null })).toBe(false);
      expect(isSessionSubmitted(event, null as unknown as SessionShape)).toBe(false);
    });

    it('returns false when there is no approverId', () => {
      const session = buildSession({}, { collabComplete: true, pocComplete: true });
      expect(isSessionSubmitted(nonNcEvent, session)).toBe(false);
    });

    it('returns false when collabComplete is false', () => {
      const session = buildSession({ approverId: 7 }, { collabComplete: false, pocComplete: true });
      expect(isSessionSubmitted(nonNcEvent, session)).toBe(false);
    });

    describe('non-NC flow', () => {
      it('requires pocComplete to be true', () => {
        const session = buildSession(
          { approverId: 7 },
          { collabComplete: true, pocComplete: false, ownerComplete: true }
        );
        expect(isSessionSubmitted(nonNcEvent, session)).toBe(false);
      });

      it('returns true when approverId + collabComplete + pocComplete', () => {
        const session = buildSession(
          { approverId: 7 },
          { collabComplete: true, pocComplete: true }
        );
        expect(isSessionSubmitted(nonNcEvent, session)).toBe(true);
      });
    });

    describe('NC facilitation flow', () => {
      it('returns true when ownerComplete is set (even without pocComplete)', () => {
        const session = buildSession(
          { approverId: 7 },
          {
            facilitation: FACILITATION_NATIONAL_CENTER,
            collabComplete: true,
            pocComplete: false,
            ownerComplete: true,
          }
        );
        expect(isSessionSubmitted(event, session)).toBe(true);
      });

      it('returns true when pocComplete is set (even without ownerComplete)', () => {
        const session = buildSession(
          { approverId: 7 },
          {
            facilitation: FACILITATION_NATIONAL_CENTER,
            collabComplete: true,
            pocComplete: true,
            ownerComplete: false,
          }
        );
        expect(isSessionSubmitted(event, session)).toBe(true);
      });

      it('returns false when neither ownerComplete nor pocComplete is set', () => {
        const session = buildSession(
          { approverId: 7 },
          {
            facilitation: FACILITATION_NATIONAL_CENTER,
            collabComplete: true,
            pocComplete: false,
            ownerComplete: false,
          }
        );
        expect(isSessionSubmitted(event, session)).toBe(false);
      });
    });
  });
});
