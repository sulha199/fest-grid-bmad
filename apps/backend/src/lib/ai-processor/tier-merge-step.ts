import type { GeminiEventPayload } from '@festgrid/domain';
import { applyTierMerge, decideTierMerge } from '@festgrid/domain';
import { loadBackendEnv } from '../../env.js';

/*
 * Story 11.23 (AD-62, PRD 3.7 round 4) -- the tier merge step of the AI-processor path. It runs right after the post-extraction call, on the
 * events of a NEW extraction only (never on the stepped path, the moderator preview or Apply, or any backfill; existing events are never merged;
 * the preview only counts what the merge would leave, `countEventsAfterTierMerge`).
 * The rule is the pure `decideTierMerge` / `applyTierMerge` in `packages/domain`; this file holds only the switch, the log and the call.
 *
 * Switch off (the default, `TIER_MERGE_ENABLED`): the decision is made and logged, and the events are returned UNCHANGED (the same array).
 * Switch on: the events are replaced by the merged result. No model request, no database call, no geocode call in either case.
 *
 * Contract (AD-52): it never throws; an error leaves the events unchanged and logs one `outcome=failed reason=<error class name>` line (the class
 * name only, never the message). One `console.info` line per multi-event post, counts and condition names only: no caption, account, event or
 * place name, no schedule text. The post id is in the runtime line only (never in a committed example). Story 11.24 reads these lines with a
 * CloudWatch Logs Insights query.
 */

export interface TierMergeStepContext {
  postId: string;
  /** The caption while the caller still has it (only for the tier price confidence). */
  sourceText?: string | null;
  /** The switch, read once per run by the caller (`loadBackendEnv().tierMergeEnabled`); read here when absent. */
  tierMergeEnabled?: boolean;
}

/**
 * Story 12.8 (review round 1): how many events the ingest path would hold after this step, for the moderator preview, which never merges and
 * only needs the count to decide whether a post is a one-event post (registration phones). Same decision and switch as `runTierMergeStep`,
 * no log line, never throws (an error counts the events as they are).
 */
export function countEventsAfterTierMerge(events: GeminiEventPayload[], context: { sourceText?: string | null; tierMergeEnabled?: boolean }): number {
  if (events.length < 2) return events.length;
  try {
    const enabled = context.tierMergeEnabled ?? loadBackendEnv().tierMergeEnabled;
    if (!enabled) return events.length;
    const decision = decideTierMerge(events, { caption: context.sourceText });
    return decision.outcome === 'merge' ? applyTierMerge(events, decision, { caption: context.sourceText }).length : events.length;
  } catch {
    return events.length;
  }
}

function failureReason(error: unknown): string {
  return error instanceof Error ? error.name.slice(0, 40) : typeof error;
}

/** The events to use for the rest of the run: the input itself unless the switch is on and a group merged. */
export function runTierMergeStep(events: GeminiEventPayload[], context: TierMergeStepContext): GeminiEventPayload[] {
  if (events.length < 2) return events;
  try {
    const enabled = context.tierMergeEnabled ?? loadBackendEnv().tierMergeEnabled;
    const decision = decideTierMerge(events, { caption: context.sourceText });
    const merged = decision.outcome === 'merge' ? applyTierMerge(events, decision, { caption: context.sourceText }) : events;
    // The tiers of the events that were built here (an input event is returned by reference, a merged one is new).
    const inputs = new Set(events);
    const built = merged.filter((event) => !inputs.has(event)).flatMap((event) => event.eventTiers ?? []);
    const modes = decision.modeCounts.map(({ mode, count }) => `${mode}:${count}`).join(',');
    console.info(
      `[tierMerge] post=${context.postId} switch=${enabled ? 'on' : 'off'} decision=${decision.outcome} failed=${decision.failed ?? 'none'} ` +
        `events=${decision.eventCount} groups=${decision.groups.length} merging_groups=${decision.mergingGroups} ` +
        `merged_events=${decision.mergedEvents} half=${decision.half.counted}/${decision.half.total} modes=${modes} ` +
        `tiers=${built.length} priced_tiers=${built.filter((tier) => typeof tier.price === 'number').length} ` +
        `vendor_sponsor_tiers=${built.filter((tier) => tier.audience === 'VENDOR' || tier.audience === 'SPONSOR').length}`
    );
    return enabled ? merged : events;
  } catch (error) {
    console.warn(`[tierMerge] post=${context.postId} outcome=failed reason=${failureReason(error)}`);
    return events;
  }
}
