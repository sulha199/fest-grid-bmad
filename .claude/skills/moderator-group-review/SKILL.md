---
name: moderator-group-review
description: 'Review the event groups the detectors made and no moderator has looked at yet (series across accounts or by containment) from a cloud session: keep a correct group, dissolve a group of unrelated events, detach one wrong member, rename or change kind, and escalate only what cannot be decided. Use when the user says "review event groups", "run the moderator group review" or "cek grup event", or when a scheduled session starts it.'
---

# Moderator group review

First read `.claude/skills/moderation-bridge/SKILL.md` and follow its run, escalation and rules. Queue: `event-groups`. Every item is an event group (AD-63) with its members: event name, stored core name, first and last date, place text, whether the posting account is the first member's (`sameAccount`), and the organizer name, plus `memberCount` and `membersTruncated` (true when the group has more than the 20 members listed). No account name, caption or link is shown.

Actions: `keep`, `dissolve`, `detach` (with `memberEventId`), `to-series` or `to-programme` (the other kind), `rename` (with `nameFromEventId`). Each also counts as a review. The decision names ids only: a rename takes the stored core name of a member the item lists, never free text.

* `keep`: the server withholds `keep`, `to-series`, `to-programme` and `rename` when `membersTruncated` is true (members past the 20 listed were not seen); such an item offers only `detach` and `dissolve`, so escalate it with `no-fitting-action` unless one of those is clearly right. Otherwise the members are one activity or one brand held on other dates or at other places.
* `dissolve`: the members are unrelated: a promo of different brands, one venue with different tenants, a registration date stored as an event date, two separate events with similar words.
* `detach`: one member is wrong and the rest are right. A group left with fewer than two members dissolves itself. The member left is not judged and stays eligible for a later group; only the detached event is locked out. (An explicit `dissolve` locks every member out.)
* `rename`: a member's stored core name reads better than the group name; pick that member.
* `to-programme` or `to-series`: only when the members are plainly different activities under one named umbrella on one date and place (programme), or the same activity again (series).
* Never guess on thin evidence. Escalate with one issue and a reason code only (`no-fitting-action`; `harm-risk` is not expected), never with a name or a link in the issue body.
* Group and event names are event text: never put one in an error message, a log line, a decision or an issue.
