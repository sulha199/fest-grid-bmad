import type { EventLink, RegistrationOptionSource, RegistrationOptionType } from '@festgrid/shared-types';
import { sanitizeEventLinks } from './sanitize-event-links.js';
import { normalizeEventLinkUrl } from './match-scoring.js';
import { maskPhoneE164 } from './registration-option-descriptor.js';

/**
 * One registration link picked from an event's links (Story 12.1, AD-55 Rule 1). The `QR` source is the decoder's (Story 12.2).
 * It has no phone field: a number is a `PhoneRegistrationOptionDraft` (Story 12.8).
 */
export interface LinkRegistrationOptionDraft {
  type: Extract<RegistrationOptionType, 'LINK'>;
  /** A sanitized http(s) URL, as stored in `events.links`. */
  url: string;
  label: string | null;
  source: Extract<RegistrationOptionSource, 'CAPTION' | 'IMAGE'>;
  /** True exactly when `source` is `IMAGE` (the value was read from a picture, AD-55 Rule 1). */
  lowConfidence: boolean;
}

/**
 * One registration phone found by `detectRegistrationPhones` (Story 12.8, AD-55 Rule 2). The number is E.164 and lives only in
 * `registration_options.phone_e164`; there is never a URL (a `wa.me` URL is not stored), and the label comes from a closed list, never
 * from the post. A caption is the only source (a number on an image is not read).
 */
export interface PhoneRegistrationOptionDraft {
  /** `WHATSAPP` when found in a `wa.me` or `api.whatsapp.com/send?phone=` link, `PHONE` when found as written text. */
  type: Extract<RegistrationOptionType, 'PHONE' | 'WHATSAPP'>;
  phoneE164: string;
  url: null;
  label: 'Register' | 'Contact';
  source: Extract<RegistrationOptionSource, 'CAPTION'>;
  lowConfidence: false;
}

/** A registration option as decided by the extraction, before it is written to `registration_options`. */
export type RegistrationOptionDraft = LinkRegistrationOptionDraft | PhoneRegistrationOptionDraft;

/** What a moderator preview shows of an option: the host only (never the URL) and a masked phone (never the number). */
export interface RegistrationOptionPreview {
  type: RegistrationOptionType;
  label: string | null;
  destinationHost: string | null;
  maskedPhone: string | null;
  source: RegistrationOptionSource;
  lowConfidence: boolean;
}

/**
 * Platform hints (Story 12.1c, AD-55 rule 1): form, ticketing and registration platforms. A link whose host is one of these (or a
 * subdomain) is a registration link. A hint only ADDS a signal and is never a gate: a host that is not listed is judged by its label and
 * by the path and query of its URL. General shops, portals, clubs, venues and creator sites do not belong here. One place; an addition is
 * a one-line change with a test. Groups: the starting list of Story 12.1, the platforms the owner named from the data, the owner's list.
 */
export const REGISTRATION_PLATFORM_HINTS: readonly string[] = [
  // Starting list of Story 12.1
  'forms.gle',
  'forms.office.com',
  'typeform.com',
  'tally.so',
  'jotform.com',
  'eventbrite.com',
  'eventbrite.co.id',
  'tiket.com',
  'loket.com',
  'kiostix.com',
  'goersapp.com',
  'yesplis.com',
  'lu.ma',
  'meetup.com',
  'ticketmaster.com',
  'bookmyshow.com',
  // Platforms the owner named from the data (2026-12-17)
  'artatix.co.id',
  'findtix.id',
  'evogate.id',
  'snaptix.id',
  'book101.com',
  'qrtour.id',
  'wootix.id',
  'aftereo.com',
  'goers.co',
  // The owner's group A list (2026-12-17), without the entries above
  'go-tix.id',
  'megatix.co.id',
  'tribunbooking.com',
  'karcis.id',
  'tix.id',
  'eventori.id',
  'agendakota.id',
  'sistic.com.sg',
  'ticketmaster.sg',
  'peatix.com',
  'ticket2u.com.my',
  'cloudjoi.com',
  'allticket.com',
  'thaiticketmajor.com',
  'ticketmelon.com',
  'eventpop.me',
  'ticketbox.vn',
  'smtickets.com',
  'ticketnet.com.ph',
  'tiptip.co',
  'cognitix.id',
  'serenic.id',
  'tixspot.id',
  'mytix.id',
  'belitiket.id',
  'tiketbox.com',
  'tiketevent.id',
  'rajakarcis.com',
  'karcisbola.com',
  'jogjatix.id',
  'karciskita.id',
  'eventkampus.com',
  'raceid.com',
  'run.id',
  'indorace.com',
  'pandarasports.com',
  'imroadrunner.com',
  'cause.id',
  '99virtualrace.com'
];

