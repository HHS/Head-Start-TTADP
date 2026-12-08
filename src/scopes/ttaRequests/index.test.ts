import { Op } from 'sequelize';
import { topicToQuery, ttaRequestFiltersToScopes } from './index';

describe('ttaRequests region scope', () => {
  it('maps region.in to the request regions', () => {
    expect(topicToQuery.region.in([1, 2])).toEqual({ regionId: { [Op.in]: [1, 2] } });
  });

  it('maps region.nin to the regions to leave out', () => {
    expect(topicToQuery.region.nin([3])).toEqual({ regionId: { [Op.notIn]: [3] } });
  });
});

describe('ttaRequestFiltersToScopes', () => {
  it('turns the region filters into where clauses', () => {
    const scopes = ttaRequestFiltersToScopes({ 'region.in': [1], 'region.nin': [2] }, {}, 1);

    expect(scopes).toEqual(
      expect.arrayContaining([{ regionId: { [Op.in]: [1] } }, { regionId: { [Op.notIn]: [2] } }])
    );
  });

  it("ignores topics the requests don't filter on", () => {
    expect(ttaRequestFiltersToScopes({ 'goal.in': ['x'] }, {}, 1)).toEqual([]);
  });
});
