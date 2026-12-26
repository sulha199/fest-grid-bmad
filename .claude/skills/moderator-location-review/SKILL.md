---
name: moderator-location-review
description: 'Review and correct account default locations from a cloud session: pending location change requests (accept, revert, approve, reject or correct) and venue accounts that have no default location, using the places of the account''s own events and posts; escalate only what cannot be decided. Use when the user says "review default locations", "run the moderator location review" or "cek lokasi akun", or when a scheduled session starts it.'
---

# Moderator location review

First read `.claude/skills/moderation-bridge/SKILL.md` and follow its run, escalation and rules. Queue: `default-locations`.

The default location is where an account's events usually are. It is used to place events whose post names no clear venue, so a wrong one spreads.

An item is a **change request** (`status`, `previousLocation`, `newLocation`) or a **missing-location** account. Both carry `locationCandidates` (places of the account's own events, with `eventCount` and `scheduleId`) and `recentPosts`.

| Action | When it is offered | Effect |
|---|---|---|
| `approve` / `reject` | a request not yet applied | apply the new location, or discard it |
| `accept` / `revert` | a change already applied | keep it, or put the previous one back |
| `correct` + `fromScheduleId` | a request with candidates | write that candidate's place instead |
| `set` + `fromScheduleId` | a missing location | write that candidate's place |

## Rubric

Read the account's name and bio, the location tags and captions of its posts, and the candidates.

* A venue or a local organizer (a hall, a campus, a mall, a city community) has one home place. Choose the place the bio and most events agree on.
* An account whose events move between cities (a promoter, a touring festival, a listing account) has no home: `reject` or `revert` the new value, and leave a missing one alone (escalate nothing; say "no home location").
* One event at one place is not enough to `set` a default unless the bio names that place.
* The new value agrees with the bio and events at the level that matters (same venue, or same city for a city-wide organizer): `approve` / `accept`. It does not, and a candidate does: `correct`. It does not, and no candidate is right: `reject` / `revert`.
* A venue name shared by several cities, or a bio and events that name different places: escalate (`conflicting-evidence`).
* You never write a place that is not a candidate. If the right place is one you can name but it is not listed, escalate (`no-fitting-action`) and say which place, in chat only.

A missing-location item with no certain answer is simply left: do not open an issue for it.
