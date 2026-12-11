import { type APIRequestContext, expect, type Page } from '@playwright/test';

/**
 * @example
 * ```typescript
 * test.beforeAll(async ({ request }) => {
 *   await reseed(request);
 * });
 * ```
 */
export const reseed = async (request: APIRequestContext) => {
  const response = await request.get('http://localhost:9999/testingOnly/reseed');
  expect(response.status()).toBe(200);
  return response;
};

/**
 * @example
 * ```typescript
 * test.beforeAll(async ({ request }) => {
 *   await query(request, 'DELETE FROM "UserValidationStatus";')
 * });
 * ```
 */
export const query = async (request: APIRequestContext, command: string) => {
  // make a post request with this command body:
  const response = await request.post('http://localhost:9999/testingOnly/query', {
    data: {
      command,
    },
  });
  expect(response.status()).toBe(200);
  return response;
};
/** the rows a `query` returned */
export const rowsOf = async (response: Awaited<ReturnType<typeof query>>) => {
  const [rows] = await response.json();
  return rows as Record<string, unknown>[];
};

/** runs the SQL, returning its rows */
export const sql = async (request: APIRequestContext, command: string) =>
  rowsOf(await query(request, command));

/** makes the page's requests as this user */
export const actAs = (page: Page, userId: number) =>
  page.setExtraHTTPHeaders({ 'playwright-user-id': String(userId) });

type ApiMethod = 'POST' | 'PUT' | 'DELETE';

/** calls the API as this user */
export const callApi = (
  request: APIRequestContext,
  userId: number,
  method: ApiMethod,
  path: string,
  data?: unknown
) =>
  request.fetch(`/api/${path}`, {
    method,
    headers: { 'playwright-user-id': String(userId) },
    data,
  });

/** calls the API as this user, failing the test on anything but a success */
export async function api(
  request: APIRequestContext,
  userId: number,
  method: ApiMethod,
  path: string,
  data?: unknown
) {
  const response = await callApi(request, userId, method, path, data);
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true);
  return response.status() === 204 ? null : response.json();
}
