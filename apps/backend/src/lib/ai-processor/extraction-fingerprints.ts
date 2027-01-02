/**
 * Story 11.4 (AD-61, FR141, owner condition a) -- the fingerprints of the four frozen extraction calls, recorded ONCE here.
 * A fingerprint is the first 16 hex characters of the sha256 of the system text and of the response schema. Gate: the main call is Story
 * 11.34's (Story 11.2 replay gate, 2026-12-26, 6 runs of 23 posts: OWNER DECISION, accepted by the owner with a per-post slack of 1
 * instead of 0 (one post lost one more run of six than production) and composer precision below the previous release within noise;
 * a first set on 2026-12-25 did not pass). Before it, Story 11.27's (2026-12-24: PASS on the 22-post set; a second 16-post set FAILED on answers cut off by a runaway
 * `slideRoles` list, accepted by the owner, BUG-261224-tqr). The release candidate before it passed gate R7 (2026-12-10, findings 12.17); the post-extraction call v4 (arms S and X) and the per-event tier call v3 passed the blind
 * gate and were frozen by the owner on 2026-12-12 (findings 12.24, final-prompt-package section 9). Checked offline on 2026-12-13.
 * Arms S and X are now Story 11.39's (the `publicService` question): replay gate 2026-12-29, 6 runs of 72 posts, verdict PASS with no harm to
 * arm B. The same run's labelled Public Service recall was 6 of 12, under Story 11.38's 80% limit, with no false positive; the owner accepted
 * it on 2026-12-29. The tier call did not change.
 *
 * Serializations differ per call and `extraction-fingerprint.ratchet.test.ts` reproduces each: the main call hashes the system text and the
 * COMPACT `JSON.stringify(responseSchema)` of the built request (publish date 2026-12-10, 10 events); the second and tier calls hash the
 * system text and `JSON.stringify(schema, null, 1)` with the placeholder event names `<event name 1>` and `<event name 2>` in the enum.
 *
 * To change a prompt, a schema, the model or an output cap: run the replay gate and record the new fingerprint here in the same change.
 * Never edit a text or a schema to make a hash fit (AD-61): stop and ask the owner.
 */
export const EXTRACTION_FINGERPRINT_GATE_REFERENCE =
  'main production: Story 11.2 replay gate 2026-12-26, 6 runs of 23 posts, verdict OWNER DECISION (owner accepted); second call arms S and X: Story 11.2 replay gate 2026-12-29, 6 runs of 72 posts, verdict PASS, tier call v3: findings 12.24 (blind gate, frozen 2026-12-12)';

/** The model the four calls run on, read where production reads it (`env.ts`, `GEMINI_MODEL` default). */
export const EXTRACTION_FROZEN_MODEL = 'gemini-3.5-flash-lite';

export const PLACEHOLDER_EVENT_NAMES = ['<event name 1>', '<event name 2>'] as const;

export interface CallFingerprint {
  system: string;
  schema: string;
}

export const EXTRACTION_FINGERPRINTS = {
  main: { system: '16e171de2516c251', schema: 'c983ca972abd9748' },
  secondS: { system: '2622dc316446fb38', schema: '7b6adb2249047e02' },
  secondX: { system: '8129bed1f99feab3', schema: 'cbf99235b542c0ed' },
  tier: { system: 'b1c3e3ce67c8617f', schema: 'bfacd2f54dd6ec37' },
} as const satisfies Record<string, CallFingerprint>;

/** The main call's request-level cap. S, X and tier caps are `POST_CALL_OUTPUT_CAP` (post-extraction-prompts.ts), pinned by the ratchet. */
export const EXTRACTION_MAIN_MAX_OUTPUT_TOKENS = 8192;

/** The recorded request-level caps of the post-extraction calls (the ratchet compares `POST_CALL_OUTPUT_CAP` with this copy). */
export const EXTRACTION_RECORDED_OUTPUT_CAPS = { cap: 8192, base: 2048, perItem: 200, extraS: 1500, extraX: 600, tier: 1500 } as const;
