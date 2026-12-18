import express from 'express';
import Sequelize from 'sequelize';
import request from 'supertest';
import { auditLogger } from '../../logger';
import SCOPES from '../../middleware/scopeConstants';
import db from '../../models';
import * as auditModelGenerator from '../../models/auditModelGenerator';
import { currentUserId } from '../../services/currentUser';
import {
  claimFeedbackSurveyCompletion,
  saveFeedbackSurveyAnswers,
} from '../../services/feedbackSurvey';
import createRequestError from '../../services/requestErrors';
import { userById } from '../../services/users';
import feedbackRouter from '.';

// Runs the real router, transaction wrapper, and error handler (whose redaction also covers
// failures in auth and other middleware ahead of this router); only the RequestErrors write
// (where a leaked answer would be stored) and the user lookups are mocked
jest.mock('../../services/requestErrors', () => jest.fn().mockResolvedValue(1));
jest.mock('../../services/currentUser');
jest.mock('../../services/users');
jest.mock('../../services/feedbackSurvey');

const app = express();
app.use(express.json());
app.use('/api/feedback', feedbackRouter);

const COMMENT = 'A private comment';
const submission = {
  surveyId: 3,
  responses: [{ questionId: 10, response: 'yes', comment: COMMENT }],
};

const storedRequestErrors = () =>
  JSON.stringify((createRequestError as jest.Mock).mock.calls.map(([arg]) => arg));

const claimedAnswers = {
  surveyId: 3,
  pageId: 'qa-dashboard',
  regionId: 1,
  submittedAt: '2026-12-16',
  responses: submission.responses,
};

// A database error whose message, SQL, and parameters all carry the answer's comment
const answerBearingError = () => {
  const parent = Object.assign(new Error(`SQL: ${COMMENT}`), {
    sql: `INSERT ${COMMENT}`,
    parameters: [COMMENT],
  });
  return Object.assign(new Sequelize.DatabaseError(parent), {
    cause: `parameters: ${COMMENT}`,
  });
};

