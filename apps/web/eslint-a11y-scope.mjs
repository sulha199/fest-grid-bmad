import jsxA11y from "eslint-plugin-jsx-a11y";

// The surfaces `apps/web` owns under the WCAG 2.2 AA commitment (project-context.md "Accessibility", rule 8):
// the navbar wrapper, the event list and event detail features (including the report and correction dialogs),
// and the pages that render event cards. A surface joins this list when it joins the commitment. Tests are excluded.
// (`[[]` is the glob escape for a literal `[`, as the folder is named `[locale]`.)
export const a11yFiles = [
  "src/components/layout/**/*.{ts,tsx}",
  "src/features/events/**/*.{ts,tsx}",
  "src/features/discovery/**/*.{ts,tsx}",
  "src/app/[[]locale]/home-content.tsx",
  // The Terms / Privacy links at the end of the home page.
  "src/features/legal/legal-footer.tsx",
  "src/app/[[]locale]/favorites/favorites-content.tsx",
  "src/app/[[]locale]/feed/feed-content.tsx",
  // Story 15.3: the viewed-history page and the Privacy settings page (`/settings/privacy`) with its three-button dialog.
  "src/app/[[]locale]/history/history-content.tsx",
  "src/app/[[]locale]/settings/privacy/privacy-content.tsx",
  "src/app/[[]locale]/settings/privacy/keep-history-off-dialog.tsx",
  // Story 15.10 (slice review C17): the personalization panel (switch, confirm dialog, status).
  "src/app/[[]locale]/settings/privacy/personalization-panel.tsx",
  // Story 12.4 part B: the first-party "link no longer available" page served by `/go/[id]`.
  "src/app/[[]locale]/link-unavailable/**/*.{ts,tsx}",
  // Story 12.10 part B (B4.6, review patch): the three new first-party `/go/` pages and their shared components.
  "src/app/[[]locale]/link-rate-limited/**/*.{ts,tsx}",
  "src/app/[[]locale]/link-call/**/*.{ts,tsx}",
  "src/app/[[]locale]/link-warning/**/*.{ts,tsx}",
  "src/features/go/**/*.{ts,tsx}",
  // Story 16.7: the connected Scout location dialog and the map sheet moved out of settings (rule 8: a new `apps/web` surface joins).
  "src/features/scout/**/*.{ts,tsx}",
  // Story 16.10 (review round 2, rule 8): the Scout page itself.
  "src/app/[[]locale]/scout/**/*.{ts,tsx}",
  "src/features/locations/place-picker-map-sheet.tsx",
  // Story 16.5 (review patch): the web side of the shared coming-soon popup (rule 8: a new `apps/web` surface with a dialog joins).
  "src/features/coming-soon/**/*.{ts,tsx}",
  // Story 17.1a (review patch): the consent screen, its gate and the shared 18+ checkbox, and the login content (sentence with the two links).
  "src/features/consent/**/*.{ts,tsx}",
  "src/app/[[]locale]/login/login-content.tsx",
  // Story 12.4a: the "Link blocks" tab of Moderator Tools (its files all start with `link-block`).
  "src/app/[[]locale]/moderator/tools/link-block*.{ts,tsx}",
];
export const a11yIgnores = ["**/*.test.{ts,tsx}"];

const isOff = (setting) => {
  const level = Array.isArray(setting) ? setting[0] : setting;
  return level === "off" || level === 0;
};

/** The jsx-a11y recommended rules: every rule the preset turns on is raised to `error`; rules it turns off stay off. */
export const a11yRules = Object.fromEntries(
  Object.entries(jsxA11y.flatConfigs.recommended.rules).map(([name, setting]) => [
    name,
    isOff(setting) ? "off" : Array.isArray(setting) ? ["error", ...setting.slice(1)] : "error",
  ]),
);

export { jsxA11y };
