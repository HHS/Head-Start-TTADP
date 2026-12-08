import {} from 'dotenv/config';
import { FORBIDDEN, UNAUTHORIZED } from 'http-codes';
import { auditLogger, hashForLogging } from '../logger';
import db, { Permission, User } from '../models';
import { getAccessToken, getMissingLoginState, getUserInfo, logoutOidc } from './authMiddleware';
import SCOPES from './scopeConstants';

jest.mock('openid-client', () => {
  /* eslint-disable global-require */
  const { URL } = require('node:url');
  const moduleAsClient = {
    discovery: jest.fn(async () => ({})),
    allowInsecureRequests: {},
    PrivateKeyJwt: jest.fn(() => ({})),
    randomState: jest.fn(() => 'state'),
    randomNonce: jest.fn(() => 'nonce'),
    randomPKCECodeVerifier: jest.fn(() => 'verifier'),
    calculatePKCECodeChallenge: jest.fn(async () => 'challenge'),
    buildAuthorizationUrl: jest.fn(() => new URL('https://auth.example/authorize?x=1')),
    authorizationCodeGrant: jest.fn(async () => ({
      access_token: 'fake-access',
      id_token: 'fake-id',
      token_type: 'Bearer',
      expires_in: 3600,
      scope: 'openid',
      claims: () => ({
        sub: 'user-123',
        email: 'user@example.com',
        given_name: 'Test',
        family_name: 'User',
        userId: '123',
        roles: [],
        aal: 'urn:gov:gsa:ac:classes:sp:PasswordProtectedTransport:duo',
        iss: 'https://hses.ohs.acf.hhs.gov/oidc',
        sid: 'session-id',
        nonce: 'nonce',
        jti: 'token-id',
      }),
    })),
    fetchUserInfo: jest.fn(async () => ({
      sub: 'user-123',
      email: 'user@example.com',
      given_name: 'Test',
      family_name: 'User',
      userId: '123',
      roles: [],
    })),
    buildEndSessionUrl: jest.fn(() => new URL('https://auth.example/logout')),
  };
  return { __esModule: true, ...moduleAsClient };
});

jest.mock('./jwkKeyManager', () => ({
  __esModule: true,
  getPrivateJwk: jest.fn(async () => ({
    kty: 'RSA',
    kid: 'test',
    n: 'n',
    e: 'AQAB',
  })),
}));

jest.mock('../lib/apiErrorHandler', () => ({
  __esModule: true,
  default: jest.fn(async () => {}),
}));

/* eslint-disable global-require */
const { default: authMiddleware, login } = require('./authMiddleware');

const mockUser = {
  id: 66349,
  name: 'Auth Middleware',
  hsesUserId: '66349',
  hsesUsername: 'auth.middleware',
  permissions: [{ userId: 66349, regionId: 14, scopeId: SCOPES.SITE_ACCESS }],
  lastLogin: new Date(),
};

const unAuthdUser = {
  id: 663491,
  name: 'unAuth Middleware',
  hsesUserId: '663491',
  hsesUsername: 'unauth.middleware',
  permissions: [],
  lastLogin: new Date(),
};

