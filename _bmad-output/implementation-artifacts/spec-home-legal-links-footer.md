---
title: 'Terms and Privacy links at the end of the home page'
type: 'feature'
created: '2026-12-29'
status: 'done'
route: 'one-shot'
---

# Terms and Privacy links at the end of the home page

## Intent

**Problem:** The home page had no link to the Terms of Service or the Privacy Policy in its HTML; both were only in the profile menu, which is built when opened. Google's OAuth branding review reads the home page.

**Approach:** A small in-flow footer at the end of the home page, rendered outside the page's Suspense boundary so it is in the server HTML. It sits at the bottom of the screen on a short page and after the last card on a long one; the menu keeps its links. The owner chose 9 px text from mockups (exception A-13 in `frontend-ui.md`).

Legal docs: no change (the footer only links the existing documents).

Review: self-reviewed in the implementing session; the workflow's independent Blind Hunter subagent was not run.

## Suggested Review Order

**Entry point**

- Outside Suspense, so both links are in the server HTML while the list still loads.
  [`page.tsx:104`](../../apps/web/src/app/[locale]/page.tsx#L104)

**Footer**

- `mt-auto` in `<main>`'s flex column does the short-page and long-page placement.
  [`legal-footer.tsx:18`](../../apps/web/src/features/legal/legal-footer.tsx#L18)

**Peripherals**

- Both locales, the server HTML case, axe, keyboard and virtual screen reader.
  [`legal-footer.test.tsx:36`](../../apps/web/src/features/legal/legal-footer.test.tsx#L36)
  [`legal-footer-wcag.test.tsx:26`](../../apps/web/src/a11y/legal-footer-wcag.test.tsx#L26)

- The 9 px exception and its conditions.
  [`frontend-ui.md:60`](../project-rules/frontend-ui.md#L60)
