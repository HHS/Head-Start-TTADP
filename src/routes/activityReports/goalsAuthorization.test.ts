import type { Request, Response } from 'express';
import request from 'supertest';
import { GOAL_STATUS } from '../../constants';
import SCOPES from '../../middleware/scopeConstants';
import db from '../../models';
import { getUserReadRegions } from '../../services/accessValidation';
import { currentUserId } from '../../services/currentUser';
import { userById } from '../../services/users';
import { createRecipient, createRegion, getUniqueId } from '../../testUtils';
import { getGoals } from './handlers';

jest.mock('../../services/accessValidation', () => ({
  ...jest.requireActual('../../services/accessValidation'),
  getUserReadRegions: jest.fn(),
}));
jest.mock('../../services/currentUser', () => ({
  ...jest.requireActual('../../services/currentUser'),
  currentUserId: jest.fn(),
}));
jest.mock('../../services/users', () => ({
  ...jest.requireActual('../../services/users'),
  userById: jest.fn(),
}));
jest.mock('axios');
jest.mock('smartsheet');
// openid-client and jose ship as ESM, which Jest cannot load; the login flow is not under test here.
jest.mock('openid-client', () => ({}));
jest.mock('../../middleware/jwkKeyManager', () => ({ getPrivateJwk: jest.fn() }));

const { Goal, Grant, GrantReplacements, GrantRelationshipToActive, Recipient, Region, sequelize } =
  db;

const callGetGoals = async (grantIds: unknown) => {
  const req = { query: { grantIds } };
  const res = { sendStatus: jest.fn(), json: jest.fn() };
  await getGoals(req as unknown as Request, res as unknown as Response);
  return res;
};

describe('GET /api/activity-reports/goals authorization', () => {
  let regions;
  let recipients;
  let grants;
  let goals;
  let initialized = false;

  beforeAll(async () => {
    await sequelize.transaction(async () => {
      regions = await Promise.all([
        createRegion({ id: getUniqueId() }),
        createRegion({ id: getUniqueId() }),
      ]);
      recipients = await Promise.all([createRecipient({}), createRecipient({})]);
      // grants[0] and grants[1] are in the caller's region for two different recipients;
      // grants[2] is in a region the caller cannot read.
      grants = await Promise.all(
        [
          [regions[0], recipients[0]],
          [regions[0], recipients[1]],
          [regions[1], recipients[0]],
        ].map(([region, recipient]) =>
          Grant.create(
            {
              id: getUniqueId(),
              number: `goals-auth-${getUniqueId()}`,
              status: region === regions[0] ? 'Active' : 'Inactive',
              regionId: region.id,
              recipientId: recipient.id,
            },
            { hooks: false }
          )
        )
      );
      await GrantReplacements.create({
        replacingGrantId: grants[0].id,
        replacedGrantId: grants[2].id,
      });
      await GrantRelationshipToActive.refresh();
      goals = await Promise.all(
        grants.map((grant, index) =>
          Goal.create(
            {
              name: `Goals authorization regression ${index}`,
              status: GOAL_STATUS.IN_PROGRESS,
              grantId: grant.id,
              isFromSmartsheetTtaPlan: false,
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
    jest.mocked(userById).mockResolvedValue({
      permissions: [{ regionId: regions[0].id, scopeId: SCOPES.READ_WRITE_REPORTS }],
    });
    jest.mocked(getUserReadRegions).mockResolvedValue([regions[0].id]);
  });

  afterAll(async () => {
    try {
      if (initialized) {
        await sequelize.transaction(async () => {
          await Goal.unscoped().destroy({
            where: { id: goals.map((goal) => goal.id) },
            force: true,
            hooks: false,
          });
          await GrantReplacements.destroy({ where: { replacingGrantId: grants[0].id } });
          await Grant.destroy({ where: { id: grants.map((grant) => grant.id) }, hooks: false });
          await GrantRelationshipToActive.refresh();
          await Recipient.destroy({
            where: { id: recipients.map((recipient) => recipient.id) },
            hooks: false,
          });
          await Region.destroy({ where: { id: regions.map((region) => region.id) } });
        });
      }
    } finally {
      await sequelize.close();
    }
  });

  it('returns goals for grants in a region the caller can read', async () => {
    const res = await callGetGoals([String(grants[0].id), String(grants[1].id)]);
    expect(res.sendStatus).not.toHaveBeenCalled();
    const names = res.json.mock.calls[0][0].map((goal) => goal.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'Goals authorization regression 0',
        'Goals authorization regression 1',
      ])
    );
    expect(names).not.toContain('Goals authorization regression 2');
  });

  it('accepts a single grant id', async () => {
    const res = await callGetGoals(String(grants[0].id));
    expect(res.sendStatus).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalled();
  });

  it('includes a predecessor goal when the caller can read its region too', async () => {
    jest.mocked(getUserReadRegions).mockResolvedValue(regions.map(({ id }) => id));
    const res = await callGetGoals(String(grants[0].id));
    expect(res.json.mock.calls[0][0].map((goal) => goal.name)).toContain(
      'Goals authorization regression 2'
    );
  });

  it('denies a grant in a region the caller cannot read', async () => {
    const res = await callGetGoals(String(grants[2].id));
    expect(res.sendStatus).toHaveBeenCalledWith(403);
    expect(res.json).not.toHaveBeenCalled();
  });

  it('denies a mixed list without returning partial results', async () => {
    const res = await callGetGoals([String(grants[0].id), String(grants[2].id)]);
    expect(res.sendStatus).toHaveBeenCalledWith(403);
    expect(res.json).not.toHaveBeenCalled();
  });

  it('denies a list that includes a grant id that does not exist', async () => {
    const res = await callGetGoals([String(grants[0].id), String(getUniqueId())]);
    expect(res.sendStatus).toHaveBeenCalledWith(403);
    expect(res.json).not.toHaveBeenCalled();
  });

  it.each([
    ['missing', undefined],
    ['empty', []],
    ['non-numeric', 'abc'],
    ['fractional', '1.5'],
    ['negative', '-1'],
    ['a malformed id in a list', ['1', 'abc']],
  ])('rejects %s grant ids with 400', async (_description, grantIds) => {
    const res = await callGetGoals(grantIds);
    expect(res.sendStatus).toHaveBeenCalledWith(400);
    expect(res.json).not.toHaveBeenCalled();
  });

  it('lets an administrator read goals in any region', async () => {
    jest.mocked(userById).mockResolvedValue({
      permissions: [{ regionId: regions[0].id, scopeId: SCOPES.ADMIN }],
    });
    const res = await callGetGoals(String(grants[2].id));
    expect(res.sendStatus).not.toHaveBeenCalled();
    expect(res.json.mock.calls[0][0].map((goal) => goal.name)).toContain(
      'Goals authorization regression 2'
    );
  });

  it('rejects unauthenticated requests through the mounted route', async () => {
    jest.mocked(currentUserId).mockResolvedValue(undefined);
    // eslint-disable-next-line global-require
    const app = require('../../app').default;
    const res = await request(app).get(`/api/activity-reports/goals?grantIds=${grants[0].id}`);
    expect(res.statusCode).toBe(401);
  });
});
