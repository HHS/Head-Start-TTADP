import express from 'express';
import { QueryTypes } from 'sequelize';
import request from 'supertest';
import SCOPES from '../../middleware/scopeConstants';
import db from '../../models';
import { getCitationsByGrantIds } from '../../services/citations';
import { currentUserId } from '../../services/currentUser';
import { userById } from '../../services/users';
import { createRecipient, createRegion, getUniqueId } from '../../testUtils';
import { getCitationsByGrants } from './handlers';
import router from './index';

jest.mock('../../services/currentUser', () => ({
  ...jest.requireActual('../../services/currentUser'),
  currentUserId: jest.fn(),
}));
jest.mock('../../services/users', () => ({
  ...jest.requireActual('../../services/users'),
  userById: jest.fn(),
}));
// The citation query itself is covered in services/citations.test.js; this suite checks
// which requests are allowed to reach it, using real grant rows.
jest.mock('../../services/citations', () => ({
  ...jest.requireActual('../../services/citations'),
  getCitationsByGrantIds: jest.fn(),
}));

const { Grant, Recipient, Region, sequelize } = db;

describe('GET /api/citations/region/:regionId grant region authorization', () => {
  let regions;
  let recipient;
  let grants;
  let initialized = false;

  const callGetCitations = async (regionId: number, grantIds: unknown) => {
    const req = {
      params: { regionId: String(regionId) },
      query: { grantIds, reportStartDate: '2024-10-01' },
    };
    const res = {
      sendStatus: jest.fn(),
      status: jest.fn().mockReturnThis(),
      send: jest.fn(),
    };
    await getCitationsByGrants(req, res);
    return res;
  };

  const userWith = (scopeId: number, regionId = regions[0].id) => ({
    id: 1,
    permissions: [{ regionId, scopeId }],
  });

  beforeAll(async () => {
    await sequelize.transaction(async () => {
      regions = await Promise.all([
        createRegion({ id: getUniqueId() }),
        createRegion({ id: getUniqueId() }),
      ]);
      recipient = await createRecipient({});
      // grants[0] is in the caller's region; grants[1] is in a region the caller cannot use.
      grants = await Promise.all(
        regions.map((region) =>
          Grant.create(
            {
              id: getUniqueId(),
              number: `citations-auth-${getUniqueId()}`,
              regionId: region.id,
              recipientId: recipient.id,
            },
            { hooks: false }
          )
        )
      );
    });
    initialized = true;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(currentUserId).mockResolvedValue(1);
    // never rely on whichever user happens to have id 1 in the shared database
    jest.mocked(userById).mockResolvedValue(userWith(SCOPES.READ_WRITE_REPORTS));
    jest.mocked(getCitationsByGrantIds).mockResolvedValue([]);
  });

  afterAll(async () => {
    try {
      if (initialized) {
        await sequelize.transaction(async () => {
          await Grant.destroy({ where: { id: grants.map((grant) => grant.id) }, hooks: false });
          await Recipient.destroy({ where: { id: recipient.id }, hooks: false });
          await Region.destroy({ where: { id: regions.map((region) => region.id) } });
        });
      }
    } finally {
      await sequelize.close();
    }
  });

  it('reads citations for an authorized grant inside a repeatable-read transaction', async () => {
    const app = express();
    app.use('/api/citations', router);
    let isolation: string;
    jest.mocked(getCitationsByGrantIds).mockImplementationOnce(async () => {
      const [row] = await sequelize.query('SHOW transaction_isolation', {
        type: QueryTypes.SELECT,
      });
      isolation = row.transaction_isolation;
      return [];
    });

    await request(app)
      .get(`/api/citations/region/${regions[0].id}`)
      .query({ grantIds: grants[0].id, reportStartDate: '2024-10-01' })
      .expect(200, []);
    expect(isolation).toBe('repeatable read');
    expect(getCitationsByGrantIds).toHaveBeenCalledWith([grants[0].id], '2024-10-01');
  });

  it('denies a grant from another region requested under the caller own region', async () => {
    const res = await callGetCitations(regions[0].id, String(grants[1].id));
    expect(res.sendStatus).toHaveBeenCalledWith(403);
    expect(getCitationsByGrantIds).not.toHaveBeenCalled();
  });

  it('denies a mixed list without returning partial results', async () => {
    const res = await callGetCitations(regions[0].id, [String(grants[0].id), String(grants[1].id)]);
    expect(res.sendStatus).toHaveBeenCalledWith(403);
    expect(getCitationsByGrantIds).not.toHaveBeenCalled();
  });

  it('denies a list that includes a grant id that does not exist', async () => {
    const res = await callGetCitations(regions[0].id, [
      String(grants[0].id),
      String(getUniqueId()),
    ]);
    expect(res.sendStatus).toHaveBeenCalledWith(403);
    expect(getCitationsByGrantIds).not.toHaveBeenCalled();
  });

  it('denies a request for a region the caller cannot write in', async () => {
    const res = await callGetCitations(regions[1].id, String(grants[1].id));
    expect(res.sendStatus).toHaveBeenCalledWith(403);
    expect(getCitationsByGrantIds).not.toHaveBeenCalled();
  });

  it.each([
    ['write TTA requests', SCOPES.READ_WRITE_TTA_REQUESTS],
    ['review TTA requests', SCOPES.REVIEW_TTA_REQUESTS],
  ])('applies the same grant region check to a user who can %s', async (_description, scopeId) => {
    jest.mocked(userById).mockResolvedValue(userWith(scopeId));

    const allowed = await callGetCitations(regions[0].id, String(grants[0].id));
    expect(allowed.status).toHaveBeenCalledWith(200);

    const denied = await callGetCitations(regions[0].id, String(grants[1].id));
    expect(denied.sendStatus).toHaveBeenCalledWith(403);
    expect(getCitationsByGrantIds).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a SQL fragment', '1) UNION SELECT 1--'],
    ['a numeric prefix', '1abc'],
    ['a fractional id', '1.5'],
  ])('rejects %s with 400 before any lookup', async (_description, grantId) => {
    const res = await callGetCitations(regions[0].id, grantId);
    expect(res.sendStatus).toHaveBeenCalledWith(400);
    expect(getCitationsByGrantIds).not.toHaveBeenCalled();
  });
});
