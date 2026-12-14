export type SurveyStatus = 'active' | 'closed';

export interface SurveyQuestion {
  id: number;
  questionText: string;
  order: number;
}

export interface SurveyDefinition {
  id: number;
  pageId: string;
  startDate: string;
  // null = open until an admin closes it manually
  endDate: string | null;
  status: SurveyStatus;
  closedAt: string | null;
  createdAt: string;
  responseCount: number;
  questions: SurveyQuestion[];
}

export interface SurveyDefinitionList {
  active: SurveyDefinition[];
  closed: SurveyDefinition[];
  pages: Record<string, string>;
}

export interface SurveyDateFormValues {
  manualClose: boolean;
  startDate: string;
  endDate: string;
}

// Request body for the survey window: a date range, or manualClose to open today with no end date
export type SurveySchedulePayload = { manualClose: true } | { startDate: string; endDate: string };

export type SurveyResponseValue = 'yes' | 'no';

export interface FeedbackResponseFilters {
  q: string;
  surveyId: string;
  pageId: string;
  response: '' | SurveyResponseValue;
  regionId: string;
  userRole: string;
  submittedFrom: string;
  submittedTo: string;
}

export type FeedbackResponseSortBy = 'submittedAt' | 'regionId' | 'pageId' | 'response';

export interface FeedbackResponseSort {
  sortBy: FeedbackResponseSortBy;
  sortDir: 'asc' | 'desc';
}

// Answers are anonymous: a random id and only the submission date (YYYY-MM-DD)
export interface FeedbackResponseRow {
  id: string;
  submittedAt: string;
  regionId: number | null;
  userRoles: string[];
  pageId: string;
  response: SurveyResponseValue;
  comment: string | null;
  question?: { id: number; questionText: string } | null;
}

export interface FeedbackResponsePage {
  rows: FeedbackResponseRow[];
  total: number;
}

export interface FeedbackResponseSummary {
  totals: Record<SurveyResponseValue, number>;
  // month is YYYY-MM
  byMonth: { month: string; yes: number; no: number }[];
  filterOptions: {
    regionIds: number[];
    userRoles: string[];
  };
}
