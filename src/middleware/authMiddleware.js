// @ts-check

import { URL } from 'node:url';
import {} from 'dotenv/config';
import * as openidClient from 'openid-client';
import handleErrors from '../lib/apiErrorHandler';
import getSafeReferrerPath from '../lib/safeReferrerPath';
import { auditLogger, hashForLogging } from '../logger';
import { validateUserAuthForAccess } from '../services/accessValidation';
import { currentUserId } from '../services/currentUser';
import { getPrivateJwk } from './jwkKeyManager';

const namespace = 'MIDDLEWARE:AUTH';

// ID token claims we're comfortable auditing. Everything else (sub, sid, nonce, jti, and any
// PII HSES may add later) is left out of logs by default rather than denylisted.
const SAFE_ID_TOKEN_CLAIM_KEYS = ['aal', 'acr', 'aud', 'auth_time', 'azp', 'exp', 'iat', 'iss'];

function pickSafeClaims(claims = {}) {
  return SAFE_ID_TOKEN_CLAIM_KEYS.reduce((safe, key) => {
    if (key in claims) safe[key] = claims[key];
    return safe;
  }, {});
}

// openid-client/oauth4webapi error classes (ResponseBodyError, WWWAuthenticateChallengeError)
// carry `cause`/`response` properties holding the IdP's raw response. Winston spreads an
// error's own enumerable properties into the log line, so passing the error directly would
// leak that response. Log an explicit allowlist instead.
function safeErrorForLogging(err) {
  if (!(err instanceof Error)) {
    return { message: String(err) };
  }
  return { name: err.name, message: err.message, stack: err.stack };
}

let cachedClient = null;
let issuerConfig = null;
const CODE_CHALLENGE_METHOD = 'S256';
const AUTH_METHOD = (process.env.OIDC_AUTH_METHOD || 'pkce').toLowerCase(); // 'pkce' or 'private_key_jwt'
const USE_PKCE =
  AUTH_METHOD === 'pkce' ||
  (AUTH_METHOD === '' && (process.env.AUTH_CLIENT_ID ?? '').endsWith('local'));

async function getOidcClient() {
  if (cachedClient) return cachedClient;

  const issuerUrl = new URL(`${process.env.AUTH_BASE}/.well-known/openid-configuration`);

  /**
   * @type {import('openid-client').ClientMetadata & import('oauth4webapi').Client}
   */
  const clientMetadataPrivateKeyJwt = {
    client_id: process.env.AUTH_CLIENT_ID,
    token_endpoint_auth_method: 'private_key_jwt',
    token_endpoint_auth_signing_alg: 'RS256',
  };

  const clientMetadataPKCE = {
    client_id: process.env.AUTH_CLIENT_ID,
    tlsOnly: issuerUrl.protocol === 'https:',
  };

  /**
   * @type {import('openid-client').DiscoveryRequestOptions}
   */
  const discoveryRequestOptions = {
    execute: issuerUrl.protocol === 'https:' ? [] : [openidClient.allowInsecureRequests],
  };

  // https://developers.login.gov/oidc/getting-started/#choosing-an-authentication-method
  // Use private_key_jwt in cloud environment.
  // Use PKCE in local development environment.
  // const localEnvironment = (process.env.AUTH_CLIENT_ID ?? '').endsWith('local');

  issuerConfig = await openidClient.discovery(
    issuerUrl,
    process.env.AUTH_CLIENT_ID,
    USE_PKCE ? clientMetadataPKCE : clientMetadataPrivateKeyJwt,
    USE_PKCE ? undefined : openidClient.PrivateKeyJwt(await getPrivateJwk()),
    discoveryRequestOptions
  );

  cachedClient = openidClient;

  return cachedClient;
}

// Logging out destroys the session and lands on /logout, which is never a return path. This
// cookie carries the page the user logged out from so the next login can return there.
export const POST_LOGOUT_RETURN_COOKIE = 'postLogoutReturnPath';
const POST_LOGOUT_RETURN_MAX_AGE_MS = 60 * 60 * 1000;

