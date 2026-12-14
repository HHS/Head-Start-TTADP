# Synthetic heatmap demo (TTAHUB-6049)

Use only on a local [development stack](dev-setup.md) with test accounts, local data,
working sign-in, Redis and PostgreSQL. Do not enable on shared environments.
For host-based development, run these in separate terminals from the repo root:

```sh
NODE_ENV=development TTA_SMART_HUB_URI=http://localhost:3000 BYPASS_AUTH=false HEATMAP_DEMO=true yarn server
cd frontend && BACKEND_PROXY=http://localhost:8080 REACT_APP_GTM_ENABLED=false REACT_APP_HEATMAP_DEMO=true yarn start
```

Sign in at `http://localhost:3000` with site access, then open
`http://localhost:3000/heatmap-demo` in a browser that sends Fetch Metadata.
Click the sample cards and scroll inside the panel, then choose **Submit view**.
Reload and submit a second view without scrolling. An admin can choose **Refresh totals**
to see the click shading and table. Starting from empty counters, one full scroll and
one untouched view should show 50% at all four thresholds.

Only explicit submissions count, including zero-click views. Each sends three capped
click totals and the highest quarter of available panel scroll travel. Backtracking
does not count twice. No listeners on real pages, recordings, coordinates, content,
input values, URLs, identifiers, timestamps or event sequences in the summary.
The existing session cookie authenticates requests; it is not part of the counters.
The demo skips request logging, sends no referrer and does not change CSP or use GTM/GA4.
Leaving discards unsent counts and cancels pending requests; cancellation cannot undo
an accepted submission. No identifiers means no server-side replay deduplication.
Small samples can reveal individual contributions by differencing totals.

Totals are per process, not durable or shared. Stop both processes to clear totals
and restart without the opt-ins to disable. Builds, GTM-enabled clients, auth bypass
and Cloud Foundry are not supported.

**Before any real pilot:** obtain written product, privacy, security, accessibility
and agency analytics/change approvals for the purpose, permitted routes, notice/consent,
retention, minimum reporting group size, access and rollback. If approved, GTM could
provide only a default-off enable signal in a reviewed environment and route allowlist,
never receive counts or user data, and never override independent app/server gates.
Test withdrawal, navigation cleanup and a kill switch before rollout. No tag or
container changes are part of this demo.
