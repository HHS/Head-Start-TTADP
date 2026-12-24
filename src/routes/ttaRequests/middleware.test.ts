import type { NextFunction, Request, Response } from 'express';
import { auditLogger } from '../../logger';
import {
  checkApproveTtaRequestBody,
  checkBatchApproveTtaRequestsBody,
  checkCreateTtaRequestBody,
  checkReviewTtaRequestBody,
  checkSubmitTtaRequestBody,
  checkTtaRequestListQuery,
  checkUpdateTtaRequestBody,
} from './middleware';

jest.mock('../../logger', () => ({
  auditLogger: {
    error: jest.fn(),
  },
}));

const run = (middleware, body) => {
  const req = { body } as Request;
  const send = jest.fn();
  const status = jest.fn(() => ({ send }));
  const res = { status } as unknown as Response;
  const next = jest.fn() as NextFunction;
  middleware(req, res, next);
  return { req, status, send, next };
};

const runQuery = (query) => {
  const req = { query } as unknown as Request;
  const send = jest.fn();
  const status = jest.fn(() => ({ send }));
  const res = { status } as unknown as Response;
  const next = jest.fn() as NextFunction;
  checkTtaRequestListQuery(req, res, next);
  return { req, status, send, next };
};

const fullBody = {
  regionId: 1,
  recipientId: 2,
  grantIds: [3, 4],
  recipientAware: false,
  originator: 'TTA Staff',
  goalTemplateId: 5,
  citations: [{ citation: '1302.12', findingType: 'Deficiency' }],
  context: '<p>context</p>',
  creatorNotes: '',
  reviewerId: 6,
};

