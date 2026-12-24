/**
 * Story 11.28 (owner, 2026-12-24: "tunda dulu filter AI"): the ONE switch for the AI filter entry points.
 * While it is `false`, the AI button of the filter drawer (`useAIFilter`) shows a "coming soon" message instead of opening the AI flow,
 * and the Settings > AI filters page (`AiFiltersContent`) shows the same message and offers no way to create a filter.
 * Re-enabling is the follow-up story (backlog IDEA-261224-oac), after the Story 11.29 backfill.
 * Typed `boolean` (not the literal `false`) so the code behind the switch stays reachable for the compiler and the linter.
 */
export const AI_FILTER_ENTRY_AVAILABLE: boolean = false;
