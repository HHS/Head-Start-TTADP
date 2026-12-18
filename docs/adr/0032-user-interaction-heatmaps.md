# 0032. Measure user interaction with GA4 explorations instead of a heatmap tool

## Status

Proposed

## Related Issue

- [TTAHUB-6049](https://jira.acf.gov/browse/TTAHUB-6049) (this spike)
- [TTAHUB-6217](https://jira.acf.gov/browse/TTAHUB-6217) (fix role and region reporting)
- [TTAHUB-6030](https://jira.acf.gov/browse/TTAHUB-6030) (filter usage events)
- [TTAHUB-6218](https://jira.acf.gov/browse/TTAHUB-6218) (build GA4 explorations)

## Summary

Answer the questions behind the heatmap request with Google Analytics 4 (GA4)
explorations built on data we already collect. First fix role reporting
(TTAHUB-6217) and ship filter usage events (TTAHUB-6030). Don't add a new
click or scroll tracker.

## Context

### Two meanings of heatmap

- The existing [TTA hours provided over time](../../frontend/src/widgets/TTAHoursProvidedOverTime.tsx)
  widget shades weeks within each month by hours of TTA provided. It answers
  **when services were delivered**.
- A **user interaction heatmap** shades controls by click count or sections by
  how far people scrolled. It answers **where people interacted with a page**.
  This ADR is about the second meaning. The spike did not change the TTA hours
  widget.

### What Design and Data Engineering need

Design wants to know whether people in different roles take different paths and
whether changes to Communication Logs help them find a log in fewer steps.
Data Engineering reported that extracting filter usage is difficult and that
page visits by role are a recurring request. A click map alone can't tell us
whether someone found the right log. Fewer filter clicks could also mean that
more people gave up.

Both needs come down to two missing dimensions, role and filter usage, more
than to a missing visualization.

### What GA4 shows today

In the **TTAHUB** property (not Staging), we checked **Reports > Engagement >
Events** for November 16 through December 13, 2026. We filtered by **Page path
and screen class**, separating the list from individual log views, then checked
**User role** and **Filter name** as secondary dimensions.

| Page | Event | Event count | Total users |
| --- | --- | ---: | ---: |
| Communication Logs list | `page_view` | 3,377 | 255 |
| Communication Logs list | `button_click` | 2,044 | 176 |
| Individual log view | `page_view` | 814 | 142 |

**User role** was `(not set)` for all three rows. **Filter name** was `(not set)`
for all list button clicks. These are separate totals, not a sequence of steps.
The 142 users who viewed logs didn't necessarily start on the list. Don't
divide these user counts to estimate task completion.

On the QA dashboard (`/dashboards/qa-dashboard`, excluding subpages), GA4
showed 221 page views and 312 button clicks for the same period. The generic
`button_click` event didn't reliably distinguish opening Filters, choosing
Apply, or opening filter help. In a separate 30-minute,
property-wide sample, all 26 scroll events reported 90% depth. That sample
doesn't establish how often people reached individual controls.

### Why role and filter are `(not set)`

- **Role.** The Hub sends [role names and region](../../frontend/src/hooks/useGaUserData.js)
  in a `userData` event. GTM forwards them as event parameters
  (`ohs_user_role`, `ohs_region`), but the GA4 custom dimensions are registered
  as **User**-scoped. User-scoped dimensions only read user properties, so the
  values never reach reports. TTAHUB-6217 tracks the fix.
- **Filter.** No event recorded which filters were used; filter buttons only
  produced generic `button_click` events. TTAHUB-6030 adds `filter_*` events
  (open, apply, cancel, clear all, remove) with the page and filter types,
  never the values. The GA4 event-scoped dimensions for these events already
  exist. The GTM tag is published to the Staging environment only until that
  work is released.

### GA4 property settings

Checked on the **TTAHUB** property on December 17, 2026. No changes are
needed for explorations.

- **Data retention** (Admin > Data collection and modification > Data
  retention): event data and user data are both kept for **14 months**, the
  maximum. "Reset on new user activity" is on. Explorations can look back about
  14 months. Standard reports use aggregated data and aren't limited by this
  setting.
- **Google signals** (Admin > Data collection): **off**. Google signals is the
  main reason GA4 hides rows for small groups of users, so breakdowns by role
  or region should mostly show. GA4 can still withhold a row with very low
  counts.

### Options considered

| Option | What it adds | Limitation for the Hub |
| --- | --- | --- |
| **GA4 explorations on existing tracking** | Explorations by role, page and filter, compared before and after a change. No new data flow. | Needs TTAHUB-6217 and TTAHUB-6030 first. Shows counts and funnels, not a visual overlay. |
| [New Relic Browser](https://docs.newrelic.com/docs/browser/browser-monitoring/browser-pro-features/user-actions/) | Can report user actions such as clicks, without session replay. | [Backend monitoring](../guides/observability.md#new-relic) doesn't establish that Browser is enabled or approved. Its session trace heatmap shows timing, not clicks over a page. |
| [Microsoft Clarity](https://clarity.microsoft.com/) | Visual click and scroll maps. | A new third-party service would require agency review for signed-in pages containing recipient and grant data. Masking alone doesn't remove that requirement. |
| Self-hosted [Supermetry](https://github.com/velixio/supermetry) or [PostHog](https://posthog.com/docs/toolbar/heatmaps) | Ready-made visual reports. | Supermetry's [tracker](https://github.com/velixio/supermetry/blob/main/internal/tracker/tracker.heatmap.js) sends page URLs and click coordinates. PostHog's click map requires autocapture. Hosting also adds maintenance work. |
| First-party aggregate counters | Shade a simplified layout using counts for a fixed set of controls, with an accessible table. | Requires implementation and review. Counts alone don't reveal paths or task success. |

## Decision

Use GA4 explorations built on existing tracking, in this order:

1. **Fix role reporting (TTAHUB-6217).** Send role and region as GA4 user
   properties so the existing User-scoped dimensions fill in. Decide how to
   report users with more than one role.
2. **Release filter usage events (TTAHUB-6030).** Ship the frontend change and
   publish the GTM version with the filter tag to Live. The same GTM version
   strips the query string from page URLs sent to GA4, because filter values
   are stored in the URL. Also turn off "Page changes based on browser history
   events" on the TTAHUB data stream, which otherwise sends the full URL.
3. **Build explorations (TTAHUB-6218).** Once data with role and filter is collected, build GA4
   explorations for page visits by role and filter usage by page.
   Start with one Communication Logs task: opening the list, applying a filter
   and viewing a log, broken down by role. Allow for people who find a log
   without filtering. Opening a log is only a proxy for finding the intended
   information. Share the explorations with Design and Data Engineering;
   explorations are private to their creator until shared.

Don't add a click or scroll heatmap tool now. Revisit only if the explorations
leave a specific, confirmed gap. Any new collection then should prefer fixed
action names over button text, filter values, raw URLs or identifiers, and
should not collect screen content, form inputs, session recordings or ordered
interaction logs.

## Consequences

- No new third-party service or data flow is added. Both prerequisites use the
  existing GA4 and GTM setup, so this shouldn't need a new ATO review. Confirm
  with the ATO lead if unsure.
- Explorations only cover data collected after TTAHUB-6217 and TTAHUB-6030 are
  live. Historical role and filter data can't be recovered. With 14-month
  retention, explorations can compare up to about 14 months of that data.
- Google signals stays off. Turning it on would make GA4 hide more small-group
  rows and would need its own privacy review.
- Explorations can be exported (CSV, Google Sheets) for ad hoc analysis. If
  Data Engineering needs raw, event-level data, GA4's BigQuery export is the
  usual route; that is a separate decision and isn't part of this ADR.
- Users with multiple roles are reported as one combined value unless
  TTAHUB-6217 decides otherwise.
- We get counts and funnels, not a visual overlay of the page. If Design later
  needs to know whether a control was seen, the next step is counting views in
  which it appeared on screen, not inferring visibility from scroll depth.
- If a heatmap tool is proposed later, confirm scope with the ATO lead first,
  including any self-hosted option. Review privacy, access, retention and
  small-group reporting, and follow the
  [engineering process](../guides/engineering-process.md#documentation-and-artifact-expectations)
  for architecture and boundary changes, including SSPO approval.
