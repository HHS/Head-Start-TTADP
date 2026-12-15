import { Alert, Button, Table } from '@trussworks/react-uswds';
import React, { useMemo, useState } from 'react';
import { Helmet } from 'react-helmet';
import { useLocation } from 'react-router-dom';
import Container from '../../../components/Container';
import PrintToPDF from '../../../components/PrintToPDF';
import {
  getFeedbackSurveyDefinitions,
  getFeedbackSurveySummary,
  getFeedbackSurveys,
  getFeedbackSurveysCsv,
} from '../../../fetchers/Admin';
import useFetch from '../../../hooks/useFetch';
import { blobToCsvDownload } from '../../../utils';
import ResponsesCharts from './components/ResponsesCharts';
import ResponsesFilters from './components/ResponsesFilters';
import ResponsesTable from './components/ResponsesTable';
import type {
  FeedbackResponseFilters,
  FeedbackResponsePage,
  FeedbackResponseSort,
  FeedbackResponseSortBy,
  FeedbackResponseSummary,
  SurveyDefinition,
  SurveyDefinitionList,
} from './types';
import { formatResponse, pageLabel, toDisplayDate, toDisplayEndDate } from './utils';
import './FeedbackSurveys.css';

const PER_PAGE = 100;

const DEFAULT_FILTERS: FeedbackResponseFilters = {
  q: '',
  surveyId: '',
  pageId: '',
  response: '',
  regionId: '',
  userRole: '',
  submittedFrom: '',
  submittedTo: '',
};

const DEFAULT_SORT: FeedbackResponseSort = { sortBy: 'submittedAt', sortDir: 'desc' };

const EMPTY_PAGE: FeedbackResponsePage = { rows: [], total: 0 };
const EMPTY_SUMMARY: FeedbackResponseSummary = {
  totals: { yes: 0, no: 0 },
  byMonth: [],
  filterOptions: { regionIds: [], userRoles: [] },
};
const EMPTY_DEFINITIONS: SurveyDefinitionList = { active: [], closed: [], pages: {} };

const surveyOptionLabel = (survey: SurveyDefinition, pages: Record<string, string>) =>
  `${pageLabel(pages, survey.pageId)}: ${toDisplayDate(survey.startDate)} - ${toDisplayEndDate(survey.endDate)}${
    survey.status === 'closed' ? ' (closed)' : ''
  }`;

