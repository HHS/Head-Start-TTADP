import express from 'express';
import request from 'supertest';
import { createOrUpdate, lockActivityReport } from '../services/activityReports';
import { collabReportById, createOrUpdateReport } from '../services/collabReports';
import { currentUserId } from '../services/currentUser';
import activityReportsRouter from './activityReports';
import collabReportsRouter from './collaborationReports';

// Runs the real routers behind express.json(), as app.js does, so a request with
// no body arrives as {} rather than undefined.
jest.mock('./transactionWrapper', () =>
  jest.fn(
    (handler) =>
      async function wrapper(req, res, next) {
        return handler(req, res, next);
      }
  )
);
// Bypass the hand-written __mocks__ file, whose functions aren't jest mocks
jest.mock('../services/activityReports', () =>
  jest.createMockFromModule('../services/activityReports')
);
jest.mock('../services/collabReports');
jest.mock('../services/currentUser');

const app = express();
app.use(express.json());
app.use('/api/activity-reports', activityReportsRouter);
app.use('/api/collaboration-reports', collabReportsRouter);

describe('report create and save request bodies', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (currentUserId as jest.Mock).mockResolvedValue(1);
  });

  describe.each([
    ['PUT', '/api/activity-reports/1'],
    ['POST', '/api/activity-reports'],
    ['PUT', '/api/collaboration-reports/1'],
    ['POST', '/api/collaboration-reports'],
  ])('%s %s', (method, url) => {
    const send = () => (method === 'PUT' ? request(app).put(url) : request(app).post(url));

    it('rejects a request with no body without touching the report', async () => {
      const response = await send();

      expect(response.status).toBe(400);
      expect(currentUserId).not.toHaveBeenCalled();
      expect(lockActivityReport).not.toHaveBeenCalled();
      expect(collabReportById).not.toHaveBeenCalled();
      expect(createOrUpdate).not.toHaveBeenCalled();
      expect(createOrUpdateReport).not.toHaveBeenCalled();
    });

    it('rejects an empty JSON object', async () => {
      const response = await send().send({});

      expect(response.status).toBe(400);
      expect(createOrUpdate).not.toHaveBeenCalled();
      expect(createOrUpdateReport).not.toHaveBeenCalled();
    });

    it('lets a request with a body past the body check', async () => {
      await send().send({ name: 'Report', context: 'context' });

      expect(currentUserId).toHaveBeenCalled();
    });
  });
});
