---
name: moderator-report-review
description: 'Review the pending user reports on events (cancelled, dangerous, personal) from a cloud session: read each report with its event and source posts, decide to dismiss, restore, uphold or take the event down, and escalate only the ones that cannot be decided. Use when the user says "review the reports", "run the moderator report review" or "cek laporan event", or when a scheduled session starts it.'
---

# Moderator report review

First read `.claude/skills/moderation-bridge/SKILL.md` and follow its run, escalation and rules. Queue: `reports`. One item is one event with all its pending reports.

**A finished event whose pending reports are all `cancelled` is not in the queue:** there is nothing left to decide. Over means the last day any schedule covers is before today's UTC date; an event with no schedule is never over. Its reports stay pending, and the export lists its id in `finishedSkipped`. Report the count. A finished event with a `dangerous` or `personal` report is still an item, because its page stays public; a `cancelled` report beside them is moot there, so decide by the others.

| Action | Effect |
|---|---|
| `dismiss` | every pending report is dismissed; the event stays as it is |
| `restore` | the hidden event is visible again and the reports are dismissed |
| `uphold` | the reports are upheld; the event stays as it is |
| `uphold-hide` | the event is taken down (its registration phone numbers are deleted for good), then the reports are upheld |

A decision covers all the reports of the item. If they call for different outcomes, escalate.

## Rubric

A report is a claim, not proof. Decide from the source posts and the event data.

* **cancelled.** Look for an announcement of cancellation or postponement in the source post text, and for a schedule already past. Evidence that it is cancelled: `uphold-hide` (or `uphold` when already hidden). The reports alone, with a post that shows an ordinary upcoming event: do not dismiss on that alone, because the announcement may be a newer post you do not see. Dismiss only when the report's own text shows it is about something else or is plainly not a claim of cancellation; otherwise escalate (`missing-evidence`).
* **dangerous** (scam, fraud, unsafe). Take down when the event itself shows it: a fee to a private account for a "free" or impersonated event, a claimed organizer the source contradicts. `dismiss` or `restore` only when the report is clearly unfounded and nothing in the event looks wrong. Any doubt: escalate (`harm-risk`).
* **personal** (a person's data or privacy). If the event is a private occasion (a family or personal gathering) or publishes a private person's contact or address: `uphold-hide`. A public event of an organizer, with business contacts only: `dismiss`. In between, or a request on behalf of a named person: escalate (`harm-risk`).

A wrong date, place or name in an otherwise real event is not fixed by any action here: escalate (`no-fitting-action`) and say what you think the right value is, in chat only.
