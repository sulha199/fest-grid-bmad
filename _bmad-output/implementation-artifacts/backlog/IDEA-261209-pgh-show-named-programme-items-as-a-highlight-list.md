---
backlog_id: IDEA-261209-pgh
title: "Show the named programme items of a one-event post as a highlight list"
captured: 2026-12-09
---

# IDEA-261209-pgh: named programme items as a highlight

## Capture

Found in the Epic 11 POC (`_bmad-output/poc/registration-extraction/`, `findings.md` 12.10 and 12.11). One gate post is a one-day occasion with three programme items that share a day, a place and a ticket. Production grouping rule c keeps it as one event with three schedules, and the owner decided on 2026-12-09 that the reference count is 1. The worry was that the three items also attract visitors, and that they get hidden inside the schedule rows.

## What the design does today

- The main flag (AD-58 rule 2) only picks which row gives the card date. It cannot separate a programme item from a repeated day: production has no event with two main rows, and RC marks every event-stage row main.
- The highlight (AD-59) is composed in code from typed facts (prizes, promos, inclusions, free entry, speakers). Schedule names are never part of it.

## Measured (stored production schedules, 4183 events, offline)

509 events have two or more rows. 232 have two or more event-stage rows with different titles within 7 days. After stripping day, session, week, number and weekday labels, 167 still differ and 77 have three or more such items. 65 of the 232 are only numbered or day-labelled. Not measured: event type, own price or registration per item, performers inside titles.

## Direction accepted by the owner (2026-12-09)

Show the item names as a highlight list: for events with three or more named items, or two or more when speakers are present. It is a new kind of highlight fact derived in code from the schedule titles, not a flag on the schedule row and not a new model field.

## Not decided

- The exact thresholds and the label-stripping rule (list lives in the composer, needs a property test).
- Epic slot: the composer story (11.7) or a new story, and the detail-page section (11.14).
- Items with their own ticket, price or registration are separate events by the grouping rules, so they never reach this list.
- Whether the list goes through the replay gate (no prompt change, so probably not; code-only).
