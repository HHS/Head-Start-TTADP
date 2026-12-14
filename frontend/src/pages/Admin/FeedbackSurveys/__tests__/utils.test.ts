import {
  apiErrorMessage,
  formatRegion,
  formatResponse,
  formatSubmittedDate,
  MANUAL_CLOSE_END_LABEL,
  pageLabel,
  toApiDate,
  toDisplayDate,
  toDisplayEndDate,
  toSchedulePayload,
} from '../utils';

describe('feedback survey admin utils', () => {
  it('converts between display and API dates', () => {
    expect(toApiDate('12/05/2026')).toBe('2026-12-05');
    expect(toDisplayDate('2026-12-05')).toBe('12/05/2026');
    expect(toDisplayDate(null)).toBe('');
  });

  it('labels manual-close end dates', () => {
    expect(toDisplayEndDate(null)).toBe(MANUAL_CLOSE_END_LABEL);
    expect(toDisplayEndDate('2026-12-05')).toBe('12/05/2026');
  });

  it('builds the schedule payload', () => {
    expect(toSchedulePayload({ manualClose: true, startDate: '', endDate: '' })).toEqual({
      manualClose: true,
    });
    expect(
      toSchedulePayload({ manualClose: false, startDate: '12/01/2026', endDate: '12/31/2026' })
    ).toEqual({ startDate: '2026-12-01', endDate: '2026-12-31' });
  });

  it('falls back to the page id when a page has no label', () => {
    expect(pageLabel({ 'qa-dashboard': 'QA dashboard' }, 'qa-dashboard')).toBe('QA dashboard');
    expect(pageLabel({}, 'unknown-page')).toBe('unknown-page');
  });

  it('reads API error messages with a fallback', () => {
    expect(apiErrorMessage({ data: { error: 'Overlaps' } }, 'Fallback')).toBe('Overlaps');
    expect(apiErrorMessage(new Error('x'), 'Fallback')).toBe('Fallback');
    expect(apiErrorMessage(undefined, 'Fallback')).toBe('Fallback');
  });

  it('formats response table values', () => {
    expect(formatSubmittedDate('2026-03-18T12:00:00.000Z')).toBe('03/18/2026');
    expect(formatSubmittedDate(null)).toBe('--');
    expect(formatSubmittedDate('not a date')).toBe('--');
    expect(formatRegion(4)).toBe('Region 4');
    expect(formatRegion(null)).toBe('--');
    expect(formatResponse('yes')).toBe('Yes');
    expect(formatResponse('no')).toBe('No');
    expect(formatResponse(undefined)).toBe('--');
  });
});