/** A host plus a path prefix, also a platform hint (a host that serves more than forms is qualified by its path). */
export const REGISTRATION_LINK_PATHS: ReadonlyArray<{ host: string; pathPrefix: string }> = [
  { host: 'docs.google.com', pathPrefix: '/forms' },
  { host: 'tokopedia.com', pathPrefix: '/events' },
  { host: 'dicoding.com', pathPrefix: '/events' }
];

/** Signal 1: words in a link label that make it a registration link, English and Indonesian. Matched as whole words, case-insensitive. */
export const REGISTRATION_LABEL_CUES: readonly string[] = [
  'daftar',
  'pendaftaran',
  'registrasi',
  'register',
  'registration',
  'rsvp',
  'tiket',
  'ticket',
  'tickets',
  'beli',
  'pesan',
  'booking',
  'reservasi',
  'reserve',
  'sign up',
  'signup',
  'join',
  'gabung',
  'ikuti',
  'form',
  'formulir'
];

const LABEL_CUE_PATTERN = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${REGISTRATION_LABEL_CUES.map((cue) => cue.replace(/ /g, '\\s+')).join('|')})(?![\\p{L}\\p{N}])`,
  'iu'
);

/**
 * Signal 2: words in the path or query of a URL (never the host or the fragment) that make it a registration link. Same whole-word,
 * case-insensitive match as the label cues, so `/join` and `?step=register` match while `/joint` and `/ordering` do not.
 */
export const REGISTRATION_PATH_CUES: readonly string[] = [
  'daftar',
  'pendaftaran',
  'registrasi',
  'register',
  'registration',
  'rsvp',
  'tiket',
  'ticket',
  'tickets',
  'checkout',
  'booking',
  'reservasi',
  'apply',
  'join',
  'form',
  'formulir',
  'buy',
  'order'
];

const PATH_CUE_PATTERN = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${REGISTRATION_PATH_CUES.join('|')})(?![\\p{L}\\p{N}])`,
  'iu'
);

/**
 * Hosts whose every link carries a phone number (Story 12.8 stores it as a phone option, never as a `LINK`). Matched as the host or any
 * subdomain of it, so `m.wa.me` is dropped like `wa.me`.
 */
const WHATSAPP_NUMBER_HOSTS: readonly string[] = ['wa.me', 'wa.link', 'api.whatsapp.com'];

/**
 * The longest URL (in UTF-8 bytes) that becomes an option. The unique index `(event_id, type, url)` has a btree row limit of 2704 bytes;
 * a longer URL would fail the insert and roll back the whole ingestion transaction, so such a link stays in `events.links` only.
 */
export const MAX_REGISTRATION_OPTION_URL_BYTES = 2000;

/**
 * The host of a URL, lower-case and without a leading `www.`; `null` when the URL does not parse. Shared with the registration read
 * (Story 12.3) so the host a person sees is computed in one place.
 */
export function getDestinationHost(url: string): string | null {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host.startsWith('www.') ? host.slice(4) : host;
  } catch {
    return null;
  }
}

/** True when `host` is `candidate` or a subdomain of it, matched on a label boundary (`notwa.me` is not `wa.me`). */
export function isHostOrSubdomain(host: string, candidate: string): boolean {
  return host === candidate || host.endsWith(`.${candidate}`);
}

/**
 * True when a link on this host and path carries a phone number (`wa.me`, `m.wa.me`, `wa.link`, `api.whatsapp.com`, `whatsapp.com/send`).
 * The one matcher: the registration picker (Story 12.1) and the outbound link policy (Story 12.4) both call it; never write a second copy.
 */
export function carriesPhoneNumber(host: string, pathname: string): boolean {
  if (WHATSAPP_NUMBER_HOSTS.some((candidate) => isHostOrSubdomain(host, candidate))) {
    return true;
  }
  // `whatsapp.com/send` and `web.whatsapp.com/send`; `chat.whatsapp.com/<code>` (a group invite, no number) is not dropped.
  return isHostOrSubdomain(host, 'whatsapp.com') && (pathname === '/send' || pathname.startsWith('/send/'));
}

/**
 * Decodes percent-escapes run by run; a run that cannot be decoded (`%E0%A4%A`) is kept as written, and a stray `%` or `%zz` is not a
 * run at all, so one malformed escape never stops a valid one elsewhere in the text from being decoded.
 */
function safeDecode(text: string): string {
  return text.replace(/(?:%[0-9a-f]{2})+/gi, (run) => {
    try {
      return decodeURIComponent(run);
    } catch {
      return run;
    }
  });
}

