---
title: 'Mobile filter drawer is covered by the bottom tab bar'
type: 'bugfix'
created: '2026-12-30'
status: 'done'
route: 'one-shot'
---

# Mobile filter drawer is covered by the bottom tab bar

## Intent

**Problem:** On a phone the open filter drawer of the discovery header sat at `z-10` under the tab bar (`z-chrome`), and the ambient banner pushed its end off the screen, so the last categories could not be reached.

**Approach:** While the drawer is open the header card takes the AD-33 `Overlay-sticky` tier, and the drawer's height cap subtracts the banner height.

Legal docs: no change.

Verified in a browser at 320x568, 360x640, 390x844, 412x915, 667x375, 834x1112 and 1280x720. Below 600 px of height the banner is in the page flow, so the drawer's end shows after the page scrolls (as before).

## Suggested Review Order

**Layer tier**

- Entry point: the open drawer raises the header over the tab bar.
  [`EventDiscoveryPanel.tsx:137`](../../packages/ui/src/features/events/EventDiscoveryPanel.tsx#L137)

- The tier is chosen in one place, so two z classes never compete.
  [`app-header.tsx:59`](../../packages/ui/src/core/app-header.tsx#L59)

**Height cap**

- The banner height comes off the cap, on every width.
  [`EventDiscoveryPanel.tsx:179`](../../packages/ui/src/features/events/EventDiscoveryPanel.tsx#L179)

**Tests**

- Pins the tier while open and closed, and the cap.
  [`EventDiscoveryPanel.test.tsx:322`](../../packages/ui/src/features/events/EventDiscoveryPanel.test.tsx#L322)
