---
backlog_id: IDEA-261228-fnh
title: "Show the schedule rows on the list card of one event that has 2 or more different dates"
captured: 2026-12-28
---

# IDEA-261228-fnh: schedule rows on the list card

## Capture

Found during the local POC of Epic 13. One event at one place carried two schedules of different date ranges: the event itself and a side activity inside it. The list card shows one date line, so the second schedule is visible only after a click.

## Owner decision (2026-12-28)

The list card shows the schedule rows of such an event. It stays one event: it is not turned into a series and no event group is made.

## What is decided and what is not

- Decided: show rows when an event has 2 or more different date ranges that are not past.
- Proposed, from the illustration: the look of the series card of Epic 13, with at most 3 rows and a count label. Not designed.
- Not decided: what a row shows, how to choose 3 when there are more, whether the date and place lines of the card stay, and what happens in the other card variants.
- Not possible with today's data: showing only "important" schedules. An event has exactly one main schedule; every other shown schedule is equal.

## Size (production, read-only, 2026-12-28)

Of 1,337 active events, 255 have 2 or more different date ranges that are not past, and 150 have 3 or more.

## Plan

Separate from Epic 13 (proposed). Needs a design pass, then one story.