describe('feedback router error logging', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (claimFeedbackSurveyCompletion as jest.Mock).mockResolvedValue(claimedAnswers);
    (saveFeedbackSurveyAnswers as jest.Mock).mockResolvedValue([]);
    (currentUserId as jest.Mock).mockResolvedValue(7);
    (userById as jest.Mock).mockResolvedValue({
      id: 7,
      flags: [],
      permissions: [{ regionId: 14, scopeId: SCOPES.ADMIN }],
    });
  });

  afterAll(async () => {
    await db.sequelize.close();
  });

  it('does not store answers when the access check fails', async () => {
    (userById as jest.Mock).mockRejectedValue(new Error('user lookup failed'));

    const res = await request(app).post('/api/feedback/survey').send(submission);

    expect(res.status).toBe(500);
    expect((currentUserId as jest.Mock).mock.calls[0][0].body).toBe('[REDACTED]');
    expect(createRequestError).toHaveBeenCalled();
    expect(storedRequestErrors()).not.toContain(COMMENT);
    expect((createRequestError as jest.Mock).mock.calls[0][0].requestBody).toEqual({
      body: '[REDACTED]',
    });
  });

  it('does not store answers when the transaction fails to start', async () => {
    const transaction = jest
      .spyOn(db.sequelize, 'transaction')
      .mockRejectedValueOnce(new Error('transaction setup failed') as never);

    try {
      const res = await request(app).post('/api/feedback/survey').send(submission);

      expect(res.status).toBe(500);
      expect((currentUserId as jest.Mock).mock.calls[0][0].body).toBe('[REDACTED]');
      expect(createRequestError).toHaveBeenCalled();
      expect(storedRequestErrors()).not.toContain(COMMENT);
      expect(storedRequestErrors()).not.toContain('"responses"');
    } finally {
      transaction.mockRestore();
    }
  });

  it('does not store answers when commit fails after saving', async () => {
    const audit = jest
      .spyOn(auditModelGenerator, 'addAuditTransactionSettings')
      .mockResolvedValueOnce(undefined);
    const transaction = jest.spyOn(db.sequelize, 'transaction').mockImplementationOnce((async (
      _options: unknown,
      callback: (transaction: unknown) => Promise<unknown>
    ) => {
      await callback({ id: 'test-transaction' });
      throw new Error('COMMIT failed');
    }) as never);

    try {
      const res = await request(app).post('/api/feedback/survey').send(submission);

      expect(res.status).toBe(500);
      expect(claimFeedbackSurveyCompletion).toHaveBeenCalledWith(
        expect.objectContaining({ surveyId: 3, responses: submission.responses })
      );
      // Answers are only saved once the completion has committed
      expect(saveFeedbackSurveyAnswers).not.toHaveBeenCalled();
      expect((currentUserId as jest.Mock).mock.calls[1][0].body).toBe('[REDACTED]');
      expect(createRequestError).toHaveBeenCalled();
      expect(storedRequestErrors()).not.toContain(COMMENT);
      expect(storedRequestErrors()).not.toContain('"responses"');
    } finally {
      audit.mockRestore();
      transaction.mockRestore();
    }
  });

  it('redacts answer-bearing errors from transaction and request logs', async () => {
    const audit = jest
      .spyOn(auditModelGenerator, 'addAuditTransactionSettings')
      .mockResolvedValueOnce(undefined);
    const transaction = jest
      .spyOn(db.sequelize, 'transaction')
      .mockImplementationOnce((async (
        _options: unknown,
        callback: (transaction: unknown) => Promise<unknown>
      ) => callback({ id: 'test-transaction' })) as never);
    const log = jest.spyOn(auditLogger, 'error').mockImplementation(() => auditLogger);
    (claimFeedbackSurveyCompletion as jest.Mock).mockRejectedValue(answerBearingError());

    try {
      const res = await request(app).post('/api/feedback/survey').send(submission);

      expect(res.status).toBe(500);
      expect(createRequestError).toHaveBeenCalled();
      expect(storedRequestErrors()).not.toContain(COMMENT);
      expect(log).toHaveBeenCalledTimes(2);
      expect(JSON.stringify(log.mock.calls)).not.toContain(COMMENT);
    } finally {
      audit.mockRestore();
      transaction.mockRestore();
      log.mockRestore();
    }
  });

  it('redacts answer-bearing errors from saving the answers after the commit', async () => {
    const audit = jest
      .spyOn(auditModelGenerator, 'addAuditTransactionSettings')
      .mockResolvedValueOnce(undefined);
    const transaction = jest
      .spyOn(db.sequelize, 'transaction')
      .mockImplementationOnce((async (
        _options: unknown,
        callback: (transaction: unknown) => Promise<unknown>
      ) => callback({ id: 'test-transaction' })) as never);
    const log = jest.spyOn(auditLogger, 'error').mockImplementation(() => auditLogger);
    (saveFeedbackSurveyAnswers as jest.Mock).mockRejectedValue(answerBearingError());

    try {
      const res = await request(app).post('/api/feedback/survey').send(submission);

      expect(res.status).toBe(500);
      expect(createRequestError).toHaveBeenCalled();
      expect(storedRequestErrors()).not.toContain(COMMENT);
      expect(JSON.stringify(log.mock.calls)).not.toContain(COMMENT);
    } finally {
      audit.mockRestore();
      transaction.mockRestore();
      log.mockRestore();
    }
  });

  it('still saves the full submission', async () => {
    const audit = jest
      .spyOn(auditModelGenerator, 'addAuditTransactionSettings')
      .mockResolvedValueOnce(undefined);
    const transaction = jest
      .spyOn(db.sequelize, 'transaction')
      .mockImplementationOnce((async (
        _options: unknown,
        callback: (transaction: unknown) => Promise<unknown>
      ) => callback({ id: 'test-transaction' })) as never);

    try {
      const res = await request(app).post('/api/feedback/survey').send(submission);

      expect(res.status).toBe(201);
      expect(claimFeedbackSurveyCompletion).toHaveBeenCalledWith(
        expect.objectContaining({ surveyId: 3, responses: submission.responses, userId: 7 })
      );
      expect(saveFeedbackSurveyAnswers).toHaveBeenCalledWith(claimedAnswers, 7);
    } finally {
      audit.mockRestore();
      transaction.mockRestore();
    }
  });
});