function postLogoutReturnCookieOptions() {
  return {
    path: '/api/login',
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  };
}

function readCookie(req, name) {
  const header = req.headers?.cookie;
  if (typeof header !== 'string') {
    return '';
  }
  const pair = header
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  if (!pair) {
    return '';
  }
  const value = pair.slice(name.length + 1);
  try {
    return decodeURIComponent(value);
  } catch {
    // Still report the cookie as present so login clears it; validation rejects the value.
    return value;
  }
}

/**
 * Returns the validated page the user logged out from, or '' if there is none.
 * The cookie value is re-checked because the browser could send anything.
 */
function getPostLogoutReturnPath(storedPath) {
  if (!storedPath.startsWith('/')) {
    return '';
  }
  return getSafeReferrerPath(`${process.env.TTA_SMART_HUB_URI}${storedPath}`);
}

export async function login(req, res) {
  const storedReturnPath = readCookie(req, POST_LOGOUT_RETURN_COOKIE);
  const postLogoutReturnPath = getPostLogoutReturnPath(storedReturnPath);
  if (storedReturnPath) {
    res.clearCookie(POST_LOGOUT_RETURN_COOKIE, postLogoutReturnCookieOptions());
  }
  // Prefer the page login started from; fall back to the page the user logged out from.
  req.session.referrerPath = getSafeReferrerPath(req.headers?.referer) || postLogoutReturnPath;

  try {
    const client = await getOidcClient();

    // Authorization Code flow with PKCE flow
    // https://developer.okta.com/docs/concepts/oauth-openid/#authorization-code-flow-with-pkce
    // The flow requires a cryptographically random string called a code verifier.
    req.session.pkce = {
      codeVerifier: client.randomPKCECodeVerifier(),
    };

    // The code verifier is then hashed to create the code challenge, and this challenge is passed
    // along with the request for the authorization code. The authorization server responds with an
    // authorization code and associates the code challenge with the authorization code.
    const codeChallenge = await client.calculatePKCECodeChallenge(req.session.pkce.codeVerifier);

    // Generate state/nonce for CSRF & replay protection
    req.session.pkce.state = openidClient.randomState();
    req.session.pkce.nonce = openidClient.randomNonce();

    const parameters = {
      redirect_uri: `${process.env.REDIRECT_URI_HOST}/oauth2-client/login/oauth2/code/`,
      scope: 'openid email profile:name',
      code_challenge: codeChallenge,
      code_challenge_method: CODE_CHALLENGE_METHOD,
      state: req.session.pkce.state,
      nonce: req.session.pkce.nonce,
      acr_values: 'http://idmanagement.gov/ns/assurance/ial/2',
    };

    const redirectTo = client.buildAuthorizationUrl(issuerConfig, parameters);
    // Log what we're about to ask HSES for
    auditLogger.info('OIDC authorize request', {
      issuer: process.env.AUTH_BASE,
      client_id: process.env.AUTH_CLIENT_ID,
      auth_method: USE_PKCE ? 'pkce' : 'private_key_jwt',
      redirect_uri: parameters.redirect_uri,
      scope: parameters.scope,
      code_challenge_method: USE_PKCE ? parameters.code_challenge_method : undefined,
      has_code_challenge: USE_PKCE ? !!parameters.code_challenge : undefined,
      state: req.session.pkce?.state,
      nonce: req.session.pkce?.nonce,
    });

    res.redirect(redirectTo.href);
  } catch (err) {
    auditLogger.error(`${namespace} Failed to start login`, safeErrorForLogging(err));
    res.status(500).send('Failed to start login');
  }
}

/**
 * Reports which piece of login state the callback needs but the session no longer has
 * (session expired, cookie not sent, callback URL revisited after login).
 * Only reads the session; never returns or logs the values themselves.
 * @param {{ session?: { pkce?: { codeVerifier?: string, state?: string, nonce?: string } } }} req
 * @returns {'missing_session' | 'missing_pkce' | 'missing_code_verifier' | 'missing_state' | 'missing_nonce' | undefined}
 */
