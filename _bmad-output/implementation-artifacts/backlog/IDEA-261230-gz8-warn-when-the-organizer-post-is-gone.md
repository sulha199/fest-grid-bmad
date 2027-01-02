---
backlog_id: IDEA-261230-gz8
title: "Warn on an upcoming event when the organizer post is gone, and send it to a moderator"
captured: 2026-12-30
---

# IDEA-261230-gz8: Warn on an upcoming event when the organizer post is gone, and send it to a moderator

## Capture

The original post of an event is sometimes deleted. A deleted post does not mean the event is cancelled, and a post that is still online does not mean it will take place. Counting the posts that are left says little; whose post is gone says more.

## Proposed (discussed with the owner, not decided as a design)

For upcoming events only. Past events need nothing.

| Situation | Event page | Action |
| --- | --- | --- |
| The organizer or venue post is up, others are gone | nothing extra | none |
| The organizer or venue post is gone, only reposts remain | a warning to check before going | moderator review |
| All posts are gone | a similar warning | moderator review |

A deleted post never hides or cancels an event by itself. The account types (organizer or venue, personal, curator or guide) already exist.

## Detection

- Not from the oEmbed answer: `UNAVAILABLE` also covers private posts, embeds turned off and failed calls, and Meta limits oEmbed to showing the post (read from search results; Meta's page was not opened).
- A post missing from a newest-posts scrape is not evidence that it was deleted.
- Candidate: a scraper re-check by link of the posts of upcoming events. It costs money per post; cadence and cost are not estimated.

The Terms of Service already say that a post can be deleted while the event stays listed (PR 582).
