import fetchMock from 'fetch-mock';
import join from 'url-join';

import {
  closeFeedbackSurveyDefinition,
  closeMultiRecipientGoalsFromAdmin,
  createFeedbackSurveyDefinition,
  createMultiRecipientGoalsFromAdmin,
  createNationalCenter,
  deleteNationalCenter,
  flushRedis,
  getCreatorsByRegion,
  getCuratedTemplates,
  getFeatures,
  getFeedbackSurveyDefinitions,
  getFeedbackSurveySummary,
  getFeedbackSurveys,
  getFeedbackSurveysCsv,
  getGroupsByRegion,
  getRecipients,
  getRedisInfo,
  getUsers,
  importCsv,
  reopenFeedbackSurveyDefinition,
  updateLegacyUsers,
  updateNationalCenter,
  updateUser,
} from '../Admin';

describe('Admin', () => {
  afterEach(() => fetchMock.restore());

  const recipients = [
    {
      id: 1,
    },
  ];

  describe('getUsers', () => {
    it('grabs all users', async () => {
      const users = [
        {
          id: 1,
        },
        {
          id: 2,
        },
      ];
      fetchMock.get(join('api', 'admin', 'users'), users);
      const fetchedUsers = await getUsers();
      expect(fetchedUsers).toEqual(users);
    });
  });

  it('fetches features', async () => {
    const res = ['grantee_record_page'];
    fetchMock.get(join('api', 'admin', 'users', 'features'), res);
    const features = await getFeatures();
    expect(features).toEqual(res);
  });

  describe('updateUser', () => {
    it('calls update and returns the user', async () => {
      const user = { id: 1 };
      fetchMock.put(join('api', 'admin', 'users', '1'), user);
      const fetchedUser = await updateUser(1, {});
      expect(fetchedUser).toEqual(user);
    });
  });

  describe('importCsv', () => {
    it('calls the import path passed in', async () => {
      const response = { name: 'training-reports' };
      fetchMock.post(join('/', 'api', 'admin', 'training-reports'), response);
      const importResponse = await importCsv('training-reports', {});
      expect(importResponse).toEqual(response);
    });
  });

  describe('getRecipients', () => {
    it('gets recipients', async () => {
      fetchMock.get(join('/', 'api', 'admin', 'recipients'), recipients);
      const fetchedRecipients = await getRecipients();
      expect(fetchedRecipients).toEqual(recipients);
    });
  });

  describe('getFeedbackSurveys', () => {
    it('gets feedback surveys', async () => {
      const res = { rows: [{ id: 1 }], total: 1 };
      fetchMock.get(join('/', 'api', 'admin', 'feedback-surveys'), res);
      const fetched = await getFeedbackSurveys();
      expect(fetched).toEqual(res);
    });

    it('passes query parameters', async () => {
      const res = { rows: [{ id: 2 }], total: 1 };
      fetchMock.get(
        '/api/admin/feedback-surveys?pageId=qa&regionId=4&userRole=Grants+Specialist&createdAtFrom=2026-03-01&createdAtTo=2026-03-31&sortBy=pageId&sortDir=asc',
        res
      );
      const fetched = await getFeedbackSurveys({
        pageId: 'qa',
        regionId: 4,
        userRole: 'Grants Specialist',
        createdAtFrom: '2026-03-01',
        createdAtTo: '2026-03-31',
        sortBy: 'pageId',
        sortDir: 'asc',
      });
      expect(fetched).toEqual(res);
    });

    it('drops empty filter values', async () => {
      const res = { rows: [], total: 0 };
      fetchMock.get('/api/admin/feedback-surveys?limit=5', res);

      const fetched = await getFeedbackSurveys({ limit: 5, q: '', regionId: null });

      expect(fetched).toEqual(res);
    });
  });

  describe('getFeedbackSurveysCsv', () => {
    it('requests the CSV format and returns a blob', async () => {
      fetchMock.get('/api/admin/feedback-surveys?response=no&format=csv', {
        body: '"Submitted"',
        headers: { 'Content-Type': 'text/csv' },
      });

      const blob = await getFeedbackSurveysCsv({ response: 'no' });

      expect(await blob.text()).toBe('"Submitted"');
    });
  });

  describe('getFeedbackSurveySummary', () => {
    it('gets the summary for the filters', async () => {
      const res = { totals: { yes: 1, no: 0 }, byMonth: [], filterOptions: {} };
      fetchMock.get('/api/admin/feedback-surveys/summary?surveyId=3', res);

      const fetched = await getFeedbackSurveySummary({ surveyId: 3 });

      expect(fetched).toEqual(res);
    });
  });

  describe('getRedisInfo', () => {
    it('gets redis info', async () => {
      const info = { info: 'info' };
      fetchMock.get(join('/', 'api', 'admin', 'redis', 'info'), info);
      const fetchedInfo = await getRedisInfo();
      expect(fetchedInfo).toEqual(info);
    });
  });

  describe('flushRedis', () => {
    it('flushes redis', async () => {
      const res = { flushed: true };
      fetchMock.post(join('/', 'api', 'admin', 'redis', 'flush'), res);
      const flushed = await flushRedis();
      expect(flushed).toEqual(res);
    });
  });

  describe('goals', () => {
    it('getCuratedTemplates', async () => {
      const res = { templates: [] };
      fetchMock.get(join('/', 'api', 'admin', 'goals', 'curated-templates'), res);
      const templates = await getCuratedTemplates();
      expect(templates).toEqual(res);
    });
  });

  describe('groups', () => {
    it('getGroupsByRegion', async () => {
      const res = { groups: [] };
      fetchMock.get(join('/', 'api', 'admin', 'groups', 'region', '1'), res);
      const groups = await getGroupsByRegion(1);
      expect(groups).toEqual(res);
    });
  });

  describe('getCreatorsByRegion', () => {
    it('gets creators by region', async () => {
      const res = { creators: [] };
      fetchMock.get(join('/', 'api', 'admin', 'users', 'creators', 'region', '1'), res);
      const creators = await getCreatorsByRegion(1);
      expect(creators).toEqual(res);
    });
  });

  describe('createMultiRecipientGoalsFromAdmin', () => {
    it('creates goals', async () => {
      const res = { created: true };
      fetchMock.post(join('/', 'api', 'admin', 'goals'), res);
      const created = await createMultiRecipientGoalsFromAdmin({});
      expect(created).toEqual(res);
    });
  });

  describe('closeMultiRecipientGoalsFromAdmin', () => {
    it('closes goals', async () => {
      const res = { closed: true };
      fetchMock.put(join('/', 'api', 'admin', 'goals', 'close'), res);
      const created = await closeMultiRecipientGoalsFromAdmin({});
      expect(created).toEqual(res);
    });
  });

  describe('legacyReports', () => {
    it('updateLegacyUsers', async () => {
      const res = { updated: true };
      fetchMock.put(join('/', 'api', 'admin', 'legacy-reports', '1', 'users'), res);
      const updated = await updateLegacyUsers(1, {});
      expect(updated).toEqual(res);
    });
  });

  describe('nationalCenters', () => {
    describe('createNationalCenter', () => {
      it('creates a national center', async () => {
        const res = { created: true };
        fetchMock.post(join('/', 'api', 'admin', 'national-center'), res);
        const created = await createNationalCenter({});
        expect(created).toEqual(res);
      });
    });

    describe('updateNationalCenter', () => {
      it('updates a national center', async () => {
        const res = { updated: true };
        fetchMock.put(join('/', 'api', 'admin', 'national-center', '1'), res);
        const updated = await updateNationalCenter(1, {});
        expect(updated).toEqual(res);
      });
    });

    describe('deleteNationalCenter', () => {
      it('deletes a national center', async () => {
        const res = { deleted: true };
        fetchMock.delete(join('/', 'api', 'admin', 'national-center', '1'), res);
        const deleted = await deleteNationalCenter(1);
        expect(deleted).toEqual(res);
      });
    });
  });

  describe('feedback survey definitions', () => {
    const url = join('/', 'api', 'admin', 'feedback-survey-definitions');

    it('lists surveys', async () => {
      const payload = { active: [], closed: [], pages: {} };
      fetchMock.get(url, payload);

      expect(await getFeedbackSurveyDefinitions()).toEqual(payload);
    });

    it('creates a survey', async () => {
      const survey = {
        pageId: 'qa-dashboard', startDate: '2026-10-20', endDate: '2026-11-20', question: 'Q?',
      };
      fetchMock.post(url, { id: 1, ...survey });

      expect(await createFeedbackSurveyDefinition(survey)).toEqual({ id: 1, ...survey });
      expect(JSON.parse(fetchMock.lastOptions().body)).toEqual(survey);
    });

    it('closes a survey', async () => {
      fetchMock.put(join(url, '4', 'close'), { id: 4, status: 'closed' });

      expect(await closeFeedbackSurveyDefinition(4)).toEqual({ id: 4, status: 'closed' });
    });

    it('reopens a survey with dates', async () => {
      const dates = { startDate: '2026-10-21', endDate: '2026-10-31' };
      fetchMock.put(join(url, '4', 'reopen'), { id: 4, status: 'active' });

      expect(await reopenFeedbackSurveyDefinition(4, dates)).toEqual({ id: 4, status: 'active' });
      expect(JSON.parse(fetchMock.lastOptions().body)).toEqual(dates);
    });
  });
});