export function getMissingLoginState(req) {
  if (!req.session) return 'missing_session';
  const { pkce } = req.session;
  if (!pkce) return 'missing_pkce';
  if (!pkce.codeVerifier) return 'missing_code_verifier';
  if (!pkce.state) return 'missing_state';
  if (!pkce.nonce) return 'missing_nonce';
  return undefined;
}

export async function getAccessToken(req) {
  // Runs before OIDC discovery and before any pkce property is read.
  const missingLoginState = getMissingLoginState(req);
  if (missingLoginState) {
    auditLogger.error(`${namespace} OIDC callback missing login state. Possible lost session.`, {
      reason: missingLoginState,
    });
    return undefined;
  }

  try {
    const currentUrl = new URL(req.originalUrl, `${req.protocol}://${req.get('host')}`);

    // Compute what the library will treat as redirect_uri from the callback URL
    const redirectUriFromCallback = `${currentUrl.origin}${currentUrl.pathname}`;
    // expected redirect_uri must match exactly what was used in the initial authorize request
    const expectedRedirectUri = `${process.env.REDIRECT_URI_HOST}/oauth2-client/login/oauth2/code/`;

    // Logging for troubleshooting invalid_grant
    auditLogger.info('OIDC token request redirect_uri check', {
      issuer: process.env.AUTH_BASE,
      client_id: process.env.AUTH_CLIENT_ID,
      auth_method: USE_PKCE ? 'pkce' : 'private_key_jwt',
      redirect_uri_from_callback: redirectUriFromCallback,
      expected_redirect_uri: expectedRedirectUri,
      matches: redirectUriFromCallback === expectedRedirectUri,
    });

    if (redirectUriFromCallback !== expectedRedirectUri) {
      auditLogger.error('Redirect URI mismatch (token request will fail)', {
        expectedRedirectUri,
        redirectUriFromCallback,
      });
    }

    const client = await getOidcClient();
    // Send the authorization code and the code verifier in a request for an access token.
    // The authorization server recomputes the challenge from the verifier using the previously
    // agreed-upon hash algorithm, and compares the challenge with the one it associated
    // with the authorization code in the previous step.
    /**
     * @type {import('openid-client').AuthorizationCodeGrantChecks}
     */
    const options = {
      pkceCodeVerifier: req.session.pkce.codeVerifier,
      expectedState: req.session.pkce.state,
      expectedNonce: req.session.pkce.nonce,
      idTokenExpected: true,
    };

    const tokens = await client.authorizationCodeGrant(issuerConfig, currentUrl, options);

    // The authorization server compares the challenge with the one it associated with the
    // authorization code from the previous step. If the two code challenges and verifier
    // match, the authorization server knows that the same client sent both requests.
    // Never log the tokens object itself: it carries the raw access_token/id_token bearer
    // credentials.
    auditLogger.info('Token Endpoint Response received', {
      token_type: tokens.token_type,
      expires_in: tokens.expires_in,
      scope: tokens.scope,
    });

    const claims = tokens.claims();
    // subHash lets separate audit log lines for this login be correlated without logging the
    // actual sub (email). The same hash is independently derived in getUserInfo and
    // findOrCreateUser from the same sub/hsesUsername value, so no extra plumbing is needed.
    auditLogger.info('ID Token Claims', {
      ...pickSafeClaims(claims),
      subHash: hashForLogging(claims?.sub),
    });

    req.session.claims = claims;
    // store raw id_token for RP-initiated logout (id_token_hint)
    if (tokens.id_token) {
      req.session.id_token = tokens.id_token;
    }
    const accessToken = tokens.access_token;
    return accessToken;
  } catch (err) {
    auditLogger.error(`${namespace} Failed to get access token:`, safeErrorForLogging(err));
    return undefined;
  }
}