describe('TTA request body middleware', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('checkCreateTtaRequestBody', () => {
    it('accepts a full body', () => {
      const { req, next, status } = run(checkCreateTtaRequestBody, fullBody);
      expect(next).toHaveBeenCalled();
      expect(status).not.toHaveBeenCalled();
      expect(req.body).toEqual(fullBody);
    });

    it('accepts a draft with only a region', () => {
      const { next } = run(checkCreateTtaRequestBody, { regionId: 1 });
      expect(next).toHaveBeenCalled();
    });

    it('accepts cleared fields', () => {
      const { next } = run(checkCreateTtaRequestBody, {
        regionId: 1,
        recipientId: null,
        grantIds: [],
        recipientAware: null,
        originator: null,
        goalTemplateId: null,
        citations: [],
        context: null,
        reviewerId: null,
      });
      expect(next).toHaveBeenCalled();
    });

    it('strips keys the client does not set', () => {
      const { req, next } = run(checkCreateTtaRequestBody, {
        regionId: 1,
        id: 99,
        userId: 99,
        status: 'approved',
      });
      expect(next).toHaveBeenCalled();
      expect(req.body).toEqual({ regionId: 1 });
    });

    it.each([
      ['a missing region', { recipientId: 1 }],
      ['a string id', { regionId: '1' }],
      ['an unknown originator', { regionId: 1, originator: 'Someone else' }],
      ['a non-integer grant', { regionId: 1, grantIds: [1.5] }],
      ['duplicate grants', { regionId: 1, grantIds: [1, 1] }],
      ['a string for recipientAware', { regionId: 1, recipientAware: 'yes' }],
      ['a citation without a name', { regionId: 1, citations: [{ findingType: 'Deficiency' }] }],
      ['duplicate citations', { regionId: 1, citations: [{ citation: 'a' }, { citation: 'a' }] }],
    ])('rejects %s', (_label, body) => {
      const { next, status, send } = run(checkCreateTtaRequestBody, body);
      expect(next).not.toHaveBeenCalled();
      expect(status).toHaveBeenCalledWith(400);
      expect(send).toHaveBeenCalledWith(expect.stringContaining('Received malformed request body'));
      expect(auditLogger.error).toHaveBeenCalled();
    });
  });

  describe('checkUpdateTtaRequestBody', () => {
    it('does not require a region and strips one that is sent', () => {
      const { req, next } = run(checkUpdateTtaRequestBody, { regionId: 2, context: 'x' });
      expect(next).toHaveBeenCalled();
      expect(req.body).toEqual({ context: 'x' });
    });

    it('rejects a malformed field', () => {
      const { next, status } = run(checkUpdateTtaRequestBody, { reviewerId: 'me' });
      expect(next).not.toHaveBeenCalled();
      expect(status).toHaveBeenCalledWith(400);
    });
  });

  describe('checkSubmitTtaRequestBody', () => {
    it('accepts a complete body and strips the region', () => {
      const { req, next } = run(checkSubmitTtaRequestBody, fullBody);
      expect(next).toHaveBeenCalled();
      const { regionId: _regionId, ...expected } = fullBody;
      expect(req.body).toEqual(expected);
    });

    it.each([
      'recipientId',
      'grantIds',
      'recipientAware',
      'originator',
      'goalTemplateId',
      'context',
      'reviewerId',
    ])('rejects a body without %s', (field) => {
      const { next, status } = run(checkSubmitTtaRequestBody, { ...fullBody, [field]: null });
      expect(next).not.toHaveBeenCalled();
      expect(status).toHaveBeenCalledWith(400);
    });

    it('accepts context as the rich text editor sends it, with a trailing newline', () => {
      const { next } = run(checkSubmitTtaRequestBody, { ...fullBody, context: '<p>context</p>\n' });
      expect(next).toHaveBeenCalled();
    });

    it('rejects an empty grant list and blank context', () => {
      expect(
        run(checkSubmitTtaRequestBody, { ...fullBody, grantIds: [] }).next
      ).not.toHaveBeenCalled();
      expect(
        run(checkSubmitTtaRequestBody, { ...fullBody, context: '  ' }).next
      ).not.toHaveBeenCalled();
    });

    it.each([
      ['an empty paragraph', '<p></p>\n'],
      ['a line break', '<p><br></p>'],
      ['a whitespace entity', '<p>&nbsp;</p>'],
      ['paragraphs of spaces', '<p>   </p>\n<p></p>\n'],
    ])('rejects context that is only %s', (_name, context) => {
      const { status, send, next } = run(checkSubmitTtaRequestBody, { ...fullBody, context });
      expect(next).not.toHaveBeenCalled();
      expect(status).toHaveBeenCalledWith(400);
      expect(send).toHaveBeenCalledWith(expect.stringContaining('"context" must have text'));
    });

    it('stores the context as HTML', () => {
      const context = '<p><strong>Background</strong></p>\n';
      const { req } = run(checkSubmitTtaRequestBody, { ...fullBody, context });
      expect(req.body.context).toBe(context);
    });
  });

  describe('checkReviewTtaRequestBody', () => {
    const needsAction = { status: 'needs_action', assignedStaffIds: [7, 8] };
    const sentForApproval = { status: 'approved', assignedStaffIds: [7], approverId: 9 };

    it('accepts needs action with the assigned staff and a note', () => {
      const { req, next } = run(checkReviewTtaRequestBody, {
        ...needsAction,
        note: 'Add the agenda',
      });
      expect(next).toHaveBeenCalled();
      expect(req.body).toEqual({ ...needsAction, note: 'Add the agenda' });
    });

    it.each(['', null])('accepts needs action with a note of %j', (note) => {
      const { next } = run(checkReviewTtaRequestBody, { ...needsAction, note });
      expect(next).toHaveBeenCalled();
    });

    it('accepts sending the request to an approving COR', () => {
      const { req, next } = run(checkReviewTtaRequestBody, sentForApproval);
      expect(next).toHaveBeenCalled();
      expect(req.body).toEqual(sentForApproval);
    });

    it('accepts needs action without assigned staff, defaulting to none', () => {
      const { req, next } = run(checkReviewTtaRequestBody, { status: 'needs_action' });
      expect(next).toHaveBeenCalled();
      expect(req.body.assignedStaffIds).toEqual([]);
    });

    it('accepts declining the request without assigned staff, defaulting to none', () => {
      const { req, next } = run(checkReviewTtaRequestBody, {
        status: 'declined',
        note: 'Duplicate',
      });
      expect(next).toHaveBeenCalled();
      expect(req.body).toEqual({ status: 'declined', note: 'Duplicate', assignedStaffIds: [] });
    });

    it('accepts needs action with an empty list of assigned staff', () => {
      const { next } = run(checkReviewTtaRequestBody, { ...needsAction, assignedStaffIds: [] });
      expect(next).toHaveBeenCalled();
    });

    it('accepts five assigned staff', () => {
      const { next } = run(checkReviewTtaRequestBody, {
        ...needsAction,
        assignedStaffIds: [1, 2, 3, 4, 5],
      });
      expect(next).toHaveBeenCalled();
    });

    it.each([
      {},
      { ...needsAction, status: 'rejected' },
      { ...needsAction, note: 5 },
      { ...needsAction, assignedStaffIds: [1, 2, 3, 4, 5, 6] },
      { ...sentForApproval, assignedStaffIds: [] },
      { ...sentForApproval, assignedStaffIds: undefined },
      { ...sentForApproval, assignedStaffIds: [1, 2, 3, 4, 5, 6] },
      { ...needsAction, assignedStaffIds: [7, 7] },
      { ...needsAction, assignedStaffIds: ['7'] },
      { ...needsAction, approverId: 9 },
      { status: 'declined', approverId: 9 },
      { ...sentForApproval, approverId: undefined },
      { ...sentForApproval, approverId: '9' },
    ])('rejects %j', (body) => {
      const { status, next } = run(checkReviewTtaRequestBody, body);
      expect(status).toHaveBeenCalledWith(400);
      expect(next).not.toHaveBeenCalled();
      expect(auditLogger.error).toHaveBeenCalled();
    });
  });

  describe('checkApproveTtaRequestBody', () => {
    it.each(['needs_action', 'approved', 'declined'])('accepts %s with a note', (status) => {
      const { req, next } = run(checkApproveTtaRequestBody, { status, note: 'Looks good' });
      expect(next).toHaveBeenCalled();
      expect(req.body).toEqual({ status, note: 'Looks good' });
    });

    it.each(['', null, undefined])('accepts a note of %j', (note) => {
      const { next } = run(checkApproveTtaRequestBody, { status: 'approved', note });
      expect(next).toHaveBeenCalled();
    });

    it("drops the reviewer's fields, which the COR doesn't change", () => {
      const { req } = run(checkApproveTtaRequestBody, {
        status: 'approved',
        approverId: 9,
        assignedStaffIds: [1],
      });
      expect(req.body).toEqual({ status: 'approved' });
    });

    it.each([{}, { status: 'rejected' }, { status: 'approved', note: 5 }])('rejects %j', (body) => {
      const { status, next } = run(checkApproveTtaRequestBody, body);
      expect(status).toHaveBeenCalledWith(400);
      expect(next).not.toHaveBeenCalled();
      expect(auditLogger.error).toHaveBeenCalled();
    });
  });

  describe('checkBatchApproveTtaRequestsBody', () => {
    it('accepts the selected ids, dropping a note, which batch approval has none of', () => {
      const { req, next } = run(checkBatchApproveTtaRequestsBody, {
        ids: [1, 2],
        note: 'ignored',
      });
      expect(next).toHaveBeenCalled();
      expect(req.body).toEqual({ ids: [1, 2] });
    });

    it.each([
      {},
      { ids: [] },
      { ids: [1, 1] },
      { ids: ['1'] },
      { ids: [0] },
      { ids: [1.5] },
      { ids: 1 },
    ])('rejects %j', (body) => {
      const { status, next } = run(checkBatchApproveTtaRequestsBody, body);
      expect(status).toHaveBeenCalledWith(400);
      expect(next).not.toHaveBeenCalled();
      expect(auditLogger.error).toHaveBeenCalled();
    });
  });

  describe('checkTtaRequestListQuery', () => {
    it('reads the regions from the query string as ids', () => {
      const { req, next, status } = runQuery({ 'region.in': ['1', '2'], 'region.nin': ['3'] });
      expect(next).toHaveBeenCalled();
      expect(status).not.toHaveBeenCalled();
      expect(req.query).toEqual({ 'region.in': [1, 2], 'region.nin': [3] });
    });

    it('reads a single region as a list of one', () => {
      const { req, next } = runQuery({ 'region.in': '4' });
      expect(next).toHaveBeenCalled();
      expect(req.query).toEqual({ 'region.in': [4] });
    });

    it('accepts no filters', () => {
      const { req, next } = runQuery({});
      expect(next).toHaveBeenCalled();
      expect(req.query).toEqual({});
    });

    it("drops topics the lists don't filter on", () => {
      const { req, next } = runQuery({ 'region.in': ['1'], 'goal.in': ['x'] });
      expect(next).toHaveBeenCalled();
      expect(req.query).toEqual({ 'region.in': [1] });
    });

    it.each([
      { 'region.in': ['abc'] },
      { 'region.nin': ['abc'] },
      { 'region.in': ['1.5'] },
      { 'region.in': ['-1'] },
      { 'region.nin': '1; DROP TABLE "TtaRequests"' },
    ])('rejects %j', (query) => {
      const { status, next } = runQuery(query);
      expect(status).toHaveBeenCalledWith(400);
      expect(next).not.toHaveBeenCalled();
      expect(auditLogger.error).toHaveBeenCalled();
    });
  });
});
