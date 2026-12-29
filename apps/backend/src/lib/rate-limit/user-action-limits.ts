import type { UserBudgetLimits } from './user-budget.js';

// Story 17.3: per-user daily caps. Untested start values (owner, 2026-12-27 and D5, D7): tune from production use. Constants, not environment
// variables: a change is a code change and a deploy. Moderators are exempt from both (the resolvers check the role).
export const EXTRACT_FROM_URL_OPERATION = 'extract-url';
export const EXTRACT_FROM_URL_LIMIT: UserBudgetLimits = { maxRequests: 5, windowMinutes: 1440 };

export const SUBMIT_CORRECTION_OPERATION = 'correction';
export const SUBMIT_CORRECTION_LIMIT: UserBudgetLimits = { maxRequests: 10, windowMinutes: 1440 };
