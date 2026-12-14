import getSafeReferrerPath from './safeReferrerPath';

const ORIGINAL_ENV = process.env;

beforeEach(() => {
  process.env = { ...ORIGINAL_ENV, TTA_SMART_HUB_URI: 'http://localhost:3000' };
});

afterAll(() => {
  process.env = ORIGINAL_ENV;
});

describe('getSafeReferrerPath', () => {
  it.each([
    [undefined, ''],
    ['', ''],
    ['http://localhost:3000', '/'],
    ['http://localhost:3000/activity-reports', '/activity-reports'],
    ['http://localhost:3000/recipient-tta-records/1?region=1', '/recipient-tta-records/1?region=1'],
    ['http://localhost:3000//evil.example/path', ''],
    ['http://localhost:3000/%5C%5Cevil.example', '/%5C%5Cevil.example'],
    ['not a url', ''],
    ['http://localhost:3000/logout?reason=timeout', ''],
    ['http://localhost:3000/oauth2-client/login/oauth2/code/?code=old&state=old', ''],
    ['http://localhost:3000/oauth2-client/login/oauth2/code', ''],
    ['https://evil.example/cli/authorize?code=ATTACKER', ''],
    ['http://localhost:8080/activity-reports', ''],
  ])('getSafeReferrerPath(%p) returns %p', (referrer, expected) => {
    expect(getSafeReferrerPath(referrer)).toBe(expected);
  });
});
