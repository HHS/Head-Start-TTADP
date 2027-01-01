import fetchMock from 'fetch-mock';
import {
  approveTtaRequest,
  batchApproveTtaRequests,
  createTtaRequest,
  deleteTtaRequest,
  getApprovedTtaRequests,
  getApprovedTtaRequestsByRecipient,
  getTtaRequest,
  getTtaRequestApprovers,
  getTtaRequestAssignableStaff,
  getTtaRequestReviewers,
  getTtaRequests,
  getTtaRequestsByRecipient,
  reviewTtaRequest,
  saveTtaRequest,
  submitTtaRequest,
} from '../ttaRequests';

describe('TTA requests fetcher', () => {
  afterEach(() => fetchMock.restore());

  it('fetches a request', async () => {
    fetchMock.get('/api/tta-requests/42', { id: 42 });
    expect(await getTtaRequest(42)).toEqual({ id: 42 });
  });

  it("fetches a region's reviewers", async () => {
    fetchMock.get('/api/tta-requests/region/14/reviewers', [{ id: 6 }]);
    expect(await getTtaRequestReviewers(14)).toEqual([{ id: 6 }]);
  });

  it("fetches the region's assignable staff", async () => {
    fetchMock.get('/api/tta-requests/region/14/assignable-staff', [{ id: 7 }]);
    expect(await getTtaRequestAssignableStaff(14)).toEqual([{ id: 7 }]);
  });

  it("fetches the region's approving CORs", async () => {
    fetchMock.get('/api/tta-requests/region/14/approvers', [{ id: 8, isBackup: true }]);
    expect(await getTtaRequestApprovers(14)).toEqual([{ id: 8, isBackup: true }]);
  });

  const regionFilters = [{ id: '1', topic: 'region', condition: 'is', query: [1, 2] }];

  it('creates a request', async () => {
    fetchMock.post('/api/tta-requests', { id: 42 });
    expect(await createTtaRequest({ regionId: 1 })).toEqual({ id: 42 });
    expect(JSON.parse(fetchMock.lastOptions().body)).toEqual({ regionId: 1 });
  });

  it("fetches the requests in the filters' regions", async () => {
    fetchMock.get('begin:/api/tta-requests?', { count: 0, rows: [] });
    expect(await getTtaRequests(regionFilters)).toEqual({ count: 0, rows: [] });
    const url = decodeURIComponent(fetchMock.lastUrl());
    expect(url).toContain('region.in[]=1');
    expect(url).toContain('region.in[]=2');
  });

  it("fetches the approved requests in the filters' regions", async () => {
    fetchMock.get('begin:/api/tta-requests/approved?', { count: 0, rows: [] });
    expect(await getApprovedTtaRequests(regionFilters)).toEqual({ count: 0, rows: [] });
    expect(decodeURIComponent(fetchMock.lastUrl())).toContain('region.in[]=1');
  });

  it("fetches a recipient's approved requests in a region", async () => {
    fetchMock.get('/api/tta-requests/region/14/recipient/3/approved', { count: 0, rows: [] });
    expect(await getApprovedTtaRequestsByRecipient(14, 3)).toEqual({ count: 0, rows: [] });
  });

  it("fetches a recipient's requests in a region", async () => {
    fetchMock.get('/api/tta-requests/region/14/recipient/3', { count: 0, rows: [] });
    expect(await getTtaRequestsByRecipient(14, 3)).toEqual({ count: 0, rows: [] });
  });

  it('deletes a request', async () => {
    fetchMock.delete('/api/tta-requests/42', 204);
    await deleteTtaRequest(42);
    expect(fetchMock.called('/api/tta-requests/42', { method: 'DELETE' })).toBe(true);
  });

  it('saves a request', async () => {
    fetchMock.put('/api/tta-requests/42', { id: 42 });
    await saveTtaRequest(42, { context: 'x' });
    expect(JSON.parse(fetchMock.lastOptions().body)).toEqual({ context: 'x' });
  });

  it('submits a request for review', async () => {
    fetchMock.put('/api/tta-requests/42/submit', { id: 42, status: 'submitted' });
    expect(await submitTtaRequest(42, { reviewerId: 6 })).toEqual({ id: 42, status: 'submitted' });
    expect(JSON.parse(fetchMock.lastOptions().body)).toEqual({ reviewerId: 6 });
  });

  it("sends the reviewer's review", async () => {
    const review = { status: 'needs_action', note: 'Add the agenda' };
    fetchMock.put('/api/tta-requests/42/review', { id: 42, status: 'needs_action' });

    const reviewed = await reviewTtaRequest(42, review);

    expect(reviewed).toEqual({ id: 42, status: 'needs_action' });
    expect(fetchMock.lastCall()[0]).toBe('/api/tta-requests/42/review');
    expect(fetchMock.lastOptions().method).toBe('PUT');
    expect(JSON.parse(fetchMock.lastOptions().body)).toEqual(review);
  });

  it('approves a request', async () => {
    fetchMock.put('/api/tta-requests/42/approve', { id: 42, status: 'approved' });
    const approval = { status: 'approved', note: 'Looks good' };

    const approved = await approveTtaRequest(42, approval);

    expect(approved).toEqual({ id: 42, status: 'approved' });
    expect(fetchMock.lastCall()[0]).toBe('/api/tta-requests/42/approve');
    expect(fetchMock.lastOptions().method).toBe('PUT');
    expect(JSON.parse(fetchMock.lastOptions().body)).toEqual(approval);
  });

  it('approves several requests at once', async () => {
    fetchMock.put('/api/tta-requests/approve', [{ id: 1 }, { id: 2 }]);

    const approved = await batchApproveTtaRequests([1, 2]);

    expect(approved).toEqual([{ id: 1 }, { id: 2 }]);
    expect(fetchMock.lastOptions().method).toBe('PUT');
    expect(JSON.parse(fetchMock.lastOptions().body)).toEqual({ ids: [1, 2] });
  });
});
