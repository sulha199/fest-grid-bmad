---
backlog_id: FIND-261230-591
title: "The public embed-by-slug query calls Meta for any well-formed slug, with no limit of its own"
captured: 2026-12-30
---

# FIND-261230-591: The public embed-by-slug query calls Meta for any well-formed slug, with no limit of its own

## Capture

`Query.instagramEmbedBySlug` is public and builds the post link from the slug without reading the database, on purpose (AD-16). So a slug that belongs to no event still costs one oEmbed call, and enough of them could use up the hourly quota; visitors would then see posts as unavailable. No per-IP budget for it was found in the app code; gateway settings were not measured. Not seen in production.

## Options, not decided

A per-IP budget (`takeIpBudget`), or calling Meta only for a slug that matches a stored event. The second gives up the database-free path of AD-16 on a cache miss.