export default function Responses() {
  const location = useLocation();
  // Manage surveys links here with ?surveyId= to show a single survey's responses
  const [filters, setFilters] = useState<FeedbackResponseFilters>(() => ({
    ...DEFAULT_FILTERS,
    surveyId: new URLSearchParams(location.search).get('surveyId') || '',
  }));
  const [sort, setSort] = useState<FeedbackResponseSort>(DEFAULT_SORT);
  const [currentPage, setCurrentPage] = useState(1);
  const [exportError, setExportError] = useState(false);

  const { data: definitions } = useFetch(
    EMPTY_DEFINITIONS,
    getFeedbackSurveyDefinitions,
    [],
    'There was an error fetching surveys.'
  ) as { data: SurveyDefinitionList };

  const {
    data: page,
    loading,
    error: pageError,
  } = useFetch(
    EMPTY_PAGE,
    () =>
      getFeedbackSurveys({
        ...filters,
        ...sort,
        limit: PER_PAGE,
        offset: (currentPage - 1) * PER_PAGE,
      }),
    [filters, sort, currentPage],
    'There was an error fetching feedback survey responses.'
  ) as { data: FeedbackResponsePage; loading: boolean; error: string };

  const {
    data: summary,
    loading: summaryLoading,
    error: summaryError,
  } = useFetch(
    EMPTY_SUMMARY,
    () => getFeedbackSurveySummary(filters),
    [filters],
    'There was an error fetching the feedback survey summary.'
  ) as { data: FeedbackResponseSummary; loading: boolean; error: string };

  const surveyOptions = useMemo(
    () =>
      [...definitions.active, ...definitions.closed].map((survey) => ({
        value: String(survey.id),
        label: surveyOptionLabel(survey, definitions.pages),
      })),
    [definitions]
  );

  const pageOptions = useMemo(
    () => Object.entries(definitions.pages).map(([value, label]) => ({ value, label })),
    [definitions]
  );

  const appliedFilters = [
    { label: 'Search', value: filters.q },
    { label: 'Survey', value: surveyOptions.find((o) => o.value === filters.surveyId)?.label },
    { label: 'Page', value: filters.pageId && pageLabel(definitions.pages, filters.pageId) },
    { label: 'Response', value: filters.response && formatResponse(filters.response) },
    { label: 'Region', value: filters.regionId && `Region ${filters.regionId}` },
    { label: 'User role', value: filters.userRole },
    { label: 'Submitted (from)', value: filters.submittedFrom },
    { label: 'Submitted (to)', value: filters.submittedTo },
    { label: 'Result count', value: String(page.total) },
  ];

  const onFilterChange = (name: keyof FeedbackResponseFilters, value: string) => {
    setCurrentPage(1);
    setFilters((prev) => ({ ...prev, [name]: value }));
  };

  const onSort = (sortBy: FeedbackResponseSortBy) => {
    setCurrentPage(1);
    setSort((prev) => ({
      sortBy,
      sortDir: prev.sortBy === sortBy && prev.sortDir === 'asc' ? 'desc' : 'asc',
    }));
  };

  const resetFilters = () => {
    setFilters(DEFAULT_FILTERS);
    setSort(DEFAULT_SORT);
    setCurrentPage(1);
  };

  const exportCsv = async () => {
    setExportError(false);
    try {
      const blob = await getFeedbackSurveysCsv({ ...filters, ...sort });
      blobToCsvDownload(blob, `feedback-surveys-${new Date().toISOString().slice(0, 10)}.csv`);
    } catch {
      setExportError(true);
    }
  };

  // useFetch keeps the last successful data when a request fails, so hide results (and block
  // printing them under the newly selected filters) unless both requests succeeded
  const resultsError = pageError || summaryError;
  const resultsReady = !loading && !summaryLoading && !resultsError;
  const hasResponses = summary.totals.yes + summary.totals.no > 0;
  const error = resultsError || (exportError && 'There was an error exporting responses.');

  return (
    <>
      <Helmet>
        <title>Feedback Survey Responses</title>
      </Helmet>
      <Container className="feedback-surveys-page">
        <h2 className="margin-top-0">Feedback Survey Responses</h2>
        <p className="usa-hint no-print">View and filter feedback submitted from in-app surveys.</p>

        <section
          className="print-only margin-bottom-4 feedback-surveys__print-summary"
          aria-label="Applied filters for exported feedback survey report"
        >
          <h2 className="margin-top-0">Applied filters</h2>
          <p className="margin-top-0">Generated on {new Date().toLocaleString()}</p>
          <Table fullWidth bordered>
            <thead>
              <tr>
                <th scope="col">Filter</th>
                <th scope="col">Value</th>
              </tr>
            </thead>
            <tbody>
              {appliedFilters.map(({ label, value }) => (
                <tr key={label}>
                  <td>{label}</td>
                  <td>{value || 'All'}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </section>

        <ResponsesFilters
          filters={filters}
          surveyOptions={surveyOptions}
          pageOptions={pageOptions}
          regionIds={summary.filterOptions.regionIds}
          userRoles={summary.filterOptions.userRoles}
          onChange={onFilterChange}
        />

        <div className="display-flex flex-align-center margin-bottom-3 no-print">
          <Button type="button" outline className="margin-bottom-0" onClick={resetFilters}>
            Reset filters
          </Button>
          <Button type="button" outline className="margin-bottom-0" onClick={exportCsv}>
            Export table
          </Button>
          <PrintToPDF
            id="feedback-surveys-export"
            className="usa-button--outline margin-bottom-0"
            disabled={!resultsReady}
          />
        </div>

        {error && (
          <Alert type="error" headingLevel="h4" role="alert" slim>
            {error}
          </Alert>
        )}

        {!resultsError && hasResponses && <ResponsesCharts summary={summary} />}

        {loading && <p>Loading feedback survey responses...</p>}

        {!loading && !resultsError && page.total === 0 && (
          <p>No feedback survey responses matched your filters.</p>
        )}

        {!resultsError && page.total > 0 && (
          <ResponsesTable
            rows={page.rows}
            total={page.total}
            sort={sort}
            onSort={onSort}
            currentPage={currentPage}
            perPage={PER_PAGE}
            onPageChange={setCurrentPage}
          />
        )}
      </Container>
    </>
  );
}
