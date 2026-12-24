import { EventType } from '@festgrid/shared-types';

/**
 * Story 11.27 (owner, 2026-12-23): `ACTIVITY` is decided by code from the post-extraction call's `participationMode`, not by the
 * main extraction prompt, which does not offer it (with the type in that prompt, a post of several competitions came back as one
 * event). `move` (people take part without ranked winners) makes the event `ACTIVITY` and not `COMPETITION`; `compete` makes it
 * `COMPETITION`. Any other mode, or none (the call failed), leaves the types as the model returned them.
 */
export function applyParticipationModeToTypes(types: readonly string[], mode: string | null | undefined): string[] {
  if (mode === 'move') return [...new Set<string>([...types.filter((type) => type !== EventType.COMPETITION), EventType.ACTIVITY])];
  if (mode === 'compete') return [...new Set<string>([...types.filter((type) => type !== EventType.ACTIVITY), EventType.COMPETITION])];
  return [...types];
}
