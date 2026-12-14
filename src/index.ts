/* eslint-disable import/first */
if (process.env.NODE_ENV === 'production') {
  // eslint-disable-next-line global-require
  require('newrelic');
}

import app from './app';
import { createRealtimeServer } from './lib/realtime';
import authenticateUpgrade from './lib/realtime/authenticateUpgrade';
import authorizeRoom from './lib/realtime/authorizeRoom';
import { auditLogger } from './logger';
import { onShutdown } from './processHandler';

const bypassSockets = !!process.env.BYPASS_SOCKETS;
Error.stackTraceLimit = 50;

const port = process.env.PORT || 8080;
const server = app.listen(port, () => {
  auditLogger.info(`Listening on port ${port}`);
});

// HTTP request smuggling hardening (CWE-444, see TTAHUB-6167).
// Bound how long the server waits for a request's headers so a slow or partial
// (desync-style) request cannot hold a connection open indefinitely. This is
// defense in depth only: a genuine front-end desync is resolved at the
// cloud.gov router, not here. Notes on the values:
//  - headersTimeout is lowered from Node's 60s default. Headers always arrive
//    quickly for legitimate clients, so this bounds slow-header attacks without
//    affecting large/slow body uploads.
//  - requestTimeout is left at Node's 300s default on purpose. It bounds the
//    entire request including the body, and large file uploads on slow
//    connections legitimately need the headroom.
//  - keepAliveTimeout is intentionally NOT lowered. A keepAliveTimeout shorter
//    than the cloud.gov router's idle timeout causes intermittent 502s on
//    reused upstream connections.
server.headersTimeout = 30000;
server.requestTimeout = 300000;

if (!bypassSockets) {
  const realtime = createRealtimeServer({
    server,
    authenticate: authenticateUpgrade,
    authorize: authorizeRoom,
  });

  // runs on SIGTERM (deploys and restarts) as well as SIGINT, so this instance's
  // presence entries are removed instead of lingering as phantom tabs
  onShutdown(() => realtime.close());

  realtime.ready().catch((err: unknown) => {
    auditLogger.alertError(
      'Failed to initialize realtime server:',
      'startup_realtime_init_failure',
      err
    );
  });
}

export default server;
