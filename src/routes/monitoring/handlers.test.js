import { Stringifier } from 'csv-stringify';
import handleErrors from '../../lib/apiErrorHandler';
import filtersToScopes from '../../scopes';
import { setReadRegions } from '../../services/accessValidation';
import compliantFollowUpReviewsDetails from '../../services/compliantFollowUpReviewsDetails';
import { currentUserId } from '../../services/currentUser';
import {
  classScore,
  getFindingCategories as getFindingCategoriesService,
  monitoringData,
  ttaByCitations,
  ttaByReviews,
} from '../../services/monitoring';
import { monitoringTtaCsvGenerator } from '../../widgets/monitoring/monitoringTta';
import { checkRecipientAccessAndExistence } from '../utils';
import { onlyAllowedKeys } from '../widgets/utils';
import {
  getClassScore,
  getCompliantFollowUpReviewsDetails,
  getFindingCategories,
  getMonitoringData,
  getMonitoringRelatedTtaCsv,
  getTtaByCitation,
  getTtaByReview,
} from './handlers';

jest.mock('../utils');
jest.mock('../../lib/apiErrorHandler');
jest.mock('../../services/monitoring');
jest.mock('../../services/currentUser');
jest.mock('../../services/accessValidation');
jest.mock('../../scopes');
jest.mock('../widgets/utils');
jest.mock('../../widgets/monitoring/monitoringTta');
jest.mock('../../services/compliantFollowUpReviewsDetails', () => jest.fn());

// Mock the Stringifier class from csv-stringify so we can inspect stream interactions
let mockStringifierInstance;
let mockStringifierWriteImplementation;
jest.mock('csv-stringify', () => {
  const MockStringifier = jest.fn().mockImplementation(() => {
    mockStringifierInstance = {
      pipe: jest.fn().mockReturnThis(),
      write: jest.fn((...args) => mockStringifierWriteImplementation?.(...args)),
      end: jest.fn(),
      destroy: jest.fn(),
    };
    return mockStringifierInstance;
  });
  return { Stringifier: MockStringifier };
});

