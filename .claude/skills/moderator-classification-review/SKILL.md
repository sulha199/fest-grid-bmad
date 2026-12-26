---
name: moderator-classification-review
description: 'Decide the pending account type classification reviews (organizer or venue, personal, curator or guide) from a cloud session, from the account''s name, bio and recent posts; escalate only the unclear ones. Use when the user says "review account classifications", "run the moderator classification review" or "cek klasifikasi akun", or when a scheduled session starts it.'
---

# Moderator classification review

First read `.claude/skills/moderation-bridge/SKILL.md` and follow its run, escalation and rules. Queue: `account-types`. The one action is `classify` with `accountType`.

| `accountType` | The account |
|---|---|
| `ORGANIZER_VENUE_EVENT` | holds or hosts events itself: an organizer, a committee, a venue, an event's own account, a campus or community body |
| `CURATOR_GUIDE` | mostly reposts or lists other people's events (info-event and agenda accounts, media) |
| `PERSONAL` | a person's own account, performers and creators included unless they organize the events they post |

The choice matters: only organizer and curator accounts are scraped, and a personal account classified otherwise has its posts collected and processed.

* Judge by what the recent posts do, not only by the bio. "Info", "jadwal" or "event <city>" accounts that credit other organizers are curators.
* `proposedAccountType` is the automated guess that was not confident enough. It is a hint, not evidence.
* Between `PERSONAL` and another type with no clear sign: escalate (`harm-risk`), because of the point above. No posts and an empty bio: escalate (`missing-evidence`).
