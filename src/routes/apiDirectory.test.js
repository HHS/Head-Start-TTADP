import request from 'supertest';
import SCOPES from '../middleware/scopeConstants';
import db, { Permission, User } from '../models';

jest.mock('../middleware/authMiddleware', () => ({
  __esModule: true,
  default: (_req, _res, next) => next(),
  login: jest.fn(),
  getAccessToken: jest.fn(),
  getUserInfo: jest.fn(),
  logoutOidc: jest.fn((req, res) => res.status(204).end()),
}));

jest.mock('../middleware/jwkKeyManager', () => ({
  __esModule: true,
  getPrivateJwk: jest.fn().mockResolvedValue({
    kty: 'RSA',
    kid: 'test',
    n: 'test',
    e: 'AQAB',
  }),
}));

// Stand-in routers that echo the body they receive, so tests can check what the
// sanitizer middleware in apiDirectory lets through to the handlers
jest.mock('./admin', () => {
  const express = require('express');
  const router = express.Router();
  router.post('/alerts', (req, res) => res.json(req.body));
  return { __esModule: true, default: router };
});

jest.mock('./topics', () => {
  const express = require('express');
  const router = express.Router();
  router.post('/', (req, res) => res.json(req.body));
  return { __esModule: true, default: router };
});

jest.mock('../services/users');
jest.mock('axios');
jest.mock('smartsheet');

/* eslint-disable global-require */
const app = require('../app').default || require('../app');

const mockUser = {
  id: 110110,
  hsesUserId: '110110',
  hsesUsername: 'user110110',
  homeRegionId: 1,
  permissions: [
    { userId: 110110, regionId: 5, scopeId: SCOPES.READ_WRITE_REPORTS },
    { userId: 110110, regionId: 6, scopeId: SCOPES.READ_WRITE_REPORTS },
    { userId: 110110, regionId: 14, scopeId: SCOPES.SITE_ACCESS },
  ],
  lastLogin: new Date(),
};

describe('apiDirectory tests', () => {
  beforeAll(async () => {
    await User.create(mockUser, { include: [{ model: Permission, as: 'permissions' }] });
    process.env.NODE_ENV = 'test';
    process.env.BYPASS_AUTH = 'true';
    process.env.CURRENT_USER_ID = 110110;
  });

  afterAll(async () => {
    await User.destroy({ where: { id: mockUser.id } });
    await db.sequelize.close();
  });

  it('tests an unknown route', async () => {
    const res = await request(app).get('/api/unknown');
    expect(res.statusCode).toBe(404);
  });

  it('tests the logout route', async () => {
    const res = await request(app).get('/api/logout');
    expect(res.statusCode).toBe(204);
  });

  it('sets Content-Type header to application/json for successful responses', async () => {
    const res = await request(app).get('/api/unknown');
    // Even though this is a 404, the middleware sets Content-Type for all responses
    expect(res.headers['content-type']).toMatch(/application\/json/);
  });

  it('sets Content-Type header for 404 responses', async () => {
    const res = await request(app).get('/api/unknown-route');
    expect(res.statusCode).toBe(404);
    expect(res.headers['content-type']).toMatch(/application\/json/);
  });

  it('returns the current user data from /api/user endpoint', async () => {
    const { userById } = require('../services/users');
    const mockUserData = {
      id: 110110,
      hsesUsername: 'user110110',
      toJSON: jest.fn().mockReturnValue({
        id: 110110,
        hsesUsername: 'user110110',
      }),
    };
    userById.mockResolvedValue(mockUserData);

    const res = await request(app).get('/api/user');
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      id: 110110,
      hsesUsername: 'user110110',
    });
    expect(mockUserData.toJSON).toHaveBeenCalled();
  });

  it('handles errors in /api/user endpoint', async () => {
    const { userById } = require('../services/users');
    const testError = new Error('User not found');
    userById.mockRejectedValue(testError);

    const res = await request(app).get('/api/user');
    // The error handler will return a status code (typically 500 or similar)
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
  });

  describe('request body sanitization', () => {
    const body = {
      message:
        '<p>Please <a href="https://example.com/signup" target="_blank">sign up</a></p><script>alert(1)</script>',
    };

    it('keeps links but removes scripts on the admin site alerts route', async () => {
      const res = await request(app).post('/api/admin/alerts').send(body);
      expect(res.statusCode).toBe(200);
      expect(res.body.message).toContain('<a href="https://example.com/signup"');
      expect(res.body.message).toContain('sign up</a>');
      expect(res.body.message).not.toContain('<script');
    });

    it('removes links and scripts on other routes', async () => {
      const res = await request(app).post('/api/topic').send(body);
      expect(res.statusCode).toBe(200);
      expect(res.body.message).toBe('<p>Please sign up</p>');
    });
  });
});
