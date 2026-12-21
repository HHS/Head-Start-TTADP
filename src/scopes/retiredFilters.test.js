import { activityReportsFiltersToScopes } from './activityReport';
import { goalsFiltersToScopes } from './goals';

// The "Reasons" filter was removed (TTAHUB-6130), but saved URLs can still contain it.
describe('retired reason filter', () => {
  const reasonFilters = {
    'reason.in': ['Monitoring | Deficiency'],
    'reason.nin': ['Full Enrollment'],
  };

  it.each([
    ['activity report', activityReportsFiltersToScopes],
    ['goal', goalsFiltersToScopes],
  ])('is ignored by %s scopes', (_name, toScopes) => {
    const regionFilter = { 'region.in': ['1'] };

    expect(toScopes(reasonFilters)).toEqual([]);

    const scopes = toScopes({ ...regionFilter, ...reasonFilters });
    expect(scopes).toHaveLength(1);
    expect(scopes).toEqual(toScopes(regionFilter));
  });
});
