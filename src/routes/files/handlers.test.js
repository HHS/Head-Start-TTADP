import { REPORT_STATUSES } from '@ttahub/common';
import { FILE_STATUSES } from '../../constants';
import { generateRedisConfig } from '../../lib/queue';
// import app from '../../app';
import { uploadFile } from '../../lib/s3';
import db, {
  ActivityReport,
  ActivityReportFile,
  ActivityReportObjective,
  ActivityReportObjectiveFile,
  File,
  Goal,
  Grant,
  Objective,
  Recipient,
  User,
} from '../../models';
import ActivityReportPolicy from '../../policies/activityReport';
import { validateUserAuthForAdmin } from '../../services/accessValidation';
import * as Files from '../../services/files';
import * as s3Queue from '../../services/s3Queue';
import addToScanQueue from '../../services/scanQueue';

jest.mock('../../middleware/sessionMiddleware', () => ({
  __esModule: true,
  default: (_req, _res, next) => next(),
}));

jest.mock('../../lib/redisClient', () => ({
  __esModule: true,
  getRedis: jest.fn(() => ({
    on: jest.fn(),
    quit: jest.fn(),
  })),
}));

jest.mock('../../middleware/authMiddleware', () => ({
  __esModule: true,
  default: (_req, _res, next) => next(),
  login: jest.fn(),
  getAccessToken: jest.fn(),
  getUserInfo: jest.fn(),
  logoutOidc: jest.fn(),
}));

jest.mock('../../middleware/jwkKeyManager', () => ({
  __esModule: true,
  getPrivateJwk: jest.fn().mockResolvedValue({
    kty: 'RSA',
    kid: 'test',
    n: 'test',
    e: 'AQAB',
  }),
}));

jest.mock('axios');
jest.mock('smartsheet');

/* eslint-disable global-require */
const app = require('../../app').default || require('../../app');

jest.mock('../../services/scanQueue', () => jest.fn());
jest.mock('bull');
jest.mock('../../policies/activityReport');
jest.mock('../../policies/user');
jest.mock('../../policies/objective');
jest.mock('../../services/accessValidation', () => ({
  validateUserAuthForAdmin: jest.fn().mockResolvedValue(false),
  validateUserAuthForAccess: jest.fn().mockResolvedValue(true),
}));
jest.mock('axios');
jest.mock('smartsheet');

const request = require('supertest');

const ORIGINAL_ENV = process.env;

jest.mock('../../lib/s3');
jest.mock('../../lib/queue');
jest.mock('../../services/s3Queue');
jest.mock('file-type');

// Waits until mockFn has been called `count` times, then for that call's async work to settle,
// so assertions don't race the database writes it makes.
const waitForCalls = async (mockFn, count, timeoutMs = 2000) => {
  const start = Date.now();
  while (mockFn.mock.calls.length < count && Date.now() - start < timeoutMs) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => {
      setTimeout(resolve, 10);
    });
  }
  const result = mockFn.mock.results[count - 1];
  if (result?.type === 'return') {
    await result.value;
  }
};

const waitForFileStatus = async (fileId, status, timeoutMs = 2000) => {
  const start = Date.now();
  let file = await File.findByPk(fileId);
  while (file?.status !== status && Date.now() - start < timeoutMs) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => {
      setTimeout(resolve, 10);
    });
    // eslint-disable-next-line no-await-in-loop
    file = await File.findByPk(fileId);
  }
  return file;
};

const mockUser = {
  id: 2046,
  hsesUserId: '2046',
  hsesUsername: '2046',
  homeRegionId: 1,
  lastLogin: new Date(),
};

const mockSession = jest.fn();
mockSession.userId = mockUser.id;

jest.spyOn(s3Queue, 'addDeleteFileToQueue').mockImplementation(() => jest.fn());

const reportObject = {
  activityRecipientType: 'recipient',
  submissionStatus: REPORT_STATUSES.DRAFT,
  userId: mockUser.id,
  lastUpdatedById: mockUser.id,
  resourcesUsed: 'test',
  regionId: 1,
  version: 2,
};

const mockGrant = {
  id: 43259435,
  number: '99CH3499',
  regionId: 2,
  status: 'Active',
  startDate: new Date('2022-07-19T15:13:00.000Z'),
  endDate: new Date('2022-07-19T15:13:00.000Z'),
  cdi: false,
  grantSpecialistName: null,
  grantSpecialistEmail: null,
  stateCode: 'NY',
  anualFundingMonth: 'October',
};

