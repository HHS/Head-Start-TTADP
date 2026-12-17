import fetchMock from 'fetch-mock';
import join from 'url-join';
import {
  containsFiltersThatAreNotApplicable,
  getSelfServiceData,
  getSelfServiceDataQueryString,
} from '../ssdi';

const ssdiUrl = join('/', 'api', 'ssdi', 'api', 'dashboards', 'qa');

beforeEach(() => {
  fetchMock.restore();
});

describe('SSDI fetcher', () => {
  it('should fetch data for qa-dashboard', async () => {
    const mockData = [{ data: 'Expected' }];
    const url = join(ssdiUrl, 'dashboard.sql', '?region.in[]=14');
    fetchMock.getOnce(url, mockData);
    const res = await getSelfServiceData('qa-dashboard', [
      {
        id: '9ac8381c-2507-4b4a-a30c-6f1f87a00901',
        topic: 'region',
        condition: 'is',
        query: '14',
      },
    ]);
    expect(res).toEqual(mockData);
    expect(fetchMock.called(url)).toBeTruthy();
  });
  it('recipients-with-ohs-standard-goal', async () => {
    const mockData = [{ data: 'Expected' }];
    const url = join(ssdiUrl, 'fei.sql', '?region.in[]=14');
    fetchMock.getOnce(url, mockData);

    const res = await getSelfServiceData('recipients-with-ohs-standard-fei-goal', [
      {
        id: '9ac8381c-2507-4b4a-a30c-6f1f87a00901',
        topic: 'region',
        condition: 'is',
        query: '14',
      },
      {
        id: '9ac8381c-2507-4b4a-a30c-6f1f8723401',
        topic: 'pickles',
        condition: 'are',
        query: 'spicy',
      },
    ]);
    expect(res).toEqual(mockData);
    expect(fetchMock.called(url)).toBeTruthy();
  });
  it('recipients-with-no-tta', async () => {
    const mockData = [{ data: 'Expected' }];
    const url = join(ssdiUrl, 'no-tta.sql', '?region.in[]=14');
    fetchMock.getOnce(url, mockData);

    const res = await getSelfServiceData('recipients-with-no-tta', [
      {
        id: '9ac8381c-2507-4b4a-a30c-6f1f87a00901',
        topic: 'region',
        condition: 'is',
        query: '14',
      },
      {
        id: '9ac8381c-2507-4b4a-a30c-6f1f8723401',
        topic: 'pickles',
        condition: 'are',
        query: 'spicy',
      },
    ]);
    expect(res).toEqual(mockData);
    expect(fetchMock.called(url)).toBeTruthy();
  });
  it('handles error in filterName', async () => {
    await expect(
      getSelfServiceData('epicurean-delights', [
        {
          id: '9ac8381c-2507-4b4a-a30c-6f1f87a00901',
          topic: 'region',
          condition: 'is',
          query: '14',
        },
        {
          id: '9ac8381c-2507-4b4a-a30c-6f1f8723401',
          topic: 'pickles',
          condition: 'are',
          query: 'spicy',
        },
      ])
    ).rejects.toThrow('Invalid filter name');
  });

  it('containsFiltersThatAreNotApplicable returns false if all filters are allowed', () => {
    const filters = [
      {
        id: '9ac8381c-2507-4b4a-a30c-6f1f87a00901',
        topic: 'region',
        condition: 'is',
        query: '14',
      },
      {
        id: '9ac8381c-2507-4b4a-a30c-6f1f8723401',
        topic: 'pickles',
        condition: 'are',
        query: 'spicy',
      },
    ];
    expect(containsFiltersThatAreNotApplicable('recipients-with-no-tta', filters)).toBe(true);
  });

  it('grantStatus is not an allowed filter for recipients-with-no-tta', () => {
    const filters = [
      {
        id: '9ac8381c-2507-4b4a-a30c-6f1f87a00901',
        topic: 'region',
        condition: 'is',
        query: '14',
      },
      {
        id: '9ac8381c-2507-4b4a-a30c-6f1f8723401',
        topic: 'grantStatus',
        condition: 'is',
        query: 'active',
      },
    ];
    expect(containsFiltersThatAreNotApplicable('recipients-with-no-tta', filters)).toBe(true);
  });

  it('sends the group filter to recipients-with-class-scores-and-goals', () => {
    const filters = [
      { id: '1', topic: 'region', condition: 'is', query: '1' },
      { id: '2', topic: 'group', condition: 'is', query: '7' },
    ];
    expect(
      containsFiltersThatAreNotApplicable('recipients-with-class-scores-and-goals', filters)
    ).toBe(false);
    expect(
      getSelfServiceDataQueryString('recipients-with-class-scores-and-goals', filters)
    ).toContain('group');
  });

  it('sends the goal category filter to qa-dashboard only', () => {
    const filters = [
      { id: '1', topic: 'region', condition: 'is', query: '1' },
      { id: '2', topic: 'standard', condition: 'is', query: ['Child Safety'] },
    ];
    expect(containsFiltersThatAreNotApplicable('qa-dashboard', filters)).toBe(false);
    expect(getSelfServiceDataQueryString('qa-dashboard', filters)).toContain('standard.in');

    [
      'recipients-with-no-tta',
      'recipients-with-ohs-standard-fei-goal',
      'recipients-with-class-scores-and-goals',
    ].forEach((name) => {
      expect(containsFiltersThatAreNotApplicable(name, filters)).toBe(true);
      expect(getSelfServiceDataQueryString(name, filters)).not.toContain('standard');
    });
  });

  it('goal text is not an allowed filter for qa-dashboard', () => {
    const filters = [{ id: '1', topic: 'goalName', condition: 'contains', query: 'literacy' }];
    expect(containsFiltersThatAreNotApplicable('qa-dashboard', filters)).toBe(true);
  });

  it('containsFiltersThatAreNotApplicable throws for an invalid filterName', () => {
    expect(() => containsFiltersThatAreNotApplicable('not-a-valid-filter', [])).toThrow(
      'Invalid filter name'
    );
  });

  it('getSelfServiceData throws when the response status is not ok', async () => {
    fetchMock.getOnce('*', { status: 400, body: 'Bad Request' });
    await expect(getSelfServiceData('qa-dashboard', [])).rejects.toThrow();
  });
});