describe('authMiddleware', () => {
  const ORIGINAL_ENV = process.env;

  beforeEach(() => {
    process.env = {
      ...ORIGINAL_ENV,
      AUTH_BASE: 'http://auth.local',
      AUTH_CLIENT_ID: 'client-local',
      REDIRECT_URI_HOST: 'http://localhost:3000',
      TTA_SMART_HUB_URI: 'http://localhost:3000',
    };
    jest.clearAllMocks();
  });

  afterAll(async () => {
    process.env = ORIGINAL_ENV;
    await User.destroy({ where: { id: [mockUser.id, unAuthdUser.id] }, individualHooks: true });
    await db.sequelize.close();
  });

  const setupUser = async (user) => {
    await User.destroy({ where: { id: user.id } });
    await User.create(user, { include: [{ model: Permission, as: 'permissions' }] });
  };
  const destroyUser = async (user) => User.destroy({ where: { id: user.id } });

  it('should allow access if user data is present', async () => {
    process.env.CURRENT_USER_ID = 66349;
    await setupUser(mockUser);

    const mockNext = jest.fn();
    const mockSession = jest.fn();
    mockSession.userId = mockUser.id;
    const mockRequest = {
      path: '/api/endpoint',
      session: mockSession,
    };
    const mockResponse = {
      redirect: jest.fn(),
      sendStatus: jest.fn(),
    };
    await authMiddleware(mockRequest, mockResponse, mockNext);
    expect(mockResponse.redirect).not.toHaveBeenCalled();
    expect(mockNext).toHaveBeenCalled();
    await destroyUser(mockUser);
  });

  it('should send 401 if user data is not present', async () => {
    process.env.NODE_ENV = 'test';
    process.env.BYPASS_AUTH = 'false';

    const next = jest.fn();
    const req = {
      path: '/api/endpoint',
      session: {},
      headers: { referer: 'http://localhost:3000' },
    };
    const res = { redirect: jest.fn(), sendStatus: jest.fn() };

    await authMiddleware(req, res, next);
    expect(res.redirect).not.toHaveBeenCalled();
    expect(res.sendStatus).toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it('login should redirect to IdP', async () => {
    const req = { path: '/api/login', session: {}, headers: { referer: 'http://localhost:3000' } };
    const res = { redirect: jest.fn(), sendStatus: jest.fn() };

    await login(req, res);
    expect(res.redirect).toHaveBeenCalled();
    expect(req.session.referrerPath).toBe('/');
  });

  it('login sets referrerPath to empty string if no referrer', async () => {
    const req = { path: '/api/login', session: {}, headers: {} };
    const res = { redirect: jest.fn(), sendStatus: jest.fn() };

    await login(req, res);
    expect(req.session.referrerPath).toBe('');
  });

  it('login keeps the query string in referrerPath', async () => {
    const req = {
      path: '/api/login',
      session: {},
      headers: { referer: 'http://localhost:3000/cli/authorize?code=WDJBMJHT' },
    };
    const res = { redirect: jest.fn(), sendStatus: jest.fn() };

    await login(req, res);
    expect(req.session.referrerPath).toBe('/cli/authorize?code=WDJBMJHT');
    expect(res.redirect).toHaveBeenCalled();
  });

  describe('return path across logout', () => {
    const returnCookie = (value) => `other=1; postLogoutReturnPath=${encodeURIComponent(value)}`;

    it('logoutOidc stores the page the user logged out from', async () => {
      const req = {
        headers: { referer: 'http://localhost:3000/activity-reports?region.in[]=1' },
        session: { destroy: jest.fn((cb) => cb?.()) },
      };
      const res = { redirect: jest.fn(), clearCookie: jest.fn(), cookie: jest.fn() };

      await logoutOidc(req, res);

      expect(res.cookie).toHaveBeenCalledWith(
        'postLogoutReturnPath',
        '/activity-reports?region.in[]=1',
        expect.objectContaining({ path: '/api/login', httpOnly: true, sameSite: 'lax' })
      );
    });

    it('logoutOidc does not store an unsafe referrer', async () => {
      const req = {
        headers: { referer: 'https://evil.example/activity-reports' },
        session: { destroy: jest.fn((cb) => cb?.()) },
      };
      const res = { redirect: jest.fn(), clearCookie: jest.fn(), cookie: jest.fn() };

      await logoutOidc(req, res);

      expect(res.cookie).not.toHaveBeenCalled();
    });

    it('login from /logout returns to the page the user logged out from', async () => {
      const req = {
        path: '/api/login',
        session: {},
        headers: {
          referer: 'http://localhost:3000/logout',
          cookie: returnCookie('/activity-reports?region.in[]=1'),
        },
      };
      const res = { redirect: jest.fn(), clearCookie: jest.fn() };

      await login(req, res);

      expect(req.session.referrerPath).toBe('/activity-reports?region.in[]=1');
      expect(res.clearCookie).toHaveBeenCalledWith(
        'postLogoutReturnPath',
        expect.objectContaining({ path: '/api/login' })
      );
    });

    it('login prefers a valid referrer over the stored logout page', async () => {
      const req = {
        path: '/api/login',
        session: {},
        headers: {
          referer: 'http://localhost:3000/recipient-tta-records',
          cookie: returnCookie('/activity-reports'),
        },
      };
      const res = { redirect: jest.fn(), clearCookie: jest.fn() };

      await login(req, res);

      expect(req.session.referrerPath).toBe('/recipient-tta-records');
      expect(res.clearCookie).toHaveBeenCalled();
    });

    it.each(['//evil.example', '/logout', 'https://evil.example/x', '%E0%A4%A'])(
      'login ignores an unsafe stored logout page (%s)',
      async (value) => {
        const req = {
          path: '/api/login',
          session: {},
          headers: {
            referer: 'http://localhost:3000/logout',
            cookie: `postLogoutReturnPath=${value}`,
          },
        };
        const res = { redirect: jest.fn(), clearCookie: jest.fn() };

        await login(req, res);

        expect(req.session.referrerPath).toBe('');
        expect(res.clearCookie).toHaveBeenCalled();
      }
    );
  });

  it('login does not throw on a malformed referrer', async () => {
    const req = { path: '/api/login', session: {}, headers: { referer: 'not a url' } };
    const res = { redirect: jest.fn(), sendStatus: jest.fn() };

    await login(req, res);
    expect(req.session.referrerPath).toBe('');
    expect(res.redirect).toHaveBeenCalled();
  });

  it('bypass authorization if variables are set for UAT or accessibility testing', async () => {
    // auth is bypassed if non-prod NODE_ENV and BYPASS_AUTH = 'true', needed for cucumber and axe
    const user = { ...mockUser, id: 777, hsesUserId: '777' };
    await setupUser(user);
    process.env.NODE_ENV = 'development';
    process.env.BYPASS_AUTH = 'true';
    process.env.CURRENT_USER_ID = '777';

    const next = jest.fn();
    const req = { path: '/api/endpoint', session: {} };
    const res = { redirect: jest.fn(), sendStatus: jest.fn() };

    await authMiddleware(req, res, next);
    expect(res.redirect).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalled();
    await destroyUser(user);
  });

  it('requires auth in production even if BYPASS_AUTH=true', async () => {
    process.env.NODE_ENV = 'production';
    process.env.BYPASS_AUTH = 'true';

    const next = jest.fn();
    const req = { path: '/api/endpoint', session: {} };
    const res = { redirect: jest.fn(), sendStatus: jest.fn() };

    await authMiddleware(req, res, next);
    expect(res.redirect).not.toHaveBeenCalled();
    expect(res.sendStatus).toHaveBeenCalledWith(UNAUTHORIZED);
    expect(next).not.toHaveBeenCalled();
  });

  it('returns 403 if user lacks SITE_ACCESS', async () => {
    await setupUser(unAuthdUser);
    process.env.CURRENT_USER_ID = String(unAuthdUser.id);

    const next = jest.fn();
    const req = { path: '/api/endpoint', session: { userId: unAuthdUser.id } };
    const res = { redirect: jest.fn(), sendStatus: jest.fn() };

    await authMiddleware(req, res, next);
    expect(res.redirect).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
    expect(res.sendStatus).toHaveBeenCalledWith(FORBIDDEN);
    await destroyUser(unAuthdUser);
  });

  it('no-op if headers already sent', async () => {
    const next = jest.fn();
    const req = { path: '/api/endpoint', session: {} };
    const res = { headersSent: true, redirect: jest.fn(), sendStatus: jest.fn() };

    await authMiddleware(req, res, next);
    expect(res.redirect).not.toHaveBeenCalled();
    expect(res.sendStatus).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it('getAccessToken: returns access token and stores claims & id_token in session', async () => {
    const req = {
      originalUrl: '/oauth2-client/login/oauth2/code/?code=abc&state=state',
      protocol: 'http',
      get: () => 'localhost:3000',
      session: {
        pkce: { codeVerifier: 'verifier', state: 'state', nonce: 'nonce' },
      },
    };

    const token = await getAccessToken(req);

    expect(token).toBe('fake-access');
    expect(req.session.claims).toEqual({
      sub: 'user-123',
      email: 'user@example.com',
      given_name: 'Test',
      family_name: 'User',
      userId: '123',
      roles: [],
      aal: 'urn:gov:gsa:ac:classes:sp:PasswordProtectedTransport:duo',
      iss: 'https://hses.ohs.acf.hhs.gov/oidc',
      sid: 'session-id',
      nonce: 'nonce',
      jti: 'token-id',
    });
    expect(req.session.id_token).toBe('fake-id');

    // sanity: our mocked client was invoked with the PKCE checks
    const oc = require('openid-client');
    expect(oc.authorizationCodeGrant).toHaveBeenCalledWith(
      expect.anything(), // issuerConfig
      expect.any(URL), // currentUrl
      expect.objectContaining({
        pkceCodeVerifier: 'verifier',
        expectedState: 'state',
        expectedNonce: 'nonce',
        idTokenExpected: true,
      })
    );
  });

  it('getAccessToken: does not log raw tokens or PII/session claims', async () => {
    const infoSpy = jest.spyOn(auditLogger, 'info');
    const req = {
      originalUrl: '/oauth2-client/login/oauth2/code/?code=abc&state=state',
      protocol: 'http',
      get: () => 'localhost:3000',
      session: {
        pkce: { codeVerifier: 'verifier', state: 'state', nonce: 'nonce' },
      },
    };

    await getAccessToken(req);

    expect(infoSpy).toHaveBeenCalledWith('Token Endpoint Response received', {
      token_type: 'Bearer',
      expires_in: 3600,
      scope: 'openid',
    });
    expect(infoSpy).toHaveBeenCalledWith('ID Token Claims', {
      aal: 'urn:gov:gsa:ac:classes:sp:PasswordProtectedTransport:duo',
      iss: 'https://hses.ohs.acf.hhs.gov/oidc',
      subHash: hashForLogging('user-123'),
    });

    const loggedValues = infoSpy.mock.calls.map((call) => JSON.stringify(call));
    expect(loggedValues.join('\n')).not.toMatch(/fake-access|fake-id|user@example\.com/);
    expect(loggedValues.join('\n')).not.toMatch(/"sub"|"sid"|"nonce"|"jti"/);

    infoSpy.mockRestore();
  });

  it('getAccessToken: sanitizes the error on failure (no raw cause/response leaked)', async () => {
    const errorSpy = jest.spyOn(auditLogger, 'error');
    const oc = require('openid-client');

    class FakeResponseBodyError extends Error {
      constructor() {
        super('invalid_grant');
        this.name = 'ResponseBodyError';
        this.cause = { error: 'invalid_grant', error_description: 'leaked-secret-detail' };
        this.response = { status: 400 };
      }
    }
    oc.authorizationCodeGrant.mockRejectedValueOnce(new FakeResponseBodyError());

    const req = {
      originalUrl: '/oauth2-client/login/oauth2/code/?code=abc&state=state',
      protocol: 'http',
      get: () => 'localhost:3000',
      session: {
        pkce: { codeVerifier: 'verifier', state: 'state', nonce: 'nonce' },
      },
    };

    await getAccessToken(req);

    expect(errorSpy).toHaveBeenCalledWith(expect.any(String), {
      name: 'ResponseBodyError',
      message: 'invalid_grant',
      stack: expect.any(String),
    });
    const loggedValues = errorSpy.mock.calls.map((call) => JSON.stringify(call));
    expect(loggedValues.join('\n')).not.toMatch(/leaked-secret-detail|"cause"|"response"/);

    errorSpy.mockRestore();
  });

  describe('missing login state', () => {
    const fullPkce = { codeVerifier: 'verifier', state: 'state', nonce: 'nonce' };
    const callbackReq = (session) => ({
      originalUrl: '/oauth2-client/login/oauth2/code/?code=abc&state=state',
      protocol: 'http',
      get: () => 'localhost:3000',
      session,
    });

    it.each([
      ['no session', undefined, 'missing_session'],
      ['no pkce', {}, 'missing_pkce'],
      ['no codeVerifier', { pkce: { state: 'state', nonce: 'nonce' } }, 'missing_code_verifier'],
      ['no state', { pkce: { codeVerifier: 'verifier', nonce: 'nonce' } }, 'missing_state'],
      ['no nonce', { pkce: { codeVerifier: 'verifier', state: 'state' } }, 'missing_nonce'],
    ])('getMissingLoginState: reports %s', (_name, session, reason) => {
      expect(getMissingLoginState({ session })).toBe(reason);
    });

    it('getMissingLoginState: returns undefined when all login state is present', () => {
      expect(getMissingLoginState({ session: { pkce: fullPkce } })).toBeUndefined();
    });

    it.each([
      ['no session', undefined, 'missing_session'],
      ['no pkce', {}, 'missing_pkce'],
      ['no codeVerifier', { pkce: { state: 'state', nonce: 'nonce' } }, 'missing_code_verifier'],
      ['no state', { pkce: { codeVerifier: 'verifier', nonce: 'nonce' } }, 'missing_state'],
      ['no nonce', { pkce: { codeVerifier: 'verifier', state: 'state' } }, 'missing_nonce'],
    ])(
      'getAccessToken: guards before reading pkce and logs the reason (%s)',
      async (_name, session, reason) => {
        const errorSpy = jest.spyOn(auditLogger, 'error');
        const oc = require('openid-client');

        const token = await getAccessToken(callbackReq(session));

        expect(token).toBeUndefined();
        expect(errorSpy).toHaveBeenCalledTimes(1);
        // The guard's own log line, not the catch block's "Failed to get access token", which
        // is what the pre-fix code logged after throwing a TypeError on the pkce read.
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('missing login state'), {
          reason,
        });
        expect(errorSpy).not.toHaveBeenCalledWith(
          expect.stringContaining('Failed to get access token'),
          expect.anything()
        );
        expect(oc.authorizationCodeGrant).not.toHaveBeenCalled();

        errorSpy.mockRestore();
      }
    );
  });

  it('getAccessToken: returns undefined on error', async () => {
    const oc = require('openid-client');
    oc.authorizationCodeGrant.mockRejectedValueOnce(new Error('boom'));

    const req = {
      originalUrl: '/oauth2-client/login/oauth2/code/?code=abc&state=state',
      protocol: 'http',
      get: () => 'localhost:3000',
      session: {
        pkce: { codeVerifier: 'verifier', state: 'state', nonce: 'nonce' },
      },
    };

    const token = await getAccessToken(req);
    expect(token).toBeUndefined();
  });

  it('getUserInfo: returns user info for valid access token and subject', async () => {
    const info = await getUserInfo('fake-access', 'user-123');
    expect(info).toEqual({
      sub: 'user-123',
      email: 'user@example.com',
      given_name: 'Test',
      family_name: 'User',
      userId: '123',
      roles: [],
    });

    const oc = require('openid-client');
    expect(oc.fetchUserInfo).toHaveBeenCalledWith(expect.anything(), 'fake-access', 'user-123');
  });

  it('getUserInfo: does not log PII from the userinfo response', async () => {
    const infoSpy = jest.spyOn(auditLogger, 'info');

    await getUserInfo('fake-access', 'user-123');

    expect(infoSpy).toHaveBeenCalledWith('UserInfo Response received', {
      subHash: hashForLogging('user-123'),
    });
    const loggedValues = infoSpy.mock.calls.map((call) => JSON.stringify(call));
    expect(loggedValues.join('\n')).not.toMatch(/user@example\.com|given_name|family_name/);

    infoSpy.mockRestore();
  });

  it('getUserInfo: sanitizes the error on failure (no raw cause/response leaked)', async () => {
    const errorSpy = jest.spyOn(auditLogger, 'error');
    const oc = require('openid-client');

    class FakeWWWAuthError extends Error {
      constructor() {
        super('invalid_token');
        this.name = 'WWWAuthenticateChallengeError';
        this.cause = [{ scheme: 'bearer', parameters: { error: 'invalid_token' } }];
        this.response = { status: 401 };
      }
    }
    oc.fetchUserInfo.mockRejectedValueOnce(new FakeWWWAuthError());

    await getUserInfo('fake-access', 'user-123');

    expect(errorSpy).toHaveBeenCalledWith(expect.any(String), {
      name: 'WWWAuthenticateChallengeError',
      message: 'invalid_token',
      stack: expect.any(String),
    });
    const loggedValues = errorSpy.mock.calls.map((call) => JSON.stringify(call));
    expect(loggedValues.join('\n')).not.toMatch(/"cause"|"response"/);

    errorSpy.mockRestore();
  });

  it('getUserInfo: throws if accessToken or subject missing', async () => {
    await expect(getUserInfo(undefined, 'user-123')).rejects.toThrow(
      'Access token and subject are required'
    );
    await expect(getUserInfo('fake-access', undefined)).rejects.toThrow(
      'Access token and subject are required'
    );
  });

  it('getUserInfo: returns undefined if fetchUserInfo fails', async () => {
    const oc = require('openid-client');
    oc.fetchUserInfo.mockRejectedValueOnce(new Error('nope'));

    const result = await getUserInfo('fake-access', 'user-123');
    expect(result).toBeUndefined();
  });

  it('logoutOidc: redirects to IdP end-session URL and clears session (with id_token_hint)', async () => {
    const req = {
      sessionID: 'sid-123',
      session: {
        idToken: 'id-token-abc',
        userId: 42,
        destroy: jest.fn((cb) => cb && cb()),
      },
    };
    const res = { redirect: jest.fn(), clearCookie: jest.fn() };

    await logoutOidc(req, res);

    expect(res.redirect).toHaveBeenCalledWith('https://auth.example/logout');
    expect(res.clearCookie).toHaveBeenCalledWith(
      'session',
      expect.objectContaining({ path: '/', httpOnly: true, sameSite: 'lax' })
    );
    // ensure local session destroy was attempted
    expect(req.session.destroy).toHaveBeenCalled();
  });

  it('logoutOidc: falls back to /logout when end-session is unavailable (headers NOT sent)', async () => {
    const oc = require('openid-client');
    oc.buildEndSessionUrl.mockImplementationOnce(() => {
      throw new Error('end-session down');
    });

    const req = { session: { id_token: 'fake-id', userId: 99 } };
    const res = { redirect: jest.fn(), clearCookie: jest.fn(), headersSent: false };

    await logoutOidc(req, res);

    expect(res.redirect).toHaveBeenCalledWith('/logout');
    // in this branch, middleware does NOT clear session
    expect(req.session).toEqual({ id_token: 'fake-id', userId: 99 });
  });

  it('logoutOidc: sanitizes the error on failure (no raw cause/response leaked)', async () => {
    const warnSpy = jest.spyOn(auditLogger, 'warn');
    const oc = require('openid-client');

    class FakeWWWAuthError extends Error {
      constructor() {
        super('invalid_token');
        this.name = 'WWWAuthenticateChallengeError';
        this.cause = [{ scheme: 'bearer', parameters: { error: 'invalid_token' } }];
        this.response = { status: 401 };
      }
    }
    oc.buildEndSessionUrl.mockImplementationOnce(() => {
      throw new FakeWWWAuthError();
    });

    const req = { session: { id_token: 'fake-id', userId: 99 } };
    const res = { redirect: jest.fn(), clearCookie: jest.fn(), headersSent: false };

    await logoutOidc(req, res);

    expect(warnSpy).toHaveBeenCalledWith(expect.any(String), {
      name: 'WWWAuthenticateChallengeError',
      message: 'invalid_token',
      stack: expect.any(String),
    });
    const loggedValues = warnSpy.mock.calls.map((call) => JSON.stringify(call));
    expect(loggedValues.join('\n')).not.toMatch(/"cause"|"response"/);

    warnSpy.mockRestore();
  });

  it('logoutOidc: if headers already sent, clears session and sends 204', async () => {
    const oc = require('openid-client');
    oc.buildEndSessionUrl.mockImplementationOnce(() => {
      throw new Error('end-session down');
    });

    const req = {
      session: { userId: 777, destroy: jest.fn((cb) => cb && cb()) },
    };
    const res = {
      headersSent: true,
      redirect: jest.fn(),
      clearCookie: jest.fn(),
      sendStatus: jest.fn(),
    };

    await logoutOidc(req, res);

    expect(res.redirect).not.toHaveBeenCalled();
    expect(res.sendStatus).toHaveBeenCalledWith(204);
    expect(req.session.destroy).toHaveBeenCalled();
    expect(res.clearCookie).toHaveBeenCalledWith(
      'session',
      expect.objectContaining({ path: '/', httpOnly: true, sameSite: 'lax' })
    );
  });

  it('login: on error, logs and responds 500 (catch path)', async () => {
    const oc = require('openid-client');
    oc.calculatePKCECodeChallenge.mockRejectedValueOnce(new Error('some error'));

    const req = {
      path: '/api/login',
      headers: { referer: 'http://localhost:3000/some/page' },
      session: {},
    };
    const res = {
      redirect: jest.fn(),
      status: jest.fn().mockReturnThis(),
      send: jest.fn(),
      sendStatus: jest.fn(),
    };

    await login(req, res);

    expect(res.redirect).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.send).toHaveBeenCalledWith('Failed to start login');
    expect(req.session.pkce?.codeVerifier).toBeDefined();
  });

  it('login: sanitizes the error on failure (no raw cause/response leaked)', async () => {
    const errorSpy = jest.spyOn(auditLogger, 'error');
    const oc = require('openid-client');

    class FakeResponseBodyError extends Error {
      constructor() {
        super('discovery_failed');
        this.name = 'ResponseBodyError';
        this.cause = { error: 'server_error', error_description: 'leaked-secret-detail' };
        this.response = { status: 500 };
      }
    }
    oc.calculatePKCECodeChallenge.mockRejectedValueOnce(new FakeResponseBodyError());

    const req = {
      path: '/api/login',
      headers: { referer: 'http://localhost:3000/some/page' },
      session: {},
    };
    const res = {
      redirect: jest.fn(),
      status: jest.fn().mockReturnThis(),
      send: jest.fn(),
      sendStatus: jest.fn(),
    };

    await login(req, res);

    expect(errorSpy).toHaveBeenCalledWith(expect.any(String), {
      name: 'ResponseBodyError',
      message: 'discovery_failed',
      stack: expect.any(String),
    });
    const loggedValues = errorSpy.mock.calls.map((call) => JSON.stringify(call));
    expect(loggedValues.join('\n')).not.toMatch(/leaked-secret-detail|"cause"|"response"/);

    errorSpy.mockRestore();
  });

  it('calls handleErrors when validateUserAuthForAccess throws (catch path)', async () => {
    const req = { path: '/api/endpoint', session: { userId: 42 } };
    const res = { sendStatus: jest.fn(), headersSent: false };
    const next = jest.fn();

    const access = require('../services/accessValidation');
    jest.spyOn(access, 'validateUserAuthForAccess').mockRejectedValue(new Error('kaboom'));

    const handleErrors = require('../lib/apiErrorHandler').default;

    const { default: underTest } = require('./authMiddleware');
    await underTest(req, res, next);

    expect(handleErrors).toHaveBeenCalledTimes(1);
    expect(handleErrors).toHaveBeenCalledWith(req, res, expect.any(Error), 'MIDDLEWARE:AUTH');
    expect(next).not.toHaveBeenCalled();
    expect(res.sendStatus).not.toHaveBeenCalled();
  });
});
