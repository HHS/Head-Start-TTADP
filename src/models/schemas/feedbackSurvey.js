const Joi = require('joi');
const { FEEDBACK_SURVEY_PAGES } = require('../../constants');

const MAX_COMMENT_LENGTH = 140;

const answerSchema = Joi.object({
  questionId: Joi.number().integer().positive().required(),
  response: Joi.string().valid('yes', 'no').required().messages({
    'any.only': 'Response must be one of yes or no for yes/no surveys',
    'any.required': 'Response must be one of yes or no for yes/no surveys',
  }),
  comment: Joi.string().allow('').max(MAX_COMMENT_LENGTH).default(''),
});

const feedbackSurveySchema = Joi.object({
  surveyId: Joi.number().integer().positive().required(),
  responses: Joi.array().items(answerSchema).min(1).unique('questionId').required(),
});

const dateOnly = Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required().messages({
  'string.pattern.base': '{#label} must be a YYYY-MM-DD date',
});

// Either a date range, or manualClose: the survey opens today and stays open until an admin closes it
const surveyDateRangeSchema = Joi.object({
  manualClose: Joi.boolean().default(false),
  startDate: Joi.when('manualClose', { is: true, then: Joi.forbidden(), otherwise: dateOnly.label('Start date') }),
  endDate: Joi.when('manualClose', { is: true, then: Joi.forbidden(), otherwise: dateOnly.label('End date') }),
});

const createSurveyDefinitionSchema = surveyDateRangeSchema.keys({
  pageId: Joi.string()
    .valid(...Object.keys(FEEDBACK_SURVEY_PAGES))
    .required()
    .messages({ 'any.only': 'Unknown survey page' }),
  // One question per survey for now; stored as a FeedbackSurveyQuestion row so more can be added later
  question: Joi.string().trim().min(1).max(500).required(),
});

const FEEDBACK_SURVEY_SORT_FIELDS = ['submittedAt', 'createdAt', 'pageId', 'regionId', 'response'];

const optionalDateOnly = Joi.string()
  .pattern(/^\d{4}-\d{2}-\d{2}$/)
  .messages({ 'string.pattern.base': '{#label} must be a YYYY-MM-DD date' });

// Query string for the admin responses list, summary, and CSV export
const feedbackSurveyResponsesQuerySchema = Joi.object({
  pageId: Joi.string().valid(...Object.keys(FEEDBACK_SURVEY_PAGES)),
  surveyId: Joi.number().integer().positive(),
  response: Joi.string().valid('yes', 'no'),
  q: Joi.string().trim().max(200),
  regionId: Joi.number().integer().positive(),
  userRole: Joi.string().trim().max(200),
  createdAtFrom: optionalDateOnly.label('createdAtFrom'),
  createdAtTo: optionalDateOnly.label('createdAtTo'),
  sortBy: Joi.string()
    .valid(...FEEDBACK_SURVEY_SORT_FIELDS)
    .default('submittedAt'),
  sortDir: Joi.string().valid('asc', 'desc').default('desc'),
  limit: Joi.number().integer().min(1).max(1000).default(100),
  offset: Joi.number().integer().min(0).default(0),
  format: Joi.string().valid('json', 'csv').default('json'),
})
  .custom((value, helpers) => {
    const { createdAtFrom, createdAtTo } = value;
    if (createdAtFrom && createdAtTo && createdAtFrom > createdAtTo) {
      return helpers.message({ custom: 'createdAtFrom must be before or equal to createdAtTo' });
    }
    return value;
  });

module.exports = feedbackSurveySchema;
module.exports.MAX_COMMENT_LENGTH = MAX_COMMENT_LENGTH;
module.exports.surveyDateRangeSchema = surveyDateRangeSchema;
module.exports.createSurveyDefinitionSchema = createSurveyDefinitionSchema;
module.exports.feedbackSurveyResponsesQuerySchema = feedbackSurveyResponsesQuerySchema;
module.exports.FEEDBACK_SURVEY_SORT_FIELDS = FEEDBACK_SURVEY_SORT_FIELDS;
