import { Grid, Label, Select, TextInput } from '@trussworks/react-uswds';
import React from 'react';
import type { FeedbackResponseFilters } from '../types';

interface Option {
  value: string;
  label: string;
}

interface ResponsesFiltersProps {
  filters: FeedbackResponseFilters;
  surveyOptions: Option[];
  pageOptions: Option[];
  regionIds: number[];
  userRoles: string[];
  onChange: (name: keyof FeedbackResponseFilters, value: string) => void;
}

const COLUMN = { desktop: { col: 3 }, tablet: { col: 6 }, col: 12 } as const;

export default function ResponsesFilters({
  filters,
  surveyOptions,
  pageOptions,
  regionIds,
  userRoles,
  onChange,
}: ResponsesFiltersProps) {
  const handleChange = (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    onChange(event.target.name as keyof FeedbackResponseFilters, event.target.value);
  };

  return (
    <Grid row gap className="margin-bottom-3 no-print">
      <Grid {...COLUMN}>
        <Label htmlFor="feedback-search">Search</Label>
        <TextInput id="feedback-search" name="q" type="text" value={filters.q} onChange={handleChange} />
        <p className="usa-hint margin-top-1 margin-bottom-0">Searches comment and page ID.</p>
      </Grid>
      <Grid {...COLUMN}>
        <Label htmlFor="feedback-survey-id">Survey</Label>
        <Select id="feedback-survey-id" name="surveyId" value={filters.surveyId} onChange={handleChange}>
          <option value="">All</option>
          {surveyOptions.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Grid>
      <Grid {...COLUMN}>
        <Label htmlFor="feedback-page-id">Page</Label>
        <Select id="feedback-page-id" name="pageId" value={filters.pageId} onChange={handleChange}>
          <option value="">All</option>
          {pageOptions.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Grid>
      <Grid {...COLUMN}>
        <Label htmlFor="feedback-response">Response</Label>
        <Select id="feedback-response" name="response" value={filters.response} onChange={handleChange}>
          <option value="">All</option>
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </Select>
      </Grid>
      <Grid {...COLUMN}>
        <Label htmlFor="feedback-region-id">Region</Label>
        <Select id="feedback-region-id" name="regionId" value={filters.regionId} onChange={handleChange}>
          <option value="">All</option>
          {regionIds.map((regionId) => (
            <option key={regionId} value={String(regionId)}>{`Region ${regionId}`}</option>
          ))}
        </Select>
      </Grid>
      <Grid {...COLUMN}>
        <Label htmlFor="feedback-user-role">User role</Label>
        <Select id="feedback-user-role" name="userRole" value={filters.userRole} onChange={handleChange}>
          <option value="">All</option>
          {userRoles.map((role) => (
            <option key={role} value={role}>
              {role}
            </option>
          ))}
        </Select>
      </Grid>
      <Grid {...COLUMN}>
        <Label htmlFor="feedback-created-at-from">Created at (from)</Label>
        {/* TextInput does not allow type="date" */}
        <input
          className="usa-input"
          id="feedback-created-at-from"
          name="createdAtFrom"
          type="date"
          value={filters.createdAtFrom}
          onChange={handleChange}
        />
      </Grid>
      <Grid {...COLUMN}>
        <Label htmlFor="feedback-created-at-to">Created at (to)</Label>
        {/* TextInput does not allow type="date" */}
        <input
          className="usa-input"
          id="feedback-created-at-to"
          name="createdAtTo"
          type="date"
          value={filters.createdAtTo}
          onChange={handleChange}
        />
      </Grid>
    </Grid>
  );
}
