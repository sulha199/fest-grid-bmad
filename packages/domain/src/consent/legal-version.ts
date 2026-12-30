/**
 * Story 17.1 (AD-76 rule 4, decision D3): the version of the legal documents that users must accept.
 * It is separate from the `lastUpdated` date of the four files in `apps/web/content/legal/`. It is raised only for a material change that
 * users must accept again; a typo or a clarification raises `lastUpdated` only. See `CLAUDE.md` section 8.
 * Typed `number` on purpose: a literal type `1` would break a later raise.
 */
export const CURRENT_LEGAL_VERSION: number = 2;
