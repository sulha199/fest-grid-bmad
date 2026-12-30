---
backlog_id: IDEA-261230-xbu
title: "Detect posts that announce a cancellation or postponement of a stored event"
captured: 2026-12-30
---

# IDEA-261230-xbu: Detect posts that announce a cancellation or postponement of a stored event

## Capture

Extraction has no notion of a cancellation or postponement notice (no such term in the backend or package sources on 2026-12-30). The signals today are user reports (3 distinct users within 7 days hide the event) and a moderator. A later post that says so is a stronger signal than a deleted post, and organizers may also edit the caption of the stored post.

## Not decided

What the page shows, whether a moderator confirms first, how a notice is matched to its event, and whether edited captions of stored posts are read again. A change to the extraction prompt or schema goes through the replay gate (AD-61).
