# TTAHUB-6049: User interaction heatmaps

**Spike findings, December 2026.** Start with a Communication Logs report using
existing Google Analytics 4 (GA4) data. Investigate missing role and filter data
before adding a new tracker. This is a recommendation, not approval to collect
new data or install a service.

## Two meanings of heatmap

- The existing [TTA hours provided over time](../frontend/src/widgets/TTAHoursProvidedOverTime.tsx)
  widget shades weeks within each month by hours of TTA provided. It answers
  **when services were delivered**.
- A **user interaction heatmap** shades controls by click count or sections by
  how far people scrolled. It answers **where people interacted with a page**.
  The spike did not change the TTA hours widget.

## What Design and Data Engineering need

Design wants to know whether people in different roles take different paths and
whether changes to Communication Logs help them find a log in fewer steps.
Data Engineering reported that extracting filter usage is difficult and that
page visits by role are a recurring request. A click map alone cannot tell us
whether someone found the right log. Fewer filter clicks could also mean that
more people gave up.

## What GA4 could show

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
The 142 users who viewed logs did not necessarily start on the list. Do not
divide these user counts to estimate task completion.

On the QA dashboard itself, excluding subpages, GA4 showed 221 page views and
312 button clicks. The standard report did not reliably distinguish opening
Filters, choosing Apply, or opening filter help. In a separate 30-minute,
property-wide sample, all 26 scroll events reported 90% depth. That sample
does not establish how often people reached individual controls.

## Options considered

| Option | What it adds | Limitation for the Hub |
| --- | --- | --- |
| GA4 and Google Tag Manager (GTM) | Use existing reports or an exploration to compare activity before and after a change. | A report cannot recover missing fields. Verify the current mapping before proposing new events. |
| [New Relic Browser](https://docs.newrelic.com/docs/browser/browser-monitoring/browser-pro-features/user-actions/) | Can report clicks and scrolling separately from replay. | [Backend monitoring](guides/observability.md#new-relic) does not establish that Browser is enabled or approved. Its session trace heatmap shows timing, not clicks over a page. |
| [Microsoft Clarity](https://clarity.microsoft.com/) | Visual click and scroll maps. | A new third-party service would require agency review for signed-in pages containing recipient and grant data. Masking alone does not remove that requirement. |
| Self-hosted [Supermetry](https://github.com/velixio/supermetry) or [PostHog](https://posthog.com/docs/toolbar/heatmaps) | Ready-made visual reports. | Supermetry's [tracker](https://github.com/velixio/supermetry/blob/main/internal/tracker/tracker.heatmap.js) sends page URLs and click coordinates. PostHog's click map requires autocapture. Hosting also adds maintenance work. |
| First-party aggregate counters | Shade a simplified layout using counts for a fixed set of controls, with an accessible table. | Requires implementation and review. Counts alone do not reveal paths or task success. |

The local proof of concept used **synthetic data only**. It counted clicks on
three sample cards and recorded the highest quarter of panel scroll travel
reached. Each submitted view counted once toward each threshold it crossed
(25%, 50%, 75%, 100%). The denominator was submitted views, not unique users.
It demonstrated the visualization, not real Hub usage. No production tracker
was installed and no live GTM tags were changed.

## Recommended follow-up

1. **Check the existing data flow.** The Hub sends [role names](../frontend/src/hooks/useGaUserData.js)
   in a `userData` event and [page views](../frontend/src/hooks/useGaPageView.js)
   separately. Check GTM mapping, event timing, GA4 dimension scope and how
   multiple roles are handled. Compare with the prior filter analysis. The
   cause of `(not set)` is not yet known.
2. **Agree on one task and a success measure.** For example, compare opening
   the list, applying a filter and viewing a log by role. Allow for people who
   find a log without filtering. Verify which steps are measurable before
   building a reusable report. Opening a log is only a proxy for finding the
   intended information.
3. **Only propose new collection for a confirmed gap.** Prefer fixed action
   names over button text, filter values, raw URLs or identifiers. If the
   question is whether a control was visible, count views in which it appeared
   on screen rather than inferring visibility from scroll depth. Do not collect
   screen content, form inputs, session recordings or ordered interaction logs.
4. **Confirm scope before a pilot.** Ask the ATO lead whether the proposed
   data flow fits existing approvals, including any self-hosted option. Review
   privacy, access, retention and small-group reporting. Follow the
   [engineering process](guides/engineering-process.md#documentation-and-artifact-expectations)
   for architecture and boundary changes, including SSPO approval. Review
   any content security policy changes separately. If GTM is used, restrict
   activation to approved environments and pages with a default-off switch.
