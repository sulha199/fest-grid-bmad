/**
 * Story 12.5 -- the share payload and the share-or-copy decision. Pure: browser objects are injected.
 * The payload is the event's title and its own first-party page URL only (AD-55 rule 4, readiness G1-10): never a description, a
 * destination link, a phone number or a registration option.
 */
export interface EventSharePayload {
  title: string;
  url: string;
}

export function buildEventSharePayload({ origin, locale, slug, title }: { origin: string; locale: string; slug: string; title: string }): EventSharePayload {
  return { title, url: `${origin}/${locale}/events/${encodeURIComponent(slug)}` };
}

export type ShareOutcome = 'native' | 'copy' | 'cancelled' | 'error';

export interface ShareEnvironment {
  share?: (data: EventSharePayload) => Promise<void>;
  writeText?: (text: string) => Promise<void>;
}

/** Native share sheet when the browser has one, else copy the link (also when the native share is refused for a reason other than the visitor dismissing it). A dismissed native sheet is `cancelled`, not an error. */
export async function shareEvent(payload: EventSharePayload, env: ShareEnvironment): Promise<ShareOutcome> {
  if (env.share) {
    try {
      await env.share({ title: payload.title, url: payload.url });
      return 'native';
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return 'cancelled';
      // Any other refusal (NotAllowedError, InvalidStateError from a second tap while a sheet is open, a payload the browser will not
      // share) falls through to copying the link when the browser can.
    }
  }
  if (!env.writeText) return 'error';
  try {
    await env.writeText(payload.url);
    return 'copy';
  } catch {
    return 'error';
  }
}
