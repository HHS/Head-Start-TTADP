import feedbackSurveySchema, {
  createSurveyDefinitionSchema,
  feedbackSurveyResponsesQuerySchema,
  surveyDateRangeSchema,
} from './feedbackSurvey';

describe('feedback survey schemas', () => {
  describe('feedbackSurveySchema', () => {
    it('defaults missing comments to an empty string', () => {
      const { error, value } = feedbackSurveySchema.validate({
        surveyId: 1,
        responses: [{ questionId: 2, response: 'yes' }],
      });

      expect(error).toBeUndefined();
      expect(value.responses[0].comment).toBe('');
    });

    it('requires at least one response', () => {
      const { error } = feedbackSurveySchema.validate({ surveyId: 1, responses: [] });
      expect(error).toBeDefined();
    });
  });

  describe('surveyDateRangeSchema', () => {
    it('accepts a start and end date', () => {
      const { error, value } = surveyDateRangeSchema.validate({
        startDate: '2026-12-01',
        endDate: '2026-12-31',
      });

      expect(error).toBeUndefined();
      expect(value.manualClose).toBe(false);
    });

    it('requires dates unless the survey closes manually', () => {
      const { error } = surveyDateRangeSchema.validate({ startDate: '2026-12-01' });
      expect(error.message).toBe('"End date" is required');
    });

    it('rejects dates that are not YYYY-MM-DD', () => {
      const { error } = surveyDateRangeSchema.validate({
        startDate: '12/01/2026',
        endDate: '2026-12-31',
      });
      expect(error.message).toBe('"Start date" must be a YYYY-MM-DD date');
    });

    it.each(['2026-02-30', '2026-13-01', '2026-99-99'])(
      'rejects the nonexistent date %s',
      (date) => {
        const { error } = surveyDateRangeSchema.validate({
          startDate: date,
          endDate: '2026-12-31',
        });
        expect(error.message).toBe('"Start date" must be a YYYY-MM-DD date');
      }
    );

    it('accepts manualClose without dates', () => {
      const { error } = surveyDateRangeSchema.validate({ manualClose: true });
      expect(error).toBeUndefined();
    });

    it('forbids dates with manualClose', () => {
      const { error } = surveyDateRangeSchema.validate({
        manualClose: true,
        startDate: '2026-12-01',
      });
      expect(error).toBeDefined();
    });
  });

  describe('createSurveyDefinitionSchema', () => {
    it('accepts a known page and a question', () => {
      const { error, value } = createSurveyDefinitionSchema.validate({
        pageId: 'qa-dashboard',
        manualClose: true,
        question: '  Was this useful?  ',
      });

      expect(error).toBeUndefined();
      expect(value.question).toBe('Was this useful?');
    });

    it('rejects an unknown page', () => {
      const { error } = createSurveyDefinitionSchema.validate({
        pageId: 'not-a-page',
        manualClose: true,
        question: 'Q?',
      });
      expect(error.message).toBe('Unknown survey page');
    });

    it('rejects a blank question', () => {
      const { error } = createSurveyDefinitionSchema.validate({
        pageId: 'qa-dashboard',
        manualClose: true,
        question: '   ',
      });
      expect(error).toBeDefined();
    });
  });

  describe('feedbackSurveyResponsesQuerySchema', () => {
    it('applies defaults', () => {
      const { value } = feedbackSurveyResponsesQuerySchema.validate({});
      expect(value).toEqual({
        sortBy: 'submittedAt',
        sortDir: 'desc',
        limit: 100,
        offset: 0,
        format: 'json',
      });
    });

    it('allows a single-day date range', () => {
      const { error } = feedbackSurveyResponsesQuerySchema.validate({
        submittedFrom: '2026-03-01',
        submittedTo: '2026-03-01',
      });
      expect(error).toBeUndefined();
    });

    it.each(['2026-02-30', '2026-99-99', '03/01/2026'])(
      'rejects the invalid filter date %s',
      (date) => {
        const { error } = feedbackSurveyResponsesQuerySchema.validate({ submittedFrom: date });
        expect(error.message).toBe('"submittedFrom" must be a YYYY-MM-DD date');
      }
    );

    it('rejects a reversed date range', () => {
      const { error } = feedbackSurveyResponsesQuerySchema.validate({
        submittedFrom: '2026-03-02',
        submittedTo: '2026-03-01',
      });
      expect(error.message).toBe('submittedFrom must be before or equal to submittedTo');
    });
  });
});
