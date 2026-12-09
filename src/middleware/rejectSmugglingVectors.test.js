import { auditLogger } from '../logger';
import rejectSmugglingVectors from './rejectSmugglingVectors';

jest.mock('../logger');

const makeResponse = () => {
  const res = {};
  res.status = jest.fn(() => res);
  res.end = jest.fn(() => res);
  return res;
};

describe('rejectSmugglingVectors', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('rejects a request with a multipart/byteranges content-type', () => {
    const req = {
      method: 'GET',
      path: '/robots.txt',
      headers: { 'content-type': 'multipart/byteranges; boundary=x' },
    };
    const res = makeResponse();
    const next = jest.fn();

    rejectSmugglingVectors(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.end).toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
    expect(auditLogger.warn).toHaveBeenCalled();
  });

  it('matches the content-type case-insensitively', () => {
    const req = {
      method: 'POST',
      path: '/api/v1/foo',
      headers: { 'content-type': 'Multipart/ByteRanges' },
    };
    const res = makeResponse();
    const next = jest.fn();

    rejectSmugglingVectors(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(next).not.toHaveBeenCalled();
  });

  it('passes a multipart/form-data request whose boundary contains the token', () => {
    const req = {
      method: 'POST',
      path: '/api/v1/files',
      headers: { 'content-type': 'multipart/form-data; boundary="multipart/byteranges"' },
    };
    const res = makeResponse();
    const next = jest.fn();

    rejectSmugglingVectors(req, res, next);

    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
    expect(auditLogger.warn).not.toHaveBeenCalled();
  });

  it('passes a normal JSON request through', () => {
    const req = {
      method: 'POST',
      path: '/api/v1/foo',
      headers: { 'content-type': 'application/json' },
    };
    const res = makeResponse();
    const next = jest.fn();

    rejectSmugglingVectors(req, res, next);

    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('passes a request with no content-type through', () => {
    const req = { method: 'GET', path: '/', headers: {} };
    const res = makeResponse();
    const next = jest.fn();

    rejectSmugglingVectors(req, res, next);

    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });
});
