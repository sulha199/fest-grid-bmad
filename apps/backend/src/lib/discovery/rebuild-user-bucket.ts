import { resolveTodayISO } from '@festgrid/domain/events';
import type { DiscoveryBuiltBy, DiscoveryLists } from '@festgrid/domain/discovery';
import { buildUserLists, loadUserBuildInputs } from './build-user-bucket.js';
import { loadDiscoveryCandidatesByList } from './load-candidates.js';
import { writeUserBucket } from './user-bucket-store.js';
import { claimOnDemandBuild } from './user-discovery-state.js';

export type RebuildOutcome =
  | { status: 'BUILT'; lists: DiscoveryLists<string[]>; generatedAt: Date }
  | { status: 'REFUSED' }
  | { status: 'REVOKED' }
  | { status: 'FAILED' };

type CandidatesLoader = typeof loadDiscoveryCandidatesByList;
let candidatesLoader: CandidatesLoader = loadDiscoveryCandidatesByList;

/** Test seam (the repo's setter convention): a loader that throws proves that a failed build serves the old row or `DATE`. */
export function setUserCandidatesLoaderForTest(fn: CandidatesLoader | null): void {
  candidatesLoader = fn ?? loadDiscoveryCandidatesByList;
}

/**
 * Story 15.5 (AD-66 rules 2, 5 and 6): claim the on-demand slot, load the candidates (with the user id, so the user's Not interested and
 * reported events are already out), load the inputs, rank and accumulate, write through the one writer, log one line. It never throws: a
 * failure is `FAILED` (the slot stays spent, so a failing build cannot repeat on every read). `now` is the time the inputs are read and
 * becomes `generated_at`; the location belongs to this build only, is never stored and never logged. Statements run one after another.
 */
export async function rebuildUserBucket(args: {
  userId: string;
  now: Date;
  timezone: string;
  location: { latitude: number; longitude: number } | null;
  builtBy: Exclude<DiscoveryBuiltBy, 'DAILY'>;
  dayChanged?: boolean;
  exemption?: 'ALLOWED' | 'NONE';
}): Promise<RebuildOutcome> {
  const { userId, now, timezone, location, builtBy, dayChanged = false, exemption = 'ALLOWED' } = args;
  const startedAt = Date.now();
  try {
    const claimed = await claimOnDemandBuild({ userId, now, exemption, dayChanged });
    if (!claimed) {
      console.log(JSON.stringify({ event: 'discovery_user_build_refused', builtBy }));
      return { status: 'REFUSED' };
    }
    const candidates = await candidatesLoader({ userId, now, timezone });
    const candidatesAt = Date.now();
    const inputs = await loadUserBuildInputs({ userId, now });
    const inputsAt = Date.now();
    const lists = await buildUserLists({ userId, now, timezone, candidates, browserLocation: location, inputs });
    const rankedAt = Date.now();
    const written = await writeUserBucket({ userId, lists, forDay: resolveTodayISO(now, timezone), generatedAt: now, builtBy });
    const doneAt = Date.now();
    console.log(JSON.stringify({
      event: 'discovery_user_build',
      builtBy,
      outcome: written,
      candidates: { anytime: candidates.anytime.length, today: candidates.today.length, next7: candidates.next7.length },
      sizes: { anytime: lists.anytime.length, today: lists.today.length, next7: lists.next7.length },
      durationMs: doneAt - startedAt,
      parts: { candidatesMs: candidatesAt - startedAt, inputsMs: inputsAt - candidatesAt, rankingMs: rankedAt - inputsAt, writeMs: doneAt - rankedAt },
    }));
    return written === 'REVOKED' ? { status: 'REVOKED' } : { status: 'BUILT', lists, generatedAt: now };
  } catch (error) {
    // Error name only: no id, coordinate or category in a log (AD-69 rule 4, security).
    console.error(JSON.stringify({
      event: 'discovery_user_build',
      builtBy,
      outcome: 'FAILED',
      message: error instanceof Error ? error.name : 'error',
      durationMs: Date.now() - startedAt,
    }));
    return { status: 'FAILED' };
  }
}
