# Observability

## New Relic

New Relic provides tools for application monitoring and web analytics. New Relic's [Application Performance Monitoring (APM)](https://docs.newrelic.com/docs/apm/) monitors and measures application performance and activity on the backend.  This data is captured by integration with the New Relic npm package running as part of our server code.  We also use New Relic to send periodic HTTP health checks to validate the site is up and running.  Alerts are configured for conditions such as an elevated error rate, slow request response times, or failed health checks.  These alerts are sent to the #acf-head-start-alerts Slack channel.

Login to [New Relic here](https://one.newrelic.com), contact team lead for access to the credentials.
* First place to look for information on the site is the APM section (far left).  Here you can see an overview of overall site performance, as well as dig into detailed traces for errors or long-running transactions.
* Health checks are configured under the Synthetic Monitoring section.  Here you can review or change configuration of the HTTP/ping checks for the site.
* Alerts connect data to notifications.  In order to get notified of an event, create an alert targeting a particular data source (or create the alert directly from another graph/source), then connect it to an "alert policy".  The alert policy defines where the alert will be sent, such as Slack, email, etc.
* It's also possible to view and query logs captured in New Relic, such as [here](https://onenr.io/0BR6L4MqpQO)

## Logging

### OpenSearch

There are a few ways to access logs from the running application.  Aggregated, searchable logs with full history are available through OpenSearch on cloud.gov.  Login to [cloud.gov](https://login.fr.cloud.gov/), then select logging.  You can find prebuilt dashboards such as application errors from the dropdown on the top left, restrict your query to a specific environment with the built-in filters on the right, or construct your own query in the textbox.  You can query metadata values such as `@source.type=APP AND @cf.space=ttahub-prod AND @level="ERROR"` or search for specific text strings.

### Instance Logs

It's also possible to view live or recent logs from a particular app instance.  These can be seen in the cloud.gov dashboard under the application itself, or through the CLI with the command `cf logs tta-smarthub-dev-blue`. This will stream logs to your terminal, or you can add the `--recent` flag to see the last few minutes.

### Local Callsite Metadata

Backend logs include source metadata (`sourceFile`, `sourceLine`, `sourceFunction`) only when `LOG_INCLUDE_CALLSITE=true`.

### Sequelize Query Logging

Sequelize SQL query logging is off by default. Set `LOG_QUERIES=true` to enable it. Any other value (or leaving it unset) keeps query logging disabled.

## Analytics

Integration with [Google Analytics](https://analytics.google.com/) captures metrics such as active users, page views, and more. Tags are managed in a single Google Tag Manager (GTM) container shared by every environment.

### Which environment sends data where

The frontend build only loads the GTM script when `REACT_APP_GTM_ENABLED` is `"true"` (see `frontend/vite.config.mjs`). CI sets the GTM build variables only for the `main` (staging) and `production` branches.

| TTA Hub environment | GTM environment | Google Analytics property |
| --- | --- | --- |
| Production | Live | TTAHUB |
| Staging | Staging (`STAGING_GTM_AUTH` / `STAGING_GTM_PREVIEW`) | Staging |
| Color dev environments | None: GTM is turned off in `deployment_config/dev_vars.yml` | None |
| Local (`yarn start`) | None: `REACT_APP_GTM_ENABLED=false` in `frontend/.env` | None |
| Local (`yarn start:gtm`) | Staging | Staging |

The GA tags take their measurement ID from the `Lookup - GA Tracking IDs` variable, which is keyed on `{{Environment Name}}`. Its default value is the Staging property, so an environment missing from the table never sends data to the production property.

### Changing tags

Test every tag change in staging before it reaches production:

1. Make the change in the GTM workspace and create a version.
2. Publish that version to the **Staging** environment only (Versions → Actions → Publish To → Staging).
3. Open staging with GTM Preview, confirm the tags fire as expected, and check that the events reach the Staging property in Google Analytics (Realtime or DebugView).
4. Publish the same version to **Live**.

Don't add GTM environments for individual color dev environments. Test locally or in staging instead.

### Testing analytics locally

Use this to check analytics events from a branch before it's deployed. It doesn't need access to GTM or Google Analytics.

1. Start the frontend with GTM turned on:

   ```bash
   cd frontend && yarn start:gtm
   ```

   This loads the version published to the Staging GTM environment, using the `REACT_APP_GTM_AUTH` and `REACT_APP_GTM_PREVIEW` values in `frontend/.env`. Those values are public in staging's page source. If staging's GTM snippet changes, copy the new values from there.
2. Use the app. Each event the frontend pushes is logged to the browser console as `[dataLayer]` (see `frontend/src/utils/dataLayer.ts`). You can also inspect `window.dataLayer` directly.
3. To confirm the tags turned an event into a GA hit, filter the browser's Network tab on `collect`. The GA4 hits go to `google-analytics.com/g/collect`: `en` is the event name and `ep.*` are its parameters. A browser extension such as Omnibug decodes these hits.

Events sent this way go to the Staging GA property, never production. Local testing can't show GA reports or test GTM changes that aren't published to Staging yet. Those need someone with GTM or Google Analytics access, using Tag Assistant or staging.

See [ADR 0032: User interaction heatmaps](../adr/0032-user-interaction-heatmaps.md) for the
click and scroll analysis, gaps in role and filter reporting, and recommended next steps.
This is separate from the **TTA hours provided over time** heatmap, which displays
hours of service rather than how people use the Hub.

## Metrics for Smart Hub

### Version 1, 4/16/21

#### Operational

- % uptime

- Average Response Time

- Request rates

- Error rates

- Application/CPU usage

#### Usage (by region and cumulative)

- \# of registered users (in admin tool or New Relic?)

- \# of closed user accounts (proxy for regional TTA turnover? Also in DOC
SmartSheets)

- \# of unique visitors

- \# of visits per unique user

- \# of visits by role (specialist, manager, federal staff by region)

- Avg time on site by user

#### Tasks (by region and cumulative)

- Avg time spent on each AR

- \# of visits per AR (from draft AR through approved AR)

- \# of “cut & paste” on each AR (Proxy for pasting content from
different applications or systems)

- \# of “request revisions” for each AR (from manager to creator)

- \# of “print” ARs (distribution to recipients or team members who want it
outside the Hub)

- \# of URL “share” ARs (distribution from TTA to other members with Hub
accounts. Once we create the Recipient TTA Record, will this decline?)

- \# csv exports