describe('monintoring handlers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    checkRecipientAccessAndExistence.mockResolvedValue(true);
  });

  describe('getMonitoringData', () => {
    let req;
    let res;

    beforeEach(() => {
      req = {
        params: {
          recipientId: '1',
          regionId: '2',
          grantNumber: '01',
        },
      };

      res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
      };
    });

    it('should call checkRecipientAccessAndExistence and monitoringData with correct arguments', async () => {
      await getMonitoringData(req, res);

      expect(checkRecipientAccessAndExistence).toHaveBeenCalledWith(req, res);
      expect(monitoringData).toHaveBeenCalledWith({
        recipientId: 1,
        regionId: 2,
        grantNumber: '01',
      });
    });

    it('should call res.status with 200 and res.json with the data returned by monitoringData', async () => {
      const data = { foo: 'bar' };
      monitoringData.mockResolvedValue(data);

      await getMonitoringData(req, res);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(data);
    });

    it('does not call monitoringData when recipient access fails', async () => {
      checkRecipientAccessAndExistence.mockResolvedValue(false);

      await getMonitoringData(req, res);

      expect(monitoringData).not.toHaveBeenCalled();
      expect(res.status).not.toHaveBeenCalled();
      expect(res.json).not.toHaveBeenCalled();
    });

    it('should call handleErrors if an error is thrown', async () => {
      const error = new Error('Test error');
      monitoringData.mockRejectedValue(error);

      await getMonitoringData(req, res);

      expect(handleErrors).toHaveBeenCalledWith(req, res, error, {
        namespace: 'SERVICE:MONITORING',
      });
    });
  });

  describe('getTtaByReview', () => {
    let req;
    let res;

    beforeEach(() => {
      req = {
        params: {
          recipientId: '1',
          regionId: '2',
        },
      };

      res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
      };
    });

    it('should call checkRecipientAccessAndExistence and classScore with correct arguments', async () => {
      await getTtaByReview(req, res);

      expect(checkRecipientAccessAndExistence).toHaveBeenCalledWith(req, res);
      expect(ttaByReviews).toHaveBeenCalledWith(1, 2);
    });

    it('should call res.status with 200 and res.json with the data returned by classScore', async () => {
      const data = { foo: 'bar' };
      ttaByReviews.mockResolvedValue(data);

      await getTtaByReview(req, res);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(data);
    });

    it('does not call ttaByReviews when recipient access fails', async () => {
      checkRecipientAccessAndExistence.mockResolvedValue(false);

      await getTtaByReview(req, res);

      expect(ttaByReviews).not.toHaveBeenCalled();
      expect(res.status).not.toHaveBeenCalled();
      expect(res.json).not.toHaveBeenCalled();
    });

    it('should call handleErrors if an error is thrown', async () => {
      const error = new Error('Test error');
      ttaByReviews.mockRejectedValue(error);

      await getTtaByReview(req, res);

      expect(handleErrors).toHaveBeenCalledWith(req, res, error, {
        namespace: 'SERVICE:MONITORING',
      });
    });
  });

  describe('getTtaByCitation', () => {
    let req;
    let res;

    beforeEach(() => {
      req = {
        params: {
          recipientId: '1',
          regionId: '2',
        },
      };

      res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
      };
    });

    it('should call checkRecipientAccessAndExistence and classScore with correct arguments', async () => {
      await getTtaByCitation(req, res);

      expect(checkRecipientAccessAndExistence).toHaveBeenCalledWith(req, res);
      expect(ttaByCitations).toHaveBeenCalledWith(1, 2);
    });

    it('should call res.status with 200 and res.json with the data returned by classScore', async () => {
      const data = { foo: 'bar' };
      ttaByCitations.mockResolvedValue(data);

      await getTtaByCitation(req, res);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(data);
    });

    it('does not call ttaByCitations when recipient access fails', async () => {
      checkRecipientAccessAndExistence.mockResolvedValue(false);

      await getTtaByCitation(req, res);

      expect(ttaByCitations).not.toHaveBeenCalled();
      expect(res.status).not.toHaveBeenCalled();
      expect(res.json).not.toHaveBeenCalled();
    });

    it('should call handleErrors if an error is thrown', async () => {
      const error = new Error('Test error');
      ttaByCitations.mockRejectedValue(error);

      await getTtaByCitation(req, res);

      expect(handleErrors).toHaveBeenCalledWith(req, res, error, {
        namespace: 'SERVICE:MONITORING',
      });
    });
  });
  describe('getClassScore', () => {
    let req;
    let res;

    beforeEach(() => {
      req = {
        params: {
          recipientId: '1',
          regionId: '2',
          grantNumber: '01',
        },
      };

      res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
      };
    });

    it('should call checkRecipientAccessAndExistence and classScore with correct arguments', async () => {
      await getClassScore(req, res);

      expect(checkRecipientAccessAndExistence).toHaveBeenCalledWith(req, res);
      expect(classScore).toHaveBeenCalledWith({ recipientId: 1, regionId: 2, grantNumber: '01' });
    });

    it('should call res.status with 200 and res.json with the data returned by classScore', async () => {
      const data = { foo: 'bar' };
      classScore.mockResolvedValue(data);

      await getClassScore(req, res);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(data);
    });

    it('does not call classScore when recipient access fails', async () => {
      checkRecipientAccessAndExistence.mockResolvedValue(false);

      await getClassScore(req, res);

      expect(classScore).not.toHaveBeenCalled();
      expect(res.status).not.toHaveBeenCalled();
      expect(res.json).not.toHaveBeenCalled();
    });

    it('should call handleErrors if an error is thrown', async () => {
      const error = new Error('Test error');
      classScore.mockRejectedValue(error);

      await getClassScore(req, res);

      expect(handleErrors).toHaveBeenCalledWith(req, res, error, {
        namespace: 'SERVICE:MONITORING',
      });
    });
  });

  describe('getMonitoringRelatedTtaCsv', () => {
    let req;
    let res;

    // Helper to make monitoringTtaCsvGenerator yield a specific set of rows
    const mockGeneratorRows = (rows) => {
      monitoringTtaCsvGenerator.mockImplementation(async function* () {
        for (const row of rows) {
          yield row;
        }
      });
    };

    beforeEach(() => {
      jest.clearAllMocks();

      req = {
        query: { region: '1' },
      };

      res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
        attachment: jest.fn(),
        headersSent: false,
      };

      currentUserId.mockResolvedValue(42);
      setReadRegions.mockResolvedValue({ region: '1' });
      filtersToScopes.mockResolvedValue({ grant: {} });
      onlyAllowedKeys.mockReturnValue({ region: '1' });
      mockGeneratorRows([]);
    });

    it('calls the dependency chain correctly', async () => {
      const userId = 42;
      const query = { region: '1' };
      const scopes = { grant: {} };
      const filteredQuery = { region: '1' };

      currentUserId.mockResolvedValue(userId);
      setReadRegions.mockResolvedValue(query);
      filtersToScopes.mockResolvedValue(scopes);
      onlyAllowedKeys.mockReturnValue(filteredQuery);

      await getMonitoringRelatedTtaCsv(req, res);

      expect(currentUserId).toHaveBeenCalledWith(req, res);
      expect(setReadRegions).toHaveBeenCalledWith(req.query, userId);
      expect(filtersToScopes).toHaveBeenCalledWith(query, { grant: { subset: true }, userId });
      expect(onlyAllowedKeys).toHaveBeenCalledWith(query);
      expect(monitoringTtaCsvGenerator).toHaveBeenCalledWith(scopes, filteredQuery);
    });

    it('sets attachment header and pipes stringifier to res', async () => {
      await getMonitoringRelatedTtaCsv(req, res);

      expect(res.attachment).toHaveBeenCalledWith('monitoring-related-tta.csv');
      expect(mockStringifierInstance.pipe).toHaveBeenCalledWith(res);
      expect(mockStringifierInstance.end).toHaveBeenCalled();
    });

    it('configures CSV columns with Review name after Citation number', async () => {
      await getMonitoringRelatedTtaCsv(req, res);

      const { columns } = Stringifier.mock.calls[Stringifier.mock.calls.length - 1][0];
      expect(columns.map(({ header }) => header)).toEqual([
        'Recipient Name',
        'Citation number',
        'Review name',
        'Current status',
        'Finding type',
        'Finding category',
        'Grants cited',
        'Last TTA',
      ]);
      expect(columns.find(({ header }) => header === 'Review name').key).toBe('reviewNames');
    });

    it('writes each yielded row to the stringifier', async () => {
      const rows = [
        {
          recipientName: 'Test Recipient',
          citation: '1302.12',
          reviewNames: 'Review A\nReview B',
          status: 'Active',
          findingType: 'Deficiency',
          category: 'Health',
          grantNumbers: '01CH123456',
          lastTTADate: '2024-01-01',
        },
      ];
      mockGeneratorRows(rows);

      await getMonitoringRelatedTtaCsv(req, res);

      expect(mockStringifierInstance.write).toHaveBeenCalledWith(rows[0]);
      expect(mockStringifierInstance.end).toHaveBeenCalled();
    });

    it('sanitizes spreadsheet formulas in yielded CSV rows', async () => {
      const rows = [
        {
          recipientName: '=Test Recipient',
          citation: '+1302.12',
          reviewNames: '=Review A',
          status: 'Active',
          findingType: 'Deficiency',
          category: '@Health',
          grantNumbers: '\n-01CH123456',
          lastTTADate: '2024-01-01',
        },
      ];
      mockGeneratorRows(rows);

      await getMonitoringRelatedTtaCsv(req, res);

      expect(mockStringifierInstance.write).toHaveBeenCalledWith({
        recipientName: "'=Test Recipient",
        citation: "'+1302.12",
        reviewNames: "'=Review A",
        status: 'Active',
        findingType: 'Deficiency',
        category: "'@Health",
        grantNumbers: "'\n-01CH123456",
        lastTTADate: '2024-01-01',
      });
      expect(mockStringifierInstance.end).toHaveBeenCalled();
    });

    it('calls handleErrors if setup (pre-stream) throws', async () => {
      const error = new Error('scope error');
      filtersToScopes.mockRejectedValue(error);

      await getMonitoringRelatedTtaCsv(req, res);

      expect(handleErrors).toHaveBeenCalledWith(req, res, error, {
        namespace: 'SERVICE:MONITORING',
      });
    });

    it('destroys the stringifier and calls handleErrors if the generator throws before headers sent', async () => {
      const error = new Error('DB error');
      monitoringTtaCsvGenerator.mockImplementation(async function* () {
        yield;
        throw error;
      });

      await getMonitoringRelatedTtaCsv(req, res);

      expect(mockStringifierInstance.destroy).toHaveBeenCalledWith(error);
      expect(handleErrors).toHaveBeenCalledWith(req, res, error, {
        namespace: 'SERVICE:MONITORING',
      });
    });

    it('destroys the stringifier but does not call handleErrors if headers already sent', async () => {
      const error = new Error('mid-stream DB error');
      monitoringTtaCsvGenerator.mockImplementation(async function* () {
        yield;
        throw error;
      });
      res.headersSent = true;

      await getMonitoringRelatedTtaCsv(req, res);

      expect(mockStringifierInstance.destroy).toHaveBeenCalledWith(error);
      expect(handleErrors).not.toHaveBeenCalled();
    });
  });

  describe('getCompliantFollowUpReviewsDetails', () => {
    let req;
    let res;

    beforeEach(() => {
      req = {
        query: { 'region.in': ['1'] },
      };

      res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
        attachment: jest.fn(),
        headersSent: false,
      };

      mockStringifierWriteImplementation = undefined;
      currentUserId.mockResolvedValue(42);
      setReadRegions.mockResolvedValue({ 'region.in': ['1'] });
      onlyAllowedKeys.mockReturnValue({ 'region.in': ['1'] });
      filtersToScopes.mockResolvedValue({ deliveredReview: [], grantCitation: [] });
      compliantFollowUpReviewsDetails.mockResolvedValue([]);
    });

    it('filters query context and returns compliant follow-up details', async () => {
      const details = [
        {
          reviewId: 9123,
          reviewName: 'Compliant Follow-Up Review',
          recipientName: 'Recipient A',
          grantsOnReview: ['01CH12345'],
          citationNumbers: ['1302.12(d)(1)'],
          hasTta: true,
          lastTtaDate: '2025-03-01',
          associatedActivityReports: [456],
          compliantFollowUpReviewReceivedDate: '2025-02-15',
          initialReviews: [
            {
              reviewId: 789,
              reviewName: 'Initial Review',
              reviewReceivedDate: '2024-11-10',
            },
          ],
        },
      ];

      compliantFollowUpReviewsDetails.mockResolvedValue(details);

      await getCompliantFollowUpReviewsDetails(req, res);

      expect(currentUserId).toHaveBeenCalledWith(req, res);
      expect(setReadRegions).toHaveBeenCalledWith(req.query, 42);
      expect(onlyAllowedKeys).toHaveBeenCalledWith({ 'region.in': ['1'] });
      expect(filtersToScopes).toHaveBeenCalledWith(
        { 'region.in': ['1'] },
        {
          grant: { subset: true },
          userId: 42,
        }
      );
      expect(compliantFollowUpReviewsDetails).toHaveBeenCalledWith({
        deliveredReview: [],
        grantCitation: [],
      });
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(details);
    });

    it('returns CSV attachment when format=csv is requested', async () => {
      req.query = { 'region.in': ['1'], format: 'csv' };
      const details = [
        {
          reviewId: 9123,
          reviewName: 'Compliant Follow-Up Review',
          recipientName: 'Recipient A',
          regionId: 1,
          grantsOnReview: ['01CH12345'],
          citationNumbers: ['1302.12(d)(1)'],
          hasTta: true,
          lastTtaDate: '2025-03-01',
          associatedActivityReports: [
            456,
            'AR-457',
            'R02-AR-458',
            { id: 459, regionId: 4 },
            { id: 460, regionId: 4, displayId: 'LEGACY-AR-460' },
          ],
          compliantFollowUpReviewReceivedDate: '2025-02-15',
          initialReviews: [
            {
              reviewId: 789,
              reviewName: 'Initial Review',
              reviewReceivedDate: '2024-11-10',
            },
            {
              reviewId: 790,
              reviewName: 'Second Initial Review',
              reviewReceivedDate: '2024-12-01',
            },
          ],
        },
      ];
      compliantFollowUpReviewsDetails.mockResolvedValue(details);

      await getCompliantFollowUpReviewsDetails(req, res);

      expect(res.attachment).toHaveBeenCalledWith('compliant-follow-up-reviews.csv');
      expect(mockStringifierInstance.pipe).toHaveBeenCalledWith(res);
      expect(mockStringifierInstance.write).toHaveBeenCalledWith({
        compliantFollowUpReview: 'Compliant Follow-Up Review',
        recipient: 'Recipient A',
        grantsOnReview: '01CH12345',
        citationNumber: '1302.12(d)(1)',
        hadTta: 'Yes',
        lastTta: '03/01/2025',
        activityReports: 'R01-AR-456\nR01-AR-457\nR02-AR-458\nR04-AR-459\nLEGACY-AR-460',
        compliantFollowUpReviewReceivedDate: '02/15/2025',
        initialReviewReceivedDate: '11/10/2024\n12/01/2024',
        initialReview: 'Initial Review\nSecond Initial Review',
      });
      expect(mockStringifierInstance.end).toHaveBeenCalled();
      expect(res.status).not.toHaveBeenCalled();
      expect(res.json).not.toHaveBeenCalled();
    });

    it('does not use initial review IDs as CSV display fallbacks', async () => {
      req.query = { 'region.in': ['1'], format: 'csv' };
      compliantFollowUpReviewsDetails.mockResolvedValue([
        {
          reviewId: 9123,
          reviewName: 'Compliant Follow-Up Review',
          recipientName: 'Recipient A',
          regionId: 1,
          grantsOnReview: ['01CH12345'],
          citationNumbers: ['1302.12(d)(1)'],
          hasTta: false,
          associatedActivityReports: [],
          initialReviews: [
            {
              reviewId: 789,
              reviewName: null,
              reviewReceivedDate: '2024-11-10',
            },
          ],
        },
      ]);

      await getCompliantFollowUpReviewsDetails(req, res);

      expect(mockStringifierInstance.write).toHaveBeenCalledWith(
        expect.objectContaining({
          initialReviewReceivedDate: '11/10/2024',
          initialReview: '',
        })
      );
    });

    it('sanitizes spreadsheet formulas in CSV cells', async () => {
      req.query = { 'region.in': ['1'], format: 'csv' };
      compliantFollowUpReviewsDetails.mockResolvedValue([
        {
          reviewId: 9123,
          reviewName: '=Compliant Follow-Up Review',
          recipientName: '+Recipient A',
          regionId: 1,
          grantsOnReview: ['-01CH12345'],
          citationNumbers: ['@1302.12(d)(1)'],
          hasTta: true,
          lastTtaDate: '2025-03-01',
          associatedActivityReports: [456],
          compliantFollowUpReviewReceivedDate: '2025-02-15',
          initialReviews: [
            {
              reviewId: 789,
              reviewName: '\n=Initial Review',
              reviewReceivedDate: '2024-11-10',
            },
          ],
        },
      ]);

      await getCompliantFollowUpReviewsDetails(req, res);

      expect(mockStringifierInstance.write).toHaveBeenCalledWith(
        expect.objectContaining({
          compliantFollowUpReview: "'=Compliant Follow-Up Review",
          recipient: "'+Recipient A",
          grantsOnReview: "'-01CH12345",
          citationNumber: "'@1302.12(d)(1)",
          initialReview: "'\n=Initial Review",
        })
      );
    });

    it('destroys the CSV stream and handles errors when CSV writing fails', async () => {
      req.query = { 'region.in': ['1'], format: 'csv' };
      const error = new Error('csv write failed');
      compliantFollowUpReviewsDetails.mockResolvedValue([
        {
          reviewId: 9123,
          reviewName: 'Compliant Follow-Up Review',
        },
      ]);
      mockStringifierWriteImplementation = () => {
        throw error;
      };

      await getCompliantFollowUpReviewsDetails(req, res);

      expect(mockStringifierInstance.destroy).toHaveBeenCalledWith(error);
      expect(mockStringifierInstance.end).not.toHaveBeenCalled();
      expect(handleErrors).toHaveBeenCalledWith(req, res, error, {
        namespace: 'SERVICE:MONITORING',
      });
    });

    it('calls handleErrors if the details service fails', async () => {
      const error = new Error('boom');
      compliantFollowUpReviewsDetails.mockRejectedValue(error);

      await getCompliantFollowUpReviewsDetails(req, res);

      expect(handleErrors).toHaveBeenCalledWith(req, res, error, {
        namespace: 'SERVICE:MONITORING',
      });
    });
  });

  describe('getFindingCategories', () => {
    let req;
    let res;

    beforeEach(() => {
      req = {};
      res = {
        json: jest.fn(),
      };
      getFindingCategoriesService.mockReset();
      handleErrors.mockReset();
    });

    it('returns finding categories as JSON', async () => {
      const categories = [{ name: 'Health' }, { name: 'Safety' }];
      getFindingCategoriesService.mockResolvedValue(categories);

      await getFindingCategories(req, res);

      expect(getFindingCategoriesService).toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith(categories);
    });

    it('passes errors to handleErrors', async () => {
      const error = new Error('service failure');
      getFindingCategoriesService.mockRejectedValue(error);

      await getFindingCategories(req, res);

      expect(handleErrors).toHaveBeenCalledWith(req, res, error, {
        namespace: 'SERVICE:MONITORING',
      });
    });
  });
});
