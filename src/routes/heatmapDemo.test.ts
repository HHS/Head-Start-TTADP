import express from 'express';
import request from 'supertest';
import heatmapDemo from './heatmapDemo';

jest.mock(
  '../middleware/userAdminAccessMiddleware',
  () => (req, res, next) => (req.session.userId === 1 ? next() : res.sendStatus(403))
);

const origin = 'http://localhost:3000';
const path = '/api/heatmap-demo';
const view = { overview: 3, trends: 0, resources: 1, depth: 75 };
const app = express();
let userId: number | undefined;
app.use(express.json());
app.use((req, _res, next) => {
  Object.assign(req, { session: { userId } });
  next();
});
app.use(path, heatmapDemo);
const post = () =>
  request(app).post(path).set('Origin', origin).set('Sec-Fetch-Site', 'same-origin');
const results = () => request(app).get(path).set('Sec-Fetch-Site', 'same-origin');

const original = process.env;
beforeEach(() => {
  userId = 1;
  process.env = {
    ...original,
    NODE_ENV: 'development',
    TTA_SMART_HUB_URI: origin,
    HEATMAP_DEMO: 'true',
    BYPASS_AUTH: 'false',
  };
  delete process.env.VCAP_APPLICATION;
});
afterEach(() => {
  process.env = original;
});

it.each([
  { HEATMAP_DEMO: undefined },
  { NODE_ENV: 'production' },
  { NODE_ENV: 'staging' },
  { BYPASS_AUTH: 'true' },
  { TTA_SMART_HUB_URI: 'https://example.org' },
  { VCAP_APPLICATION: '{}' },
])('disables both operations with %j', async (env) => {
  Object.assign(process.env, env);
  await post().send(view).expect(404);
  await results().expect(404);
});

it('requires a session and same-origin browser requests', async () => {
  await post().set('Origin', 'https://example.org').send(view).expect(403);
  await results().set('Sec-Fetch-Site', 'cross-site').expect(403);
  userId = undefined;
  await post().send(view).expect(401);
  await results().expect(401);
});

it('rejects non-counter fields and invalid batches atomically', async () => {
  const before = await results();
  for (const body of [
    { ...view, extra: 'text' },
    { ...view, trends: '1' },
    { ...view, resources: -1 },
    { ...view, overview: 101 },
    { ...view, trends: 0.5 },
    { ...view, depth: 80 },
    {},
  ]) {
    await post().send(body).expect(400);
  }
  await results().expect(200, before.body);
});

it('counts each crossed threshold once per submitted view and restricts totals to admins', async () => {
  userId = 2;
  await results().expect(403);
  await post().send(view).expect(204);
  await post()
    .send({ ...view, depth: 100 })
    .expect(204);
  await post().send({ overview: 0, trends: 0, resources: 0, depth: 0 }).expect(204);
  userId = 1;
  await results().expect('Cache-Control', 'no-store').expect(200, {
    views: 3,
    overview: 6,
    trends: 0,
    resources: 2,
    reach25: 2,
    reach50: 2,
    reach75: 2,
    reach100: 1,
  });
});
