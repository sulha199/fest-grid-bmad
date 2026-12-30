---
backlog_id: IDEA-261230-pt4
title: "Show another source post when the primary post cannot be embedded"
captured: 2026-12-30
---

# IDEA-261230-pt4: Show another source post when the primary post cannot be embedded

## Capture

Only the primary post of an event expands to the embed (`EventSourcePosts`, Story 11.25). When that post cannot be shown and another linked post is still online, the visitor sees "This content is no longer available" (or the stored image, for an opted-in account).

## Not decided

Whether to fall back automatically or let every source row expand, and how to say which account the shown post belongs to. A wider change also costs one oEmbed call per post tried.
