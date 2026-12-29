import type { EventLink } from '@festgrid/shared-types';
import { classifyQrPayload } from './classify-qr-payload.js';
import { normalizeEventLinkUrl } from './match-scoring.js';
import { sanitizeEventLinks } from './sanitize-event-links.js';
import type { LinkRegistrationOptionDraft, RegistrationOptionDraft } from './select-registration-options.js';

/** Story 12.2: at most this many decoded links become options of one event. */
export const MAX_QR_REGISTRATION_OPTIONS_PER_EVENT = 3;

export interface SelectQrRegistrationOptionsContext {
  /** How many events the post yields after the per-post cap. Drafts are returned only when it is exactly 1 (the rule of phones, Story 12.8 D4). */
  postEventCount: number | undefined;
  /** The links the model read from the post: a decoded URL that matches one of them (by normalized URL) takes its label, else the label is null. */
  links: readonly EventLink[] | undefined;
  /** The options the existing rule already picked: a decoded URL that is among them is not added again. */
  existing?: readonly RegistrationOptionDraft[];
}

/**
 * Story 12.2 (AD-57 Rule 4): the registration options a post's decoded QR payloads add (pure, no network). One `LINK` / `QR` draft per usable
 * URL in payload order, deduplicated by normalized URL, never more than `MAX_QR_REGISTRATION_OPTIONS_PER_EVENT`, and always `lowConfidence`
 * (the value was read from an image, AD-55 Rule 1). A payment or unusable payload adds nothing. The label is never written by a model for a
 * QR: it is the label of the model-read link with the same normalized URL, else null.
 */
export function selectQrRegistrationOptions(
  payloads: readonly string[],
  context: SelectQrRegistrationOptionsContext
): LinkRegistrationOptionDraft[] {
  if (context.postEventCount !== 1) {
    return [];
  }
  const seen = new Set<string>();
  for (const draft of context.existing ?? []) {
    if (draft.url !== null) {
      seen.add(normalizeEventLinkUrl(draft.url));
    }
  }
  const labels = new Map<string, string>();
  for (const link of sanitizeEventLinks(context.links as EventLink[] | undefined) ?? []) {
    const key = normalizeEventLinkUrl(link.url);
    if (link.label !== undefined && !labels.has(key)) {
      labels.set(key, link.label);
    }
  }

  const drafts: LinkRegistrationOptionDraft[] = [];
  for (const payload of payloads) {
    if (drafts.length >= MAX_QR_REGISTRATION_OPTIONS_PER_EVENT) {
      break;
    }
    const classified = classifyQrPayload(payload);
    if (classified.kind !== 'url') {
      continue;
    }
    const key = normalizeEventLinkUrl(classified.url);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    drafts.push({ type: 'LINK', url: classified.url, label: labels.get(key) ?? null, source: 'QR', lowConfidence: true });
  }
  return drafts;
}
