// Story 16.1 (Epic 16 Scout, AD-74; scout-shared-contracts.md 4.2). The closed list of "coming soon" feature ids is code, not a database
// list: `feature_interests.feature_id` has a length CHECK only, so a new feature needs no migration.

export const COMING_SOON_FEATURES = ['scout_extra_filter', 'scout_filter_notification'] as const;
export type ComingSoonFeatureId = (typeof COMING_SOON_FEATURES)[number];

const COMING_SOON_FEATURE_IDS: ReadonlySet<string> = new Set(COMING_SOON_FEATURES);

/** True only for an id of `COMING_SOON_FEATURES` (a Set lookup, so an inherited key such as `toString` is not one). */
export function isComingSoonFeatureId(value: string): value is ComingSoonFeatureId {
  return COMING_SOON_FEATURE_IDS.has(value);
}

export const COMING_SOON_SURFACES = ['scout_add_filter', 'scout_filter_row', 'scout_filter_editor'] as const;
export type ComingSoonSurface = (typeof COMING_SOON_SURFACES)[number];

export const COMING_SOON_INTEREST_SCORES = { coming_soon_opened: 1, coming_soon_subscribed: 5, coming_soon_unsubscribed: -5 } as const;

export const FEATURE_INTEREST_CHANGES = ['CREATED', 'REMOVED', 'UNCHANGED'] as const;
export type FeatureInterestChange = (typeof FEATURE_INTEREST_CHANGES)[number];
