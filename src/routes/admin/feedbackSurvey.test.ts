import handleErrors from '../../lib/apiErrorHandler';
import {
  getFeedbackSurveySummary,
  getFeedbackSurveys,
  getFeedbackSurveysCsv,
} from '../../services/feedbackSurvey';
import { feedbackSurveySummary, listFeedbackSurveys } from './feedbackSurvey';

jest.mock('../../lib/apiErrorHandler');
jest.mock('../../services/feedbackSurvey', () => ({
  getFeedbackSurveys: jest.fn(),
  getFeedbackSurveySummary: jest.fn(),
  getFeedbackSurveysCsv: jest.fn(),
}));

const getFeedbackSurveysMock = getFeedbackSurveys as jest.Mock;
const getFeedbackSurveySummaryMock = getFeedbackSurveySummary as jest.Mock;
const getFeedbackSurveysCsvMock = getFeedbackSurveysCsv as jest.Mock;
const handleErrorMock = handleErrors as jest.Mock;

const mockResponse = () => {
  const json = jest.fn();
  const res = {
    json,
    send: jest.fn(),
    type: jest.fn(),
    status: jest.fn(() => ({ json })),
  };
  return res;
};

const invokeList = (query: Record<string, string>, res = mockResponse()) =>
  listFeedbackSurveys({ query } as never, res as never).then(() => res);
const invokeSummary = (query: Record<string, string>, res = mockResponse()) =>
  feedbackSurveySummary({ query } as never, res as never).then(() => res);

describe('admin/feedback-surveys', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('listFeedbackSurveys', () => {
    it('validates and converts query values before listing rows', async () => {
      const rows = [{ id: 1, pageId: 'qa-dashboard', response: 'yes' }];
      getFeedbackSurveysMock.mockResolvedValue({ rows, count: 1 });

      const res = await invokeList({
        pageId: 'qa-dashboard',
        surveyId: '3',
        response: 'yes',
        q: 'great',
        regionId: '4',
        userRole: 'Grants Specialist',
        submittedFrom: '2026-03-01',
        submittedTo: '2026-03-31',
        sortBy: 'pageId',
        sortDir: 'asc',
        limit: '50',
        offset: '10',
      });

      expect(getFeedbackSurveysMock).toHaveBeenCalledWith({
        pageId: 'qa-dashboard',
        surveyId: 3,
        response: 'yes',
        q: 'great',
        regionId: 4,
        userRole: 'Grants Specialist',
        submittedFrom: '2026-03-01',
        submittedTo: '2026-03-31',
        sortBy: 'pageId',
        sortDir: 'asc',
        limit: 50,
        offset: 10,
      });
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({ rows, total: 1 });
    });

    it('applies default sort and paging', async () => {
      getFeedbackSurveysMock.mockResolvedValue({ rows: [], count: 0 });

      await invokeList({});

      expect(getFeedbackSurveysMock).toHaveBeenCalledWith({
        sortBy: 'submittedAt',
        sortDir: 'desc',
        limit: 100,
        offset: 0,
      });
    });

    it.each([
      ['an unknown response', { response: 'maybe' }],
      ['an unknown sort column', { sortBy: 'comment; DROP TABLE' }],
      ['an unknown sort direction', { sortDir: 'sideways' }],
      ['an unknown page', { pageId: 'not-a-page' }],
      ['a limit above 1000', { limit: '1001' }],
      ['a negative offset', { offset: '-1' }],
      ['a non-numeric region', { regionId: 'abc' }],
      ['a malformed date', { submittedFrom: '03/01/2026' }],
      ['a reversed date range', { submittedFrom: '2026-03-31', submittedTo: '2026-03-01' }],
      ['an unknown parameter', { foo: 'bar' }],
    ])('returns 400 for %s', async (_label, query) => {
      const res = await invokeList(query);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: expect.any(String) });
      expect(getFeedbackSurveysMock).not.toHaveBeenCalled();
    });

    it('returns CSV when format=csv', async () => {
      getFeedbackSurveysCsvMock.mockResolvedValue('"Submitted"\n');

      const res = await invokeList({ format: 'csv', response: 'no' });

      expect(getFeedbackSurveysCsvMock).toHaveBeenCalledWith({
        response: 'no',
        sortBy: 'submittedAt',
        sortDir: 'desc',
        limit: 100,
        offset: 0,
      });
      expect(res.type).toHaveBeenCalledWith('text/csv');
      expect(res.send).toHaveBeenCalledWith('"Submitted"\n');
      expect(getFeedbackSurveysMock).not.toHaveBeenCalled();
    });

    it('delegates unexpected errors to handleErrors', async () => {
      const error = new Error('boom');
      getFeedbackSurveysMock.mockRejectedValue(error);

      await invokeList({});

      expect(handleErrorMock).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        error,
        expect.any(Object)
      );
    });
  });

  describe('feedbackSurveySummary', () => {
    it('passes only filters to the summary service', async () => {
      const summary = { totals: { yes: 1, no: 0 }, byMonth: [], filterOptions: {} };
      getFeedbackSurveySummaryMock.mockResolvedValue(summary);

      const res = await invokeSummary({ surveyId: '3', sortBy: 'pageId', limit: '10' });

      expect(getFeedbackSurveySummaryMock).toHaveBeenCalledWith({ surveyId: 3 });
      expect(res.json).toHaveBeenCalledWith(summary);
    });

    it('returns 400 for invalid filters', async () => {
      const res = await invokeSummary({ response: 'maybe' });

      expect(res.status).toHaveBeenCalledWith(400);
      expect(getFeedbackSurveySummaryMock).not.toHaveBeenCalled();
    });

    it('delegates unexpected errors to handleErrors', async () => {
      getFeedbackSurveySummaryMock.mockRejectedValue(new Error('boom'));

      await invokeSummary({});

      expect(handleErrorMock).toHaveBeenCalled();
    });
  });
});