export async function getUserInfo(accessToken, subject) {
  if (!accessToken || !subject) {
    auditLogger.error('Access token and subject are required');
    throw new Error('Access token and subject are required');
  }
  try {
    const client = await getOidcClient();
    const userInfo = await client.fetchUserInfo(issuerConfig, accessToken, subject);

    // userInfo carries PII (email, name); only confirm receipt, don't log its contents.
    auditLogger.info('UserInfo Response received', { subHash: hashForLogging(subject) });

    return userInfo;
  } catch (err) {
    auditLogger.error(`${namespace} Failed to get user info:`, safeErrorForLogging(err));
    return undefined;
  }
}

/**
 * Authentication Middleware
 *
 * This middleware handles user authentication using the request session
 * uid that gets set after successful login via HSES. Non-authenticated
 * users who attempt to access a page that requires authentication will be
 * served a 401
 * @param {*} req - request
 * @param {*} res - response
 * @param {*} next - next middleware
 */
export default async function authMiddleware(req, res, next) {
  const userId = await currentUserId(req, res);

  // current user ID can conceivably send a status of unauthorized back
  // if it does, we need to return here
  if (res.headersSent) {
    return;
  }

  if (!userId) {
    // user not found / not authenticated
    res.sendStatus(401);
    return;
  }

  try {
    const hasAccess = await validateUserAuthForAccess(Number(userId));
    if (hasAccess) {
      next();
    } else {
      auditLogger.warn(`User ${userId} denied access due to missing SITE_ACCESS`);
      res.sendStatus(403);
    }
  } catch (error) {
    await handleErrors(req, res, error, namespace);
  }
}

// Destroys the local session and clears the session cookie
function destroyLocalSession(req, res) {
  const secure = process.env.NODE_ENV === 'production';

  const clearCookie = () =>
    res.clearCookie('session', {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure,
    });

  return new Promise((resolve) => {
    const finish = () => {
      clearCookie();
      resolve();
    };

    if (req.session && typeof req.session.destroy === 'function') {
      const sid = req.sessionID;
      req.session.destroy((err) => {
        if (err) {
          auditLogger.error('Error destroying session', err, { sid });
        }
        finish();
      });
    } else {
      // no session object, just clear cookie
      finish();
    }
  });
}

/**
 * Initiates RP-Initiated Logout at the Authorization Server.
 *
 * Attempts to build an End Session URL using `buildEndSessionUrl` and
 * redirects the user-agent there. Falls back to clearing the session and
 * returning 204 if end-session is not available.
 *
 * @param {*} req - request
 * @param {*} res - response
 */
export async function logoutOidc(req, res) {
  const returnPath = getSafeReferrerPath(req.headers?.referer);
  if (returnPath) {
    res.cookie(POST_LOGOUT_RETURN_COOKIE, returnPath, {
      ...postLogoutReturnCookieOptions(),
      maxAge: POST_LOGOUT_RETURN_MAX_AGE_MS,
    });
  }

  try {
    const client = await getOidcClient();
    // grab id_token before we wipe the session
    const idToken = req.session?.idToken;
    const userId = req.session?.userId;

    const params = {
      post_logout_redirect_uri: `${process.env.TTA_SMART_HUB_URI}/logout`,
    };
    if (req.session?.id_token) {
      params.id_token_hint = req.session.id_token;
    }

    const redirectTo = client.buildEndSessionUrl(issuerConfig, params);

    await destroyLocalSession(req, res);
    auditLogger.info(`User ${userId} logged out (RP-initiated)`);
    res.redirect(redirectTo.href);
  } catch (err) {
    // If end-session is unavailable, fall back to local logout
    auditLogger.warn(
      `${namespace} RP-initiated logout unavailable, falling back`,
      safeErrorForLogging(err)
    );
    await destroyLocalSession(req, res);
    if (!res.headersSent) {
      res.redirect('/logout');
    } else {
      const { userId } = req.session || {};
      auditLogger.info(`User ${userId} logged out (local only)`);
      res.sendStatus(204);
    }
  }
}
