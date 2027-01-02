---
backlog_id: IDEA-270102-xfb
title: "Discovery: rank events partly by what many users favorite, schedule and read"
captured: 2027-01-02
---

# IDEA-270102-xfb: Trend signal in Discovery

## Capture

The owner wants to build this. Use the signals of different users (favorite, calendar addition, read of 5 or 10 seconds) to detect trending events, and use the trend as a factor when a Discovery bucket is built. Today a personal list uses only its own user's signals, and the shared list uses none.

## Starting points (proposals, not decided)

- Score an event once a day by the number of distinct users with a signal on it, weighting recent signals more.
- Give trending events their own slot (1 or 2 in every 10 cards) in the shared and personal lists, apart from the interest points.
- Compute it in the existing daily rebuild, with no new service (AWS free tier).
- A change to list order bumps `DISCOVERY_ALGO_VERSION`.

## Open questions

- Is there enough data? Count the events with signals from 3 or more users before building.
- Whose signals count: all users', or only those with personalization on?
- What minimum number of distinct users makes an event trending?
- How to limit self-reinforcement (shown events get more signals).

## Legal documents

Do not edit them before the feature exists (CLAUDE.md section 8: only what is built). The pull request that builds it updates `apps/web/content/legal/{terms,privacy}.{en,id}.md` as needed, and raises `CURRENT_LEGAL_VERSION` if the change is material (using users' activity to order other users' lists is a new purpose).
