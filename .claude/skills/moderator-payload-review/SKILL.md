---
name: moderator-payload-review
description: 'Triage the unprocessed scraper payloads (records that failed validation) from a cloud session: delete the ones that are certainly not a post, and escalate the ones that need a mapper fix or a reprocess, grouped by failure. Use when the user says "review unprocessed payloads", "run the moderator payload review" or "cek payload gagal", or when a scheduled session starts it.'
---

# Moderator payload review

First read `.claude/skills/moderation-bridge/SKILL.md` and follow its run, escalation and rules. Queue: `unprocessed-payloads`. The one action is `delete` (a soft delete: the row is kept and hidden).

* `delete`: the raw record holds no post: a vendor error object, an empty result, a profile-not-found or private-account notice, a warning-only record.
* Never delete a record that holds a real post (a caption, a post URL or short code, images). It failed because of our mapping or schema, so deleting it loses the post.
* Records that failed for the same reason are one problem. Read the mapper (`apps/backend/src/lib/scraper/`) and the record, and report the cause and the fix you propose, once per group, instead of one question per row. Escalate the group with one issue (`no-fitting-action`), titled with its oldest item id.
* Reprocessing is not available here (it needs the scraper's own services): it stays a button in Moderator Tools.
