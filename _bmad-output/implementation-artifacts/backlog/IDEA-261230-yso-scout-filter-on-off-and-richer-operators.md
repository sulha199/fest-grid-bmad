---
backlog_id: IDEA-261230-yso
title: "Scout filters: switch each filter on or off, and richer plain-language operators"
captured: 2026-12-30
---

# IDEA-261230-yso: Scout filters: switch each filter on or off, and richer plain-language operators

## Capture

The owner asked (2026-12-30) for three things on Scout filters:

1. Turn each saved filter on or off, so the list can show one or two filters instead of all of them.
2. More operators for the choice parts (type, category): "one of", "contains all of", and the negation of each.
3. More operators for the keyword: "text contains", "contains the exact word", and the negation of each.

The operators must be friendly for people who are not technical.

## Today

Every saved filter always applies. A filter has no on/off field. Parts are combined with AND, filters with OR; inside type and category any one chosen value is enough; the keyword works as the search box does (PRD 3.23, FR158).

## Design points (nothing here is decided)

- **Wording.** Plain sentences in both languages, not operator names. First ideas: "Any of these", "All of these", "None of these", "Not all of these"; "Contains", "Contains the word", "Does not contain", "Does not contain the word". To be tested with a non-technical reader.
- **Defaults.** Existing filters keep today's meaning without any action by the user.
- **Negative-only filters.** A filter made only of negations matches almost the whole catalogue: decide whether it needs at least one positive part.
- **On/off state.** Saved to the account, or reset on each visit. Also what the page shows when every filter is off.
- **Caching** (owner). The held list is tied to the exact set of filters that run, so each on/off tap would start a new search and replace the list. The design must say how repeated switching stays fast and cheap: for example keep the recent combinations, or keep the matches per filter and merge them on the device. Include what happens on return to the page and when the catalogue changes.
- **Cost.** "All of", "not" and exact-word matching change the event query that every list shares: evaluate the cost per row first (`project-rules/backend-database.md`).
- **Elsewhere.** The number of saved filters allowed does not change with a switch being off, unless the owner decides otherwise.

## Links

- Epic 16 (Scout): Stories 16.6 to 16.11; contracts `planning-artifacts/scout-shared-contracts.md`.