/** Signal 2: a registration word in the path or the query of the URL (never the host, never the fragment). */
function hasPathCue(parsed: URL): boolean {
  return PATH_CUE_PATTERN.test(safeDecode(parsed.pathname)) || PATH_CUE_PATTERN.test(safeDecode(parsed.search));
}

/** Signal 3: the host is on the platform hints list, or its host and path match an entry of the host-and-path list. */
function isPlatformHint(host: string, rawPathname: string): boolean {
  const pathname = rawPathname.toLowerCase();
  return (
    REGISTRATION_PLATFORM_HINTS.some((candidate) => isHostOrSubdomain(host, candidate)) ||
    REGISTRATION_LINK_PATHS.some(
      (entry) =>
        isHostOrSubdomain(host, entry.host) &&
        (pathname === entry.pathPrefix || pathname.startsWith(`${entry.pathPrefix}/`))
    )
  );
}

/** A link is a registration link when ANY of three signals holds: its label has a cue, its path or query has a cue, or its host is a hint. */
function isRegistrationLink(link: EventLink, host: string, parsed: URL): boolean {
  if (link.label !== undefined && LABEL_CUE_PATTERN.test(link.label)) {
    return true;
  }
  return hasPathCue(parsed) || isPlatformHint(host, parsed.pathname);
}

/** A URL without its query string, scheme and leading `www.`, lower-case: the form a caption is searched for. */
function toCaptionSearchForm(url: string): string {
  return normalizeEventLinkUrl(url).replace(/^https?:\/\//, '').replace(/^www\./, '');
}

/**
 * Picks the registration links of an event (Story 12.1, owner answer Q5 of the Epic 12 readiness, AC2). One pure rule over EVERY link of
 * `events.links`, not only the ones in the caption: a link qualifies when ANY of three signals holds (Story 12.1c): its label carries a
 * registration cue, the path or query of its URL has a registration word, or its host is a platform hint. Links with no signal stay in
 * `events.links` only.
 *
 * - Links go through `sanitizeEventLinks` first (idempotent), so no unvalidated URL reaches the table.
 * - A WhatsApp link that carries a number is never a `LINK` option, even with a registration label, path word or query word (Story 12.8 stores a number as a phone).
 * - A URL longer than `MAX_REGISTRATION_OPTION_URL_BYTES` is skipped (it would break the table's unique index); it stays in `events.links`.
 * - The source is code's, never the model's: a URL that appears in the caption text is `CAPTION`; any other is `IMAGE` with
 *   `lowConfidence`. `captionText` of `undefined` means "no caption available" (`IMAGE`); `''` is a real, empty caption (also `IMAGE`).
 * - The result is deduplicated by normalized URL in source order (the first wins, a missing label is filled from a later duplicate). Duplicates
 *   share one normalized URL, so they always share one source: `CAPTION` can never be lowered by an `IMAGE` twin.
 */
export function selectRegistrationOptions(
  links: EventLink[] | undefined,
  captionText: string | undefined
): LinkRegistrationOptionDraft[] {
  const sanitized = sanitizeEventLinks(links);
  if (!sanitized) {
    return [];
  }

  const caption = captionText === undefined ? undefined : captionText.toLowerCase();
  const byKey = new Map<string, LinkRegistrationOptionDraft>();

  for (const link of sanitized) {
    const parsed = new URL(link.url);
    const host = getDestinationHost(link.url) as string;
    if (carriesPhoneNumber(host, parsed.pathname) || !isRegistrationLink(link, host, parsed)) {
      continue;
    }
    if (new TextEncoder().encode(link.url).length > MAX_REGISTRATION_OPTION_URL_BYTES) {
      continue;
    }

    const inCaption = caption !== undefined && caption.includes(toCaptionSearchForm(link.url));
    const source = inCaption ? 'CAPTION' : 'IMAGE';
    const key = normalizeEventLinkUrl(link.url);
    const existing = byKey.get(key);

    if (!existing) {
      byKey.set(key, {
        type: 'LINK',
        url: link.url,
        label: link.label ?? null,
        source,
        lowConfidence: !inCaption
      });
      continue;
    }
    if (existing.label === null && link.label !== undefined) {
      existing.label = link.label;
    }
  }

  return Array.from(byKey.values());
}

/** The shape a moderator preview shows of an option: host only, no URL, and a masked phone, never the number (AD-40, Story 12.1 AC6, Story 12.8 AC 7). */
export function toRegistrationOptionPreview(draft: RegistrationOptionDraft): RegistrationOptionPreview {
  return {
    type: draft.type,
    label: draft.label,
    destinationHost: draft.url === null ? null : getDestinationHost(draft.url),
    maskedPhone: draft.url === null ? maskPhoneE164(draft.phoneE164) : null,
    source: draft.source,
    lowConfidence: draft.lowConfidence
  };
}