const goalObject = { name: 'sample goal for obj file' };
const objectiveObject = { title: 'sample obj for files' };

const mockRecipient = {
  id: 654925,
  name: 'Sample Obj File Recipient',
  recipientType: 'Community Action Agency (CAA)',
};

describe('File Upload', () => {
  let user;
  let report;
  let goal;
  let objective;
  let secondTestObjective;
  let grant;
  let recipient;

  beforeAll(async () => {
    user = await User.create(mockUser);
    report = await ActivityReport.create(reportObject);
    recipient = await Recipient.create({ ...mockRecipient });
    grant = await Grant.create({ ...mockGrant, recipientId: recipient.id });
    goal = await Goal.create({ ...goalObject, grantId: grant.id });
    objective = await Objective.create(objectiveObject);
    secondTestObjective = await Objective.create({ title: 'objective for lonely file test' });

    process.env.NODE_ENV = 'test';
    process.env.BYPASS_AUTH = 'true';
    process.env.CURRENT_USER_ID = '2046';

    generateRedisConfig.mockReturnValue({
      uri: 'redis://localhost:6379',
      tlsEnabled: false,
    });
  });
  afterAll(async () => {
    const files = await File.findAll({
      attributes: ['id'],
      include: [
        {
          model: ActivityReportFile,
          as: 'reportFiles',
          required: true,
          where: { activityReportId: report.dataValues.id },
        },
      ],
    });
    // also cleanup any leftovers, like from the lonely file test
    const testFiles = await File.findAll({
      attributes: ['id'],
      where: { originalFileName: 'testfile.pdf' },
    });
    const fileIds = [...new Set([...files, ...testFiles].map((file) => file.id))];
    await ActivityReportFile.destroy({ where: { fileId: fileIds } });
    await File.destroy({ where: { id: fileIds } });

    await ActivityReport.destroy({ where: { id: report.dataValues.id } });
    await Objective.destroy({
      where: {
        id: [objective.dataValues.id, secondTestObjective.dataValues.id],
      },
      force: true,
    });
    await Goal.destroy({ where: { id: goal.id }, force: true });
    await Grant.destroy({ where: { id: grant.id }, individualHooks: true });
    await Recipient.destroy({ where: { id: recipient.id } });
    await User.destroy({ where: { id: user.id } });
    process.env = ORIGINAL_ENV; // restore original env
    jest.clearAllMocks();
    await db.sequelize.close();
  });
  beforeEach(() => {
    jest.clearAllMocks();
    // Restore default file-type implementation so existing tests work
    const { fileTypeFromFile } = require('file-type');
    fileTypeFromFile.mockImplementation(jest.requireActual('file-type').fileTypeFromFile);
  });

  describe('File Upload Handlers error handling', () => {
    it('tests a file upload without a report id', async () => {
      ActivityReportPolicy.mockImplementation(() => ({
        canUpdate: () => true,
        reportHasEditableStatus: () => true,
      }));
      await request(app)
        .post('/api/files')
        .attach('file', `${__dirname}/testfiles/testfile.pdf`)
        .expect(400, {
          error:
            'an id of either reportId, reportObjectiveId, objectiveId, objectiveTempleteId, communicationLogId, sessionId, or sessionAttachmentId is required',
        });
      expect(uploadFile).not.toHaveBeenCalled();
    });
    it('tests a file upload without a file', async () => {
      ActivityReportPolicy.mockImplementation(() => ({
        canUpdate: () => true,
        reportHasEditableStatus: () => true,
      }));
      await request(app)
        .post('/api/files')
        .field('reportId', report.dataValues.id)
        .expect(400, { error: 'file required' });
      expect(uploadFile).not.toHaveBeenCalled();
    });
    it('tests an unauthorized upload', async () => {
      validateUserAuthForAdmin.mockResolvedValue(false);
      ActivityReportPolicy.mockImplementation(() => ({
        canUpdate: () => false,
        reportHasEditableStatus: () => true,
      }));
      await request(app)
        .post('/api/files')
        .field('reportId', report.dataValues.id)
        .attach('file', `${__dirname}/testfiles/testfile.pdf`)
        .expect(401)
        .then(() => expect(uploadFile).not.toHaveBeenCalled());
    });

    it('tests an incorrect file type', async () => {
      ActivityReportPolicy.mockImplementation(() => ({
        canUpdate: () => true,
        reportHasEditableStatus: () => true,
      }));
      uploadFile.mockResolvedValue({ key: 'key' });
      await request(app)
        .post('/api/files')
        .field('reportId', report.dataValues.id)
        .attach('file', `${__dirname}/testfiles/test.log`)
        .expect(400)
        .then((res) => {
          expect(res.text).toBe('{"error":"Could not determine file type"}');
        });
    });
    it('tests a queuing failure', async () => {
      addToScanQueue.mockImplementation(() => {
        throw new Error('Scanning failed (mock error)');
      });
      ActivityReportPolicy.mockImplementation(() => ({
        canUpdate: () => true,
        reportHasEditableStatus: () => true,
      }));
      uploadFile.mockResolvedValue({ key: 'key' });

      const res = await request(app)
        .post('/api/files')
        .field('reportId', report.dataValues.id)
        .attach('file', `${__dirname}/testfiles/testfile.pdf`)
        .expect(200);

      const [{ id: fileId }] = res.body;
      // queueing happens after the response is sent
      const file = await waitForFileStatus(fileId, FILE_STATUSES.QUEUEING_FAILED);
      expect(uploadFile).toHaveBeenCalled();
      expect(addToScanQueue).toHaveBeenCalled();
      expect(file.status).toBe(FILE_STATUSES.QUEUEING_FAILED);
    });
    it('only queues the scan once the file record is committed', async () => {
      let fileAtQueueTime;
      addToScanQueue.mockImplementation(async ({ key }) => {
        // Read on a separate connection, as the scan worker would
        fileAtQueueTime = await File.findOne({ where: { key }, transaction: null });
      });
      ActivityReportPolicy.mockImplementation(() => ({
        canUpdate: () => true,
        reportHasEditableStatus: () => true,
      }));
      uploadFile.mockResolvedValue({ key: 'key' });

      await request(app)
        .post('/api/files')
        .field('reportId', report.dataValues.id)
        .attach('file', `${__dirname}/testfiles/testfile.pdf`)
        .expect(200);

      await waitForCalls(addToScanQueue, 1);
      expect(fileAtQueueTime).not.toBeNull();
      expect(fileAtQueueTime.status).toBe(FILE_STATUSES.QUEUED);
    });
    it('tests an upload failure', async () => {
      const updateStatus = jest.spyOn(Files, 'updateStatus');
      uploadFile.mockImplementation(() => {
        throw new Error('Warning! Failed to Upload! System terminating!');
      });
      ActivityReportPolicy.mockImplementation(() => ({
        canUpdate: () => true,
        reportHasEditableStatus: () => true,
      }));
      await request(app)
        .post('/api/files')
        .field('reportId', report.dataValues.id)
        .attach('file', `${__dirname}/testfiles/testfile.pdf`)
        .expect(500)
        .then(() => {
          expect(uploadFile).toHaveBeenCalled();
          expect(updateStatus).toHaveBeenCalledWith(
            expect.any(Number),
            FILE_STATUSES.UPLOAD_FAILED
          );
        });
    });
  });

  it('uses the objective link an overlapping save created first', async () => {
    addToScanQueue.mockResolvedValue();
    ActivityReportPolicy.mockImplementation(() => ({ canUpdate: () => true }));
    uploadFile.mockResolvedValue({ key: 'key' });
    const link = { activityReportId: report.id, objectiveId: objective.id };
    const existing = await ActivityReportObjective.create(link);
    // The other save's link isn't visible yet when the upload looks for it.
    const findOne = jest.spyOn(ActivityReportObjective, 'findOne').mockResolvedValueOnce(null);

    try {
      const res = await request(app)
        .post('/api/files')
        .field('reportId', report.id)
        .field('objectiveIds', JSON.stringify([objective.id]))
        .attach('file', `${__dirname}/testfiles/testfile.pdf`)
        .expect(200);
      // the upload transaction commits after the response
      await waitForCalls(addToScanQueue, 1);

      expect(await ActivityReportObjective.count({ where: link })).toBe(1);
      const files = await ActivityReportObjectiveFile.findAll({
        where: { activityReportObjectiveId: existing.id },
      });
      expect(files.map(({ fileId }) => fileId)).toEqual([res.body[0].id]);
    } finally {
      findOne.mockRestore();
      await ActivityReportObjectiveFile.destroy({
        where: { activityReportObjectiveId: existing.id },
      });
      await ActivityReportObjective.destroy({ where: { id: existing.id } });
    }
  });

  describe('File extension handling in S3 key generation', () => {
    it('should generate filenames with proper dot separator for file-type library extensions (without dot)', async () => {
      const { fileTypeFromFile } = require('file-type');
      // Mock fileTypeFromFile to return extension without dot (as the real library does)
      fileTypeFromFile.mockResolvedValue({ ext: 'pdf', mime: 'application/pdf' });

      ActivityReportPolicy.mockImplementation(() => ({
        canUpdate: () => true,
        reportHasEditableStatus: () => true,
      }));

      uploadFile.mockResolvedValue({
        Key: expect.stringMatching(/^[a-f0-9-]{36}\.(pdf|txt|csv)$/),
      });

      await request(app)
        .post('/api/files')
        .field('reportId', report.dataValues.id)
        .attach('file', `${__dirname}/testfiles/testfile.pdf`)
        .expect(200)
        .then((res) => {
          const uploadedFile = JSON.parse(res.text)[0];
          // Verify the key has proper dot separator (uuid.ext format)
          // This tests that extensions without dots from file-type library get the dot added
          const keyMatch = uploadedFile.key.match(/^[a-f0-9-]{36}\.pdf$/);
          expect(keyMatch).not.toBeNull();
        });
      // the upload transaction commits after the response; wait for it before cleanup
      await waitForCalls(addToScanQueue, 1);
    });

    it('should generate filenames with proper dot separator for altFileTypes extensions (with dot)', async () => {
      const { fileTypeFromFile } = require('file-type');
      // Mock fileTypeFromFile to return undefined so altFileTypes fallback is used
      fileTypeFromFile.mockResolvedValue(undefined);

      ActivityReportPolicy.mockImplementation(() => ({
        canUpdate: () => true,
        reportHasEditableStatus: () => true,
      }));

      uploadFile.mockResolvedValue({
        Key: expect.stringMatching(/^[a-f0-9-]{36}\.(txt|csv)$/),
      });

      // Test with a .txt file which is in altFileTypes
      // fileTypeFromFile returns undefined, so determineFileTypeFromPath falls back to altFileTypes
      await request(app)
        .post('/api/files')
        .field('reportId', report.dataValues.id)
        .attach('file', `${__dirname}/testfiles/test.txt`)
        .expect(200)
        .then((res) => {
          const uploadedFile = JSON.parse(res.text)[0];
          // Verify the key has proper dot separator, not double dots
          const keyMatch = uploadedFile.key.match(/^[a-f0-9-]{36}\.txt$/);
          expect(keyMatch).not.toBeNull();
          expect(uploadedFile.key).not.toContain('..');
        });
      // the upload transaction commits after the response; wait for it before cleanup
      await waitForCalls(addToScanQueue, 1);
    });

    it('should not create malformed S3 keys without dot separator', async () => {
      const { fileTypeFromFile } = require('file-type');
      // This mimics the real file-type library behavior: extension without dot
      fileTypeFromFile.mockResolvedValue({ ext: 'pdf', mime: 'application/pdf' });

      ActivityReportPolicy.mockImplementation(() => ({
        canUpdate: () => true,
        reportHasEditableStatus: () => true,
      }));

      uploadFile.mockResolvedValue({
        Key: expect.not.stringMatching(/[a-f0-9-]{36}[a-z]+$/),
      });

      await request(app)
        .post('/api/files')
        .field('reportId', report.dataValues.id)
        .attach('file', `${__dirname}/testfiles/testfile.pdf`)
        .expect(200)
        .then((res) => {
          const uploadedFile = JSON.parse(res.text)[0];
          // Regression test: Verify key does NOT match pattern without dot (the original bug)
          // Before the fix, this would be "uuid pdf" (missing dot)
          const malformedMatch = uploadedFile.key.match(/[a-f0-9-]{36}pdf$/);
          expect(malformedMatch).toBeNull();
          // Verify correct format is used
          expect(uploadedFile.key).toMatch(/[a-f0-9-]{36}\.pdf$/);
        });
      // the upload transaction commits after the response; wait for it before cleanup
      await waitForCalls(addToScanQueue, 1);
    });
  });
});
