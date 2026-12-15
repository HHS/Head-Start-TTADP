# Email Notifications

This document describes how email notifications work in the TTA Smart Hub, including the full lifecycle from trigger to delivery, the major notification categories, and step-by-step recipes for registering new notification types.

---

## Table of Contents

1. [Architecture overview](#architecture-overview)
2. [Full email lifecycle](#full-email-lifecycle)
3. [Notification categories](#notification-categories)
   - [Instant notifications](#instant-notifications)
   - [Digest notifications](#digest-notifications)
   - [Training report notifications](#training-report-notifications)
   - [Special / always-send](#special--always-send)
4. [Key helpers](#key-helpers)
5. [Email templates](#email-templates)
6. [Environment variables](#environment-variables)
7. [How to register a new email type](#how-to-register-a-new-email-type)
   - [New instant notification](#new-instant-notification)
   - [New digest notification](#new-digest-notification)
   - [New training-report notification](#new-training-report-notification)
8. [Logging and observability](#logging-and-observability)

---

## Architecture overview

```
Application event
       │
       ▼
 enqueueNotification()  ─────►  Bull queue ("notifications")
                                       │
                      processNotificationQueue()
                              registers handlers
                                       │
                         ┌─────────────┼────────────────┐
                         ▼             ▼                 ▼
               notifyChangesRequested  notifyDigest  sendTrainingReportNotification
               notifyReportApproved    (+ 4 more)    (+ 4 more TR actions)
               notifyApproverAssigned
               notifyCollaboratorAssigned
               notifyRecipientReportApproved
                         │
                         ▼
               createEmailSender(transport)
                         │
                         ▼
               email-templates  ──►  nodemailer  ──►  SMTP
                         │
                         ▼
               logEmailNotification / logDigestEmailNotification
```

**Key packages:**

| Package | Role |
|---------|------|
| [`bull`](https://github.com/OptimalBits/bull) | Redis-backed job queue (`notificationQueue`) |
| [`email-templates`](https://github.com/forwardemail/email-templates) | Renders Pug/HTML templates and drives delivery |
| [`nodemailer`](https://nodemailer.com) | Low-level SMTP transport |

---

## Full email lifecycle

### Step 1 — Trigger (application code)

Anywhere in the application that needs to send an email calls a dedicated "notification" helper exported from `src/lib/mailer/index.js`:

```js
// Example: after an activity report is approved
import { reportApprovedNotification } from '../lib/mailer';
reportApprovedNotification(report, authorWithSetting, collabsWithSettings);
```

These helpers are thin — they build the job payload and call `enqueueNotification`.

### Step 2 — Enqueue

`enqueueNotification(action, data)` (internal to `src/lib/mailer/index.js`) adds the job to the Bull queue:

```js
const enqueueNotification = (action, data) => {
  try {
    notificationQueue.add(action, { ...data, ...referenceData() });
  } catch (err) {
    auditLogger.error(err);
  }
};
```

`referenceData()` (from `src/workers/referenceData.js`) stamps the job with environment metadata (app version, instance index, etc.).

### Step 3 — Queue processing

`processNotificationQueue()` must be called once at worker startup (see `src/lib/mailer/index.js`). It:

1. Registers `failed`/`completed` lifecycle handlers on the queue.
2. Iterates the three action groups and registers a Bull processor for each:

```
instantProcessors  →  [action, handler] pairs registered with notificationQueue.process
DIGEST_EMAIL_ACTIONS →  all use notifyDigest
TR_EMAIL_ACTIONS     →  all use sendTrainingReportNotification
```

### Step 4 — Handler execution

When a job is dequeued, Bull calls the registered handler with `(job, transport)`. The handler:

1. Checks `SEND_NOTIFICATIONS` via `sendIfEnabled` (instant/digest) or directly (TR).
2. Calls `createEmailSender(transport).send({ template, message, locals })`.
3. `email-templates` renders the Pug template with `locals`, then passes the rendered HTML/text to nodemailer.

### Step 5 — SMTP delivery

`nodemailer` delivers to the configured SMTP relay. The connection is created at module load (`defaultTransport`) using `SMTP_*` env vars.

### Step 6 — Log

`onCompletedNotification` / `onFailedNotification` call `logEmailNotification` or `logDigestEmailNotification` (from `src/lib/mailer/logNotifications.js`) to write structured audit records.

---

## Notification categories

### Instant notifications

Triggered synchronously by an application event, processed once per job.

| `EMAIL_ACTIONS` key | Trigger helper | Handler | Template |
|---------------------|----------------|---------|----------|
| `NEEDS_ACTION` | `changesRequestedNotification` | `notifyChangesRequested` | `changes_requested_by_manager` (author), `changes_requested_by_manager_collaborator` (collaborators — "on which you are a collaborator" wording), `changes_requested_by_manager_approver` (other approvers) |
| `SUBMITTED` | `approverAssignedNotification` | `notifyApproverAssigned` | `manager_approval_requested` (uses "Revised Activity Report ..." wording when resubmitted from `needs_action`) |
| `APPROVED` | `reportApprovedNotification` | `notifyReportApproved` | `report_approved` (names the approving approver; sent on each individual approver approval, excluding the approver who just acted) |
| `APPROVER_APPROVED` | `approverReportApprovedNotification` | `notifyApproverReportApproved` | `report_approved_approver` (subject "… : Approved by [approver]"; sent to the report's other approvers on each individual approval, excluding the approver who just acted) |
| `COLLABORATOR_ADDED` | `collaboratorAssignedNotification` | `notifyCollaboratorAssigned` | `collaborator_added` |
| `RECIPIENT_REPORT_APPROVED` | `programSpecialistRecipientReportApprovedNotification` | `notifyRecipientReportApproved` | `recipient_report_approved` |
| `COLLABORATOR_REPORT_SUBMITTED_FOR_REVIEW` | `collaboratorReportSubmittedForReviewNotification` | `notifyCollaboratorReportSubmittedForReview` | `collaborator_report_submitted_for_review` |
| `CREATOR_REPORT_SUBMITTED_FOR_REVIEW` | `creatorReportSubmittedForReviewNotification` | `notifyCreatorReportSubmittedForReview` | `creator_report_submitted_for_review` (uses "Revised Activity Report ..." wording when resubmitted from `needs_action`) |
| `MONITORING_DETAILS_ADDED` | `monitoringDetailsAddedNotification` | `notifyMonitoringDetailsAdded` | `monitoring_details_added` (one email per user per recipient/monitoring report; sent to TTAC/ECM/GSM users whose home region matches, after the monitoring fact table refresh — see `src/services/monitoringDeliveryNotifications.ts`) |

All instant handlers share the same shape:

```js
export const notifyXxx = (job, transport = defaultTransport) => {
  // 1. Destructure data from job.data
  // 2. Return sendIfEnabled(addresses, (toEmails) =>
  //      createEmailSender(transport).send({ template, message: { to: toEmails }, locals })
  // );
};
```

### Digest notifications

Collected by a cron job (`src/lib/cron.js`) and queued as individual user jobs. All digest jobs are processed by the single `notifyDigest` handler using the shared `digest` / `digest_empty` templates. Each digest type adds a `when` case with its intro line to `digest/html.pug` and its subject to `digest/subject.pug` (and to `digest_empty` unless it sets `skipEmpty`).

Optional `DIGEST_CONFIG` fields:
- `reportLink` — `(report) => path` for each listed item's link; defaults to `/activity-reports/:id`.
- `skipEmpty` — when `true`, users whose fetcher returns nothing are not enqueued (no `digest_empty` email).

**Standard digests** (auto-discovered by cron via `DIGEST_CONFIG`):

| `DIGEST_CONFIG` entry | `EMAIL_ACTIONS` key | User setting key |
|-----------------------|---------------------|-----------------|
| `COLLABORATOR_ADDED` | `COLLABORATOR_DIGEST` | `emailWhenAppointedCollaborator` |
| `CHANGE_REQUESTED` | `NEEDS_ACTION_DIGEST` | `emailWhenChangeRequested` |
| `SUBMITTED_FOR_REVIEW` | `SUBMITTED_DIGEST` | `emailWhenReportSubmittedForReview` |
| `APPROVAL` | `APPROVED_DIGEST` | `emailWhenReportApproval` |
| `COLLABORATOR_REPORT_SUBMITTED_FOR_REVIEW` | `COLLABORATOR_REPORT_SUBMITTED_FOR_REVIEW_DIGEST` | `emailWhenCollaboratorReportSubmittedForReview` |
| `CREATOR_REPORT_SUBMITTED_FOR_REVIEW` | `CREATOR_REPORT_SUBMITTED_FOR_REVIEW_DIGEST` | `emailWhenCreatorReportSubmittedForReview` |
| `ADDED_AS_POC_TRAINING_REPORT` | `TRAINING_REPORT_POC_ADDED_DIGEST` | `emailWhenAddedAsPocTrainingReport` |
| `ADDED_AS_COLLABORATOR_TRAINING_REPORT` | `TRAINING_REPORT_COLLABORATOR_ADDED_DIGEST` | `emailWhenAddedAsCollaboratorTrainingReport` |
| `SESSION_REVIEW_REQUESTED_TRAINING_REPORT` | `TRAINING_REPORT_SESSION_SUBMITTED_DIGEST` | `emailWhenSessionReviewRequestedTrainingReport` |
| `SESSION_CHANGES_REQUESTED_TRAINING_REPORT` | `TRAINING_REPORT_SESSION_NEEDS_ACTION_DIGEST` | `emailWhenSessionChangesRequestedTrainingReport` (TR-22: sessions still in needs action on TRs the user created, collaborates on or is a Regional point of contact for, linking to the session form) |
| `EVENT_IMPORTED_TRAINING_REPORT` | `TRAINING_REPORT_EVENT_IMPORTED_DIGEST` | `emailWhenEventImportedTrainingReport` (TR-28c: Training Reports imported where the user is the Event Creator, linking to the event summary; suspended events are skipped) |
| `MONITORING_DETAILS_ADDED` | `MONITORING_DETAILS_ADDED_DIGEST` | `emailWhenMonitoringDetailsAdded` (lists recipients with monitoring reports the Hub detected in the user's home region, from `MonitoringReportDeliveries`; TTAC/ECM/GSM users only; `skipEmpty`) |

Digest reports link to `/activity-reports/:id` unless the `DIGEST_CONFIG` entry sets `reportLink`; Training Report digests link to `/training-report/view/:displayId`, and monitoring digests link to the recipient's RTR monitoring tab. Training Report fetchers live in `src/services/trainingReportDigests.ts`. The POC and collaborator digests read the `ZALEventReportPilots` audit log; the event imported digest reads `EventReportPilots.createdAt`; the session submitted digest reads `SessionReportPilots.submittedAt`, which `updateSession` sets on each submission and resubmission, and the session changes requested digest reads `SessionReportPilots.needsActionAt`, which `updateSession` sets each time the approver requests changes. Audit rows for updates hold only the changed columns, each JSON-encoded as a string, so array columns are decoded before they are compared.

**Special digest** (`recipientApprovedDigest`) — runs the same cron window but uses raw SQL to look up program specialists; it is not part of `DIGEST_CONFIG` and must be invoked explicitly in `sendEmailDigests`.

#### Cron schedule

| Job | Schedule | `EMAIL_DIGEST_FREQ` | Notes |
|-----|----------|---------------------|-------|
| Daily | 4:01 PM ET, Mon–Fri | `today` | Also sends TR task-due alerts |
| Weekly | 4:05 PM ET, Fridays | `this week` | — |
| Monthly | 4:10 PM ET, 28th–31st | `this month` | Skips non-last-day-of-month |

#### Running digests manually

`POST /api/admin/email-testing/digests/:frequency` (`daily`, `weekly` or `monthly`) runs `sendEmailDigests` on demand. It is admin-only and returns 403 unless `isNonProductionEnvironment()` (`src/envParser.js`) recognizes `TTA_SMART_HUB_URI` as a local, dev or staging host. Manual monthly runs skip the last-day-of-month check, and manual daily runs also send TR task-due alerts when `SEND_TRAININGREPORTTASKDUENOTIFICATION === 'true'`. The run is not atomic: if it fails partway, digests already queued still go out.

### Training report notifications

Queued by TR-lifecycle functions (`trCollaboratorAdded`, `trOwnerAdded`, `trPocAdded`, `trSessionCreated`, `trEventComplete`) and by the `trainingReportTaskDueNotifications` digest function. All are processed by `sendTrainingReportNotification` which uses `SEND_NOTIFICATIONS === 'true' && !CI` as its guard.

When the Session Approver requests changes, `src/routes/sessionReports/handlers.ts` sends `tr_session_changes_requested` after the request commits to the Event Creator (`trSessionChangesRequested`, TR-4b), each Event Collaborator (`trSessionChangesRequestedToCollaborators`, TR-4d), and each Regional point of contact who is not also the creator or a collaborator (`trSessionChangesRequestedToPocs`, TR-4f), provided their `emailWhenSessionChangesRequestedTrainingReport` setting is `immediately`.

`trOwnerAdded` (TR-28b, template `tr_event_imported`) and `trCollaboratorAdded` (TR-2b, template `tr_collaborator_added`) are called by the event service (`src/services/event.ts`) after the request commits, not from model hooks: `trOwnerAdded` when an event is created by `createEvent` (`POST /api/events`) or the CSV import, and `trCollaboratorAdded` for each collaborator added on create or update. Each sends only when the recipient's setting (`emailWhenEventImportedTrainingReport` or `emailWhenAddedAsCollaboratorTrainingReport`) is `immediately`. `emailWhenEventImportedTrainingReport` defaults to `never`: emails are opt-in, even the import email that used to be sent to every Event Creator.

**Alert-type reminders** are driven by `TR_NOTIFICATION_CONFIG_DICT`:

| Alert type | Trigger date | Recipients | Templates |
|------------|-------------|------------|-----------|
| `noSessionsCreated` | End date | Owner, collaborators | `tr_owner_reminder_no_sessions`, `tr_collaborator_reminder_no_sessions` |
| `eventNotCompleted` | End date | Owner | `tr_owner_reminder_event_not_completed` |

Reminders are sent at day +20 (subject: "Reminder:"), day +40, and every 10 days after (subject: "Past due:").

**Opt-in reminders** are sent by `trainingReportReminderEmails`, also part of the daily job when `SEND_TRAININGREPORTTASKDUENOTIFICATION === 'true'`. `src/services/trainingReportReminders.ts` works out who is due a reminder.

| Reminder | Trigger date | Recipients | Templates | Setting |
|----------|--------------|------------|-----------|---------|
| Event details not submitted (TR-29b, 30a) | Event start date | Owner | `tr_owner_reminder_event` | `emailWhenEventDetails20DaysCreatorCollaborator` |
| Session details not submitted (TR-9b, 10b, 11b) | Session start date | Owner, collaborators and POCs whose own part is not submitted | `tr_owner_reminder_session`, `tr_collaborator_reminder_session`, `tr_poc_reminder_session` | `emailWhenSessionDetails20DaysCreatorCollaborator` |

They follow the same schedule: day +20 ("Reminder:"), day +40 and every 10 days after ("Past due:" for event details; session details always say "Reminder:"). `getSessionDetailsRecipients` decides who still has a part of the session to submit. The daily job only runs on weekdays, so Monday's run also sends reminders that fell due on Saturday or Sunday. Complete and suspended events are skipped. These emails used to be automatic. They are now opt-in: the settings default to `never`, and only `immediately` sends an email. Collaborators don't get the event details reminder because they can't submit event details.

The same job creates the matching in-app reminders (`createTrainingReportReminderNotifications` in `src/services/notifications/trainingReport.ts`), whether or not the email switch is on.

### Special / always-send

`sendEmailVerificationRequestWithToken` bypasses the `SEND_NOTIFICATIONS` guard, but it still respects the `send` flag (production or `SEND_NON_PRODUCTION_NOTIFICATIONS=true`) and `filterAndDeduplicateEmails`. It is used for account email verification flows.

---

## Key helpers

All helpers live in `src/lib/mailer/index.js` unless noted.

### `createEmailSender(transport?)`

Returns a configured `email-templates` `Email` instance. Reads `FROM_EMAIL_ADDRESS` at call time so tests can override `process.env` cleanly.

```js
const createEmailSender = (transport = defaultTransport) => {
  const { FROM_EMAIL_ADDRESS } = process.env;
  return new Email({
    message: { from: FROM_EMAIL_ADDRESS },
    send,          // true in production or when SEND_NON_PRODUCTION_NOTIFICATIONS=true
    transport,
    htmlToText: { wordwrap: 120 },
  });
};
```

### `sendIfEnabled(emailAddresses, sendFn)`

Standard guard for instant and digest handlers. Returns `null` (no-op) when `SEND_NOTIFICATIONS !== 'true'` or after deduplication the recipient list is empty.

```js
const sendIfEnabled = (emailAddresses, sendFn) => {
  if (process.env.SEND_NOTIFICATIONS !== 'true') return null;
  const toEmails = filterAndDeduplicateEmails(emailAddresses);
  if (toEmails.length === 0) return null;
  return sendFn(toEmails);
};
```

### `enqueueNotification(action, data)`

Safely adds a job to the Bull queue, swallowing errors into `auditLogger`. Use this in all notification-trigger helpers rather than calling `notificationQueue.add` directly.

### `filterAndDeduplicateEmails(emails)`

Flattens, deduplicates, and removes `no-send_*` addresses. Used by every send path.

### `DIGEST_CONFIG` (exported object)

Declarative registry of standard digest types. The cron runner (`src/lib/cron.js`) iterates this so newly added entries are automatically scheduled without changing cron.js.

```js
// src/lib/mailer/index.js
export const DIGEST_CONFIG = {
  [EMAIL_ACTIONS.COLLABORATOR_DIGEST]: { settingKey, reportFetcher, actionType, logKey },
  // ... one entry per digest type, keyed by actionType
};
```

### `digestForSetting({ settingKey, reportFetcher, actionType, logKey, freq, subjectFreq })`

Internal shared runner for all standard digest types. Queries users who have the given `settingKey` set to `freq`, fetches the relevant reports for each, and enqueues one digest job per user.

---

## Email templates

Templates are Pug files located in `email_templates/` (repo root). Each template folder contains at minimum `html.pug` and `subject.pug`.

```
email_templates/
├── changes_requested_by_manager/
├── changes_requested_by_manager_approver/
├── changes_requested_by_manager_collaborator/
├── collaborator_added/
├── digest/
├── digest_empty/
├── email_verification/
├── manager_approval_requested/
├── recipient_report_approved/
├── report_approved/
├── report_approved_approver/
├── tr_collaborator_added/
├── tr_event_complete/
├── tr_event_imported/
├── tr_owner_reminder_event/
├── tr_owner_reminder_event_not_completed/
├── tr_owner_reminder_no_sessions/
├── tr_owner_reminder_session/
├── tr_poc_reminder_session/
├── tr_session_created/
└── ...
```

The template path passed to `createEmailSender(transport).send()` is resolved with:

```js
path.resolve(emailTemplatePath, 'template_folder_name')
// where emailTemplatePath = path.join(process.cwd(), 'email_templates')
```

---

## Environment variables

| Variable | Required | Description |
|----------|----------|-------------|
| `SEND_NOTIFICATIONS` | Yes | `'true'` to actually send instant/digest emails. When absent, handlers return `null` (no-op). |
| `SEND_NON_PRODUCTION_NOTIFICATIONS` | No | `'true'` to send in non-production environments (sets `send: true` on the `Email` instance). |
| `FROM_EMAIL_ADDRESS` | Yes | The `From:` address on all outgoing mail. |
| `TTA_SMART_HUB_URI` | Yes | Base URL used to build report links in email bodies. |
| `SMTP_HOST` | Yes | SMTP relay hostname. |
| `SMTP_PORT` | Yes | SMTP port (e.g. `587`). |
| `SMTP_USER` | Yes | SMTP auth username. |
| `SMTP_PASSWORD` | Yes | SMTP auth password. |
| `SMTP_SECURE` | No | Set to `'false'` to disable TLS (default: TLS on). |
| `SMTP_IGNORE_TLS` | No | Set to `'false'` to require TLS (default: TLS ignored). |
| `SEND_TRAININGREPORTTASKDUENOTIFICATION` | No | `'true'` to enable TR task-due alerts in the daily cron job. |
| `CI` | No | When truthy, `sendTrainingReportNotification` and TR trigger helpers (`trCollaboratorAdded`, etc.) are suppressed. |

---

## How to register a new email type

### New instant notification

An instant notification is triggered by an application event and delivered once per recipient immediately.

**1. Add an `EMAIL_ACTIONS` constant** (`src/constants.js`):

```js
const EMAIL_ACTIONS = {
  // ... existing entries
  MY_NEW_EVENT: 'myNewEvent',   // add here
};
```

**2. Create the email template** (`email_templates/my_new_event/`):

```
email_templates/my_new_event/
├── html.pug    ← rendered HTML body
├── subject.pug ← email subject line
└── text.pug    ← (optional) plain-text body
```

**3. Write the handler** in `src/lib/mailer/index.js`:

```js
export const notifyMyNewEvent = (job, transport = defaultTransport) => {
  const { report, someUser } = job.data;
  const { id, displayId } = report;
  const reportPath = `${process.env.TTA_SMART_HUB_URI}/activity-reports/${id}`;

  return sendIfEnabled([someUser.email], (toEmails) =>
    createEmailSender(transport).send({
      template: path.resolve(emailTemplatePath, 'my_new_event'),
      message: { to: toEmails },
      locals: { reportPath, displayId, someUser },
    })
  );
};
```

**4. Register the handler** in `processNotificationQueue` (same file):

```js
const instantProcessors = [
  // ... existing entries
  [EMAIL_ACTIONS.MY_NEW_EVENT, notifyMyNewEvent],   // add here
];
```

**5. Add a case to `logEmailNotification`** (`src/lib/mailer/logNotifications.js`):

`onCompletedNotification` and `onFailedNotification` write a `MailerLog` row for every instant job by switching on `job.name`. An action without a case falls through to `default` and logs `Unable to create a log notification record: Error: Unknown job name: ...`. The email still sends, but no `MailerLog` row is written.

```js
case EMAIL_ACTIONS.MY_NEW_EVENT:
  emailTo = [data.someUser.email];
  template = path.resolve(emailTemplatePath, 'my_new_event', 'subject.pug');
  templateLocals = { ...report, someLocal: data.someLocal }; // whatever subject.pug reads
  break;
```

Add a matching test in `src/lib/mailer/logNotifications.test.js` that checks the recipient and the rendered subject.

**6. Write the trigger helper** (call from wherever the event occurs):

```js
export const myNewEventNotification = (report, someUser) => {
  enqueueNotification(EMAIL_ACTIONS.MY_NEW_EVENT, { report, someUser });
};
```

**7. Invoke the trigger** from your service or route handler.

When the notification targets a set of users (e.g. collaborators), filter by preference _before_ calling the helper to avoid notifying users who opted out:

```js
import { myNewEventNotification } from '../lib/mailer';
import { userSettingOverridesById } from '../services/users';

// Fan-out to multiple recipients with preference check
const settings = await Promise.all(
  collaborators.map((c) =>
    userSettingOverridesById(c.userId, EMAIL_ACTIONS.MY_NEW_EVENT)
  )
);
const toNotify = collaborators.filter((_c, i) =>
  settings[i]?.value === USER_SETTINGS.EMAIL.VALUES.IMMEDIATELY
);
myNewEventNotification(report, toNotify);
```

For single-recipient cases (e.g. report author) the preference is typically checked inside the handler itself.

---

### New digest notification

A digest notification is sent on a schedule (daily/weekly/monthly) and batches activity since the last run.

**1. Add an `EMAIL_ACTIONS` constant** and a `USER_SETTINGS.EMAIL.KEYS` constant (`src/constants.js`):

```js
const USER_SETTINGS = {
  EMAIL: {
    KEYS: {
      // ... existing
      MY_DIGEST: 'emailWhenMyDigestThing',   // add here
    },
  },
};

const EMAIL_ACTIONS = {
  // ... existing
  MY_DIGEST: 'myDigest',   // add here
};
```

**2. Create a report fetcher** (or reuse an existing service function from `src/services/activityReports.js`):

```js
// src/services/activityReports.js — add if needed
export const activityReportsMyEventByDate = (userId, date) => ...
```

**3. Add a `DIGEST_CONFIG` entry** in `src/lib/mailer/index.js`:

```js
export const DIGEST_CONFIG = {
  // ... existing entries
  [EMAIL_ACTIONS.MY_DIGEST]: {
    settingKey: USER_SETTINGS.EMAIL.KEYS.MY_DIGEST,
    reportFetcher: activityReportsMyEventByDate,
    actionType: EMAIL_ACTIONS.MY_DIGEST,
    logKey: 'MyDigest',
  },
};
```

**4. ~~Add the action to `DIGEST_EMAIL_ACTIONS`~~** — skip this step.

`DIGEST_EMAIL_ACTIONS` is auto-derived from `DIGEST_CONFIG` keys:

```js
const DIGEST_EMAIL_ACTIONS = [
  ...Object.keys(DIGEST_CONFIG),  // ← new DIGEST_CONFIG entries are included automatically
  EMAIL_ACTIONS.RECIPIENT_REPORT_APPROVED_DIGEST,  // special case added manually
];
```

Adding a new entry to `DIGEST_CONFIG` in step 3 is sufficient — **do not** also add it to `DIGEST_EMAIL_ACTIONS` directly or it will double-register on the Bull queue.

**5. Export a thin wrapper** (preserves named public API):

```js
export async function myDigest(freq, subjectFreq) {
  return digestForSetting({ ...DIGEST_CONFIG[EMAIL_ACTIONS.MY_DIGEST], freq, subjectFreq });
}
```

**6. Create the email template** (`email_templates/digest/` or a new folder if the layout differs).

> The cron runner iterates `DIGEST_CONFIG` automatically — no changes to `src/lib/cron.js` are needed. The new digest will run on all three schedules (daily/weekly/monthly) based on the user's preference setting.

---

### New training-report notification

TR notifications are triggered by TR lifecycle events and sent through `sendTrainingReportNotification`.

**1. Add an `EMAIL_ACTIONS` constant** (`src/constants.js`):

```js
const EMAIL_ACTIONS = {
  // ... existing
  TRAINING_REPORT_MY_TR_EVENT: 'trainingReportMyTrEvent',
};
```

**2. Create the email template** (`email_templates/tr_my_tr_event/`).

**3. Register the action in `TR_EMAIL_ACTIONS`** (`src/lib/mailer/index.js`):

```js
const TR_EMAIL_ACTIONS = [
  // ... existing
  EMAIL_ACTIONS.TRAINING_REPORT_MY_TR_EVENT,
];
```

**4. Write the trigger function**:

```js
export const trMyTrEvent = async (event) => {
  if (process.env.CI) return;
  try {
    const user = await userById(event.someUserId, true);
    const emailTo = filterAndDeduplicateEmails([user.email]);
    if (!emailTo.length) return;

    const data = {
      displayId: event.data.eventId,
      report: { displayId: event.data.eventId },
      emailTo,
      reportPath: `${process.env.TTA_SMART_HUB_URI}/training-report/${event.data.eventId}`,
      debugMessage: `MAILER: Notifying ${user.email} about TR ${event.id}`,
      templatePath: 'tr_my_tr_event',
      ...referenceData(),
    };

    notificationQueue.add(EMAIL_ACTIONS.TRAINING_REPORT_MY_TR_EVENT, data);
  } catch (err) {
    auditLogger.error(err);
  }
};
```

**5. For alert-type reminders** (scheduled, date-diff driven), add an entry to `TR_NOTIFICATION_CONFIG_DICT` instead of a standalone function:

```js
const TR_NOTIFICATION_CONFIG_DICT = {
  // ... existing
  myAlertType: {
    toDiff: 'startDate',                    // or 'endDate'
    debug: (email, eventId) => `MAILER: ...`,
    emails: [
      {
        templatePath: 'tr_my_alert_template',
        users: 'ownerId',                   // field on alert: ownerId | collaboratorIds | pocIds
        reportPath: ({ eventId }) => `${process.env.TTA_SMART_HUB_URI}/training-report/${eventId}`,
      },
    ],
  },
};
```

The `trainingReportTaskDueNotifications` function (called by the daily cron job when `SEND_TRAININGREPORTTASKDUENOTIFICATION=true`) will automatically pick up the new alert type.

---

## Logging and observability

- **Successful delivery** — `onCompletedNotification` logs at `info` level and calls `logEmailNotification` / `logDigestEmailNotification`.
- **Delivery failure** — `onFailedNotification` logs at `error` level via `auditLogger` and the same log helpers.
- **Suppressed sends** — when `sendIfEnabled` returns `null` (notifications disabled or empty recipient list), `onCompletedNotification` logs a "Did not send … preferences are not set or marked as no-send" message.
- **`MailerLog` records** — `logEmailNotification` only handles actions that have a `case` in its `switch`. An instant action without one logs `Unknown job name` and writes no record (see step 5 of [New instant notification](#new-instant-notification)).
- **All logs** use the shared `logger` and `auditLogger` from `src/logger.js`.

--- 
## Local testing

To configure your local docker environment for testing emails:
- Update `.env` with `FORCE_CRON=true` (to test digests), `SMTP_HOST=mailpit`, as well as `SEND_NOTIFICATIONS=true` and `SEND_NON_PRODUCTION_NOTIFICATIONS=true`
- `yarn docker:start:full` to start mailpit
- Verify your email, assign yourself a role that displays the email prefs in account management (TTAC, ECM, etc), or use impersonation
- Test via mailpit at `http://localhost:8025/`
- You can modify the cron frequency in `src/lib/cron.js`

### Running email jobs on demand (non-production only)

Admins can use **Admin → Email testing** (`/admin/email-testing`) to run email jobs right away. Emails go to the users who would normally get them, based on their settings. Both endpoints return 403 in production (`isNonProductionEnvironment()`).

- **Run daily/weekly/monthly digests** (`POST /api/admin/email-testing/digests/:frequency`) runs the digest cron for that frequency, including the monitoring digest.
- **Run monitoring deliveries** (`POST /api/admin/email-testing/monitoring-deliveries`) runs the monitoring delivery notifications (in-app and immediate email) as if the daily refresh had just loaded every report delivered yesterday or today (`notifyRecentMonitoringDeliveries`). Unlike the nightly run, it does not skip reports that were already sent, so several people can test on the same day: immediate emails are resent each run, while existing in-app notifications are not duplicated. Deliveries are still recorded in `MonitoringReportDeliveries` so the daily digest includes them.

Locally, emails are only delivered when `SEND_NON_PRODUCTION_NOTIFICATIONS=true` (for example to mailpit, as above).
