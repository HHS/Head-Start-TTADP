import { BAD_REQUEST } from 'http-codes';
import { auditLogger } from '../logger';

/**
 * Defense in depth against HTTP request smuggling (CWE-444, see TTAHUB-6167).
 *
 * `multipart/byteranges` is a response-only media type. A client has no
 * legitimate reason to send it on a request, and request-smuggling scanners
 * (Burp among them) use it as a probe shape. We reject it outright.
 *
 * This does NOT stop a genuine front-end/back-end desync: in a true smuggling
 * attack the injected bytes are reassembled by the upstream router and never
 * arrive here as a well-formed request this middleware can inspect. The real
 * fix for that lives at the cloud.gov router. This guard removes one malformed
 * shape, keeps the app's own parsing posture tidy, and leaves an audit trail.
 */
const rejectSmugglingVectors = (req, res, next) => {
  // Compare only the media type, the token before the first parameter, so a
  // legitimate request such as `multipart/form-data; boundary="multipart/byteranges"`
  // is not rejected on the strength of a boundary value.
  const mediaType = String(req.headers['content-type'] || '')
    .split(';')[0]
    .trim()
    .toLowerCase();

  if (mediaType === 'multipart/byteranges') {
    auditLogger.warn('Rejected request with multipart/byteranges content-type', {
      method: req.method,
      path: req.path,
    });
    return res.status(BAD_REQUEST).end();
  }

  return next();
};

export default rejectSmugglingVectors;
