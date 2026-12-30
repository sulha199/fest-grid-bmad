---
backlog_id: IDEA-261230-ig4
title: "Multi-city Discovery: build the list mostly from events in the visitor's area"
captured: 2026-12-30
---

# IDEA-261230-ig4: Multi-city Discovery

## Capture

Most events today are in Yogyakarta. The owner may later add other cities as major sources. Discovery then needs to detect the visitor's area and serve a bucket that is mostly events held in that area.

This is a note only. The work in focus is the anonymous bucket (a new selection on every page load), which should prepare the data structure for more than one area.

## Starting points (proposals, not decided)

- An area is a centre and a radius (a metro area), not an administrative city name: "Jogja" covers Kota Yogyakarta, Sleman and Bantul.
- `discovery_buckets` gets an `area_key` (today one value, `all`), and the anonymous row is unique per `area_key` instead of single.
- An event's area is worked out from its schedule coordinates when the bucket is built.
- Area detection: the browser location when already granted, else IP geolocation, else the default area.
- Check pin quality before splitting by area. On 2026-12-30, of the 356 events in the anonymous list: 169 had a pin within 40 km of central Yogyakarta, 96 had a pin farther away and 91 had no pin. Some far pins may be geocoding errors (BUG-066); not checked.
- Before a second area is written, drop the index `discovery_buckets_one_anonymous_idx` (kept by migration 0119 for the previous API; it allows only one shared row). See `deferred-work.md`, 2026-12-30.
