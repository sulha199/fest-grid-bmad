/*
 * Story 11.1 (AD-61) -- THE production extraction prompt and response schema. This is the only file that holds them: a change
 * to either goes through a variant and the replay gate (Story 11.2), never inline in build-gemini-request.ts.
 * build-gemini-request.request-lock.test.ts locks the whole request byte for byte.
 *
 * Story 11.4 (AD-61, FR141): the text and schema are now the frozen release candidate RC of the main call (formal gate R7,
 * 2026-12-10, findings 12.17): six stage values, typed facts (`prizes`, `promos`, `inclusions`, `isFree`), the speaker-name item
 * and a request-level `maxOutputTokens` of 8192. They are the production prompt plus ONE block of new instructions at the end
 * (WHAT MAKES THIS EVENT WORTH ATTENDING, SCHEDULE STAGE, SPEAKER NAMES). NEVER edit them: `extraction-fingerprint.ratchet.test.ts`
 * pins the fingerprint of the last passed gate and fails on any change; a new field never goes into the main call.
 *
 * Story 11.27 (AD-44, AD-61): the `PARENTING` and `NATURE_AND_ADVENTURE` categories reach the prompt by derivation (two glossary entries, one
 * reworded entry, the boundaries in `event-category-definitions.ts`, the category enum of the schema). The `ACTIVITY` type does NOT: it is in
 * CODE_DERIVED_EVENT_TYPES and set from the second call's `participationMode` (owner, 2026-12-23), because with it in this prompt a post of
 * several competitions came back as one event. Gate recorded 2026-12-24 as
 * `9d0bca31a0eac8e0+bb15322e8ab17692`; verdicts in extraction-fingerprints.ts.
 *
 * Story 11.34 (AD-61, proposal OPEN Q-h): ONE optional schedule field, `datePrecision` (`day` | `month`), enters the main call by the owner's
 * decision, with rule 4e and two ROUNDUP HANDLING clauses (a month counts as a readable date; daily and weekly patterns are skipped). This is
 * a CANDIDATE: the fingerprint of this text is recorded in extraction-fingerprints.ts and here only after the owner's replay gate PASS, so the
 * ratchet is red until then (owner, 2026-12-25). Never edit a hash, a prompt text or a schema to make it pass.
 */
import { EventType, EventCategory, SCHEDULE_STAGES, CODE_DERIVED_EVENT_TYPES, DATE_PRECISIONS } from '@festgrid/shared-types';
import { POST_GROUPING_REASONS, POST_PLAN_SLIDE_ROLES } from '@festgrid/domain/posts';
import { DayOfWeek, PRIZE_KINDS, PROMO_KINDS } from '@festgrid/domain/events';
import { extractedEventSchema } from '../../validation/extracted-event.schema.js';
import type { ExtractionPromptContext, ExtractionVariant } from './extraction-variant.js';

// Story 11.27: the types the model may return. A code-derived type (ACTIVITY) is left out of the prompt and the schema.
const promptEventTypes = Object.values(EventType).filter((type) => !CODE_DERIVED_EVENT_TYPES.includes(type));

// Story 3.6s — per-event object nested under the post-level `events` array. Everything that
// used to be flat on the response schema (pre-3.6s) now lives here, plus the new
// `organizerHandle`/`applicableDaysOfWeek` fields (AD-30 Rule 5, BUG-026).
const geminiEventResponseSchema = {
  type: 'OBJECT',
  properties: {
    eventName: { type: 'STRING' },
    types: {
      type: 'ARRAY',
      items: { type: 'STRING', enum: promptEventTypes }
    },
    categories: {
      type: 'ARRAY',
      items: { type: 'STRING', enum: Object.values(EventCategory) }
    },
    schedules: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          isMainSchedule: { type: 'BOOLEAN' },
          eventStartDate: { type: 'STRING' },
          eventEndDate: { type: 'STRING' },
          eventStartTime: { type: 'STRING' },
          eventEndTime: { type: 'STRING' },
          title: { type: 'STRING' },
          performers: {
            type: 'ARRAY',
            items: { type: 'STRING' }
          },
          location: { type: 'STRING' },
          ticketPrice: { type: 'STRING' },
          // Story 3.6s (BUG-026) — populated only when the source text states the schedule
          // recurs on specific weekdays within a date span (Story 1.3k, PRD §4.4).
          applicableDaysOfWeek: {
            type: 'ARRAY',
            items: { type: 'STRING', enum: Object.values(DayOfWeek) }
          },
          // Story 11.4 (AD-58): what the row is for a person who wants to attend. The model's `isMainSchedule` above stays in the
          // schema (frozen) and is ignored: `computeDisplayFlags` is the only source of the flags (Story 11.13).
          stage: { type: 'STRING', enum: [...SCHEDULE_STAGES] },
          // Story 11.34: optional, never in `required` (absent means `day`). `month` = the source gives only a month (rule 4e).
          datePrecision: { type: 'STRING', enum: [...DATE_PRECISIONS] }
        },
        required: ['isMainSchedule', 'eventStartDate', 'stage']
      }
    },
    location: { type: 'STRING' },
    organizerName: { type: 'STRING' },
    contactInfo: { type: 'STRING' },
    hasPrivateContact: { type: 'BOOLEAN' },
    description: { type: 'STRING' },
    // Story 0.37 — any explicit additional links mentioned in the post (ticketing/RSVP/
    // merch/linktree/etc.), with an optional short label when the source text names them.
    links: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          url: { type: 'STRING' },
          label: { type: 'STRING' }
        },
        required: ['url']
      }
    },
    confidenceScore: { type: 'NUMBER' },
    // Model-self-reported completeness signal (Story 3.6l). Optional — never in `required`,
    // never persisted anywhere. `minScheduleCount` is a best-effort count of distinct
    // schedules/events the caption + all provided images appear to describe; the producer of
    // the request only logs when the parsed schedules fall short of it.
    minScheduleCount: { type: 'NUMBER' },
    expectedScheduleNames: { type: 'ARRAY', items: { type: 'STRING' } },
    // Story 3.6s (AD-30 Rule 5) — the @handle of the organizer explicitly tagged/named for this
    // specific item (IDEA-068: never defaulted to the posting account), captured at extraction
    // time since a CURATOR_GUIDE post's caption is nulled after extraction (3.4o).
    organizerHandle: { type: 'STRING' },
    // Story 11.4 (AD-59, FR135): the typed facts of the frozen main call; no `evidence` copy field (owner decision 9).
    prizes: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          kind: { type: 'STRING', enum: [...PRIZE_KINDS] },
          value: { type: 'STRING' },
          isTotal: { type: 'BOOLEAN' }
        },
        required: ['kind', 'value']
      }
    },
    promos: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          kind: { type: 'STRING', enum: [...PROMO_KINDS] },
          value: { type: 'STRING' },
          conditions: { type: 'STRING' }
        },
        required: ['kind', 'value']
      }
    },
    inclusions: { type: 'ARRAY', items: { type: 'STRING' } },
    isFree: { type: 'BOOLEAN' }
  },
  required: ['eventName', 'types', 'categories', 'schedules', 'confidenceScore']
};

// Story 3.6s — builds the Gemini-facing response schema. Still a function (not a module-level
// constant) for consistency with the rest of this file's env-lazy-loading convention, even
// though the schema itself no longer varies by the roundup cap (see the `events` property's own
// comment below for why `maxExtractedEventsPerPost` is NOT set as a JSON-schema `maxItems` here).
export function buildGeminiExtractionResponseSchema() {
  return {
    type: 'OBJECT',
    properties: {
      isEvent: { type: 'BOOLEAN' },
      // Story 3.6s — nests every per-event field under `events[]`. `maxExtractedEventsPerPost`
      // is still threaded in (used by the system prompt text, see below) and is still the
      // single source of truth the prompt and the code-level truncation (process-ai-job.ts)
      // both read from -- but it is deliberately NOT set as a JSON-schema `maxItems` on this
      // array. Verified live during this story's Task 9.1 fixture capture: adding `maxItems` to
      // this array, combined with `geminiEventResponseSchema`'s nested object/array complexity,
      // makes the real Gemini API reject the ENTIRE request with a 400 INVALID_ARGUMENT (the
      // structured-output constrained decoder appears to unroll a bounded array up to its
      // `maxItems` copies of the item schema internally, and this item schema is too large for
      // that to stay within some internal limit) -- confirmed by bisection: the same `maxItems`
      // value succeeds against a trivial item schema and fails only once the item schema grows
      // to this story's actual per-event shape. The cap is enforced instead via the prompt text
      // (which states the real number) and the code-level truncation backstop in
      // process-ai-job.ts -- the AJV schema already deliberately has no `maxItems` either (see
      // extracted-event.schema.ts), so this keeps both schemas consistent as "soft cap via
      // prompt + hard cap via code", never a JSON-schema array bound on this field.
      events: {
        type: 'ARRAY',
        items: geminiEventResponseSchema
      },
      // Story 3.6s (AD-30 Rule 5) — the post-level grouping decision, made once per post before
      // per-event extraction.
      groupingReason: { type: 'STRING', enum: [...POST_GROUPING_REASONS] },
      // One-sentence model self-explanation of the grouping decision, for debugging only — never
      // persisted (AD-30 Rule 5).
      groupingRationale: { type: 'STRING' },
      // Short post-level headline/title, persisted to posts.title (not required).
      postTitle: { type: 'STRING' },
      // Model's own best-effort count of distinct events it believes the content describes,
      // mirroring minScheduleCount's existing self-report/logging-only pattern.
      minEventCount: { type: 'NUMBER' },
      // Brief human-readable reason per roundup item skipped for missing a readable date or
      // location (e.g. "Jakarta Fun Run — no date stated").
      skippedItems: { type: 'ARRAY', items: { type: 'STRING' } },
      // Story 3.6m (AD-28 Rule 1) — model self-reported, once for the whole post (not per
      // event), pre-filter signal for Story 3.6n's face-detection/blur pass: whether any of the
      // already-provided image(s) show a visible person. Optional, never in `required`,
      // logging-only in this story (processAiJob) — never persisted to posts/EventInfo, never
      // exposed via GraphQL (actual persistence is Story 3.6p, AD-29).
      hasFaceImage: { type: 'BOOLEAN' },
      // Advisory/best-effort count of distinct people visible across the provided image(s) — not
      // required to be exact, especially in dense/crowd scenes. Logging-only, same scope as
      // hasFaceImage above.
      faceImageCount: { type: 'NUMBER' },
      // AD-46 Rule 2 (cursor extraction, slice 4) -- an advisory post plan for multi-slide posts, flat at the root and
      // all optional (never in `required`): the item count the post claims, the role of each provided image in order,
      // the typical items per list slide, the date span covered and whether more items likely continue on slides not
      // provided. Only informs the continue decision and the "known partial" note; nothing is persisted from it.
      // Flat primitives on purpose: growing the item schema once made Gemini reject the whole request with a 400.
      claimedItemCount: { type: 'NUMBER' },
      slideRoles: { type: 'ARRAY', items: { type: 'STRING', enum: [...POST_PLAN_SLIDE_ROLES] } },
      itemsPerListSlide: { type: 'NUMBER' },
      dateRangeCovered: { type: 'STRING' },
      moreItemsLikely: { type: 'BOOLEAN' }
    },
    // groupingReason is required here (model-facing schema only) since 2026-10-25: the live
    // CC-024 regression saw the model omit it in 2 of 12 runs (counts were right), and the
    // post-level grouping decision drives how events are grouped. The AJV schema on the consumer
    // side (extracted-event.schema.ts) stays nullable so a stored or replayed response without it
    // is still valid, and a non-event post simply gets the neutral "single-event" value, which
    // processAiJob does not persist when isEvent is false (AD-30 Rule 5, amended).
    required: ['isEvent', 'events', 'groupingReason']
  };
}

// Default-cap schema, for callers/tests that only need the shape (not a specific cap value).
// buildGeminiExtractionRequest() always builds its own fresh copy through the variant.
export const geminiExtractionResponseSchema = buildGeminiExtractionResponseSchema();


// Story 11.4: the new instructions of the release candidate, frozen (see the header). Plain text, no interpolation.
const RC_FACTS_STAGE_AND_SPEAKERS_BLOCK = [
  "WHAT MAKES THIS EVENT WORTH ATTENDING (additional per-event fields; apply them to each event in the events array, and leave a field absent when the source states nothing for it):",
  "12. prizes: one entry per prize or prize pool for THIS event that the source states with an amount or a named item. kind is MONEY (cash, prize pool), ITEM (a named physical or experience prize), SCHOLARSHIP, DOORPRIZE, CERTIFICATE or OTHER. value is the amount or item exactly as written in the source (\"Rp 50.000.000\", \"1 unit motor\"); \"Jutaan rupiah\" is NOT enough, leave it out unless an amount or a named item is given. isTotal is true when the source calls it the total or the pool. Vague claims (\"hadiah menarik\", \"banyak hadiah\", \"door prize melimpah\") are never entries.",
  "13. promos: one entry per discount or promotion for THIS event (a price cut, buy-one-get-one, a free item with purchase, a bundle price, cashback). kind is PERCENT_OFF, AMOUNT_OFF, BUY_GET, FREE_ITEM, BUNDLE, CASHBACK or OTHER. value is the offer exactly as written (\"50%\", \"Rp 25.000\", \"Beli 1 Gratis 1\"). conditions is a short copy of any stated condition (minimum purchase, payment method, \"khusus pelajar\"), at most 80 characters, absent when none. A normal ticket or entry price is NOT a promo. Never compute a percentage that is not written in the source.",
  "14. inclusions: what a participant or buyer receives for the price or registration, as short phrases copied from the source (for example \"Jersey\", \"Medali\", \"Goodie bag\", \"Tiket 28 wahana\"); at most 6 entries, each at most 40 characters; leave absent when the source lists none.",
  "15. isFree: true only when the source states that attending or taking part costs nothing (\"Gratis\", \"Free entry\", \"Free registration\" for the event itself); omit it otherwise. A free sub-item of a paid event does not make the event free. Never write a phone number, email address, link or personal name into prizes, promos, inclusions.",
  "",
  "SCHEDULE STAGE (applies to every schedule entry in section 4):",
  "16. stage (required): what this schedule IS for a person who wants to attend or take part. Use exactly one of: event (the event day(s) themselves, the default when unsure; this includes a qualifying round, audition, selection or heat on its own date and a side programme of the same occasion that people can attend: pre-event, workshop, talk show, closing night), registration (a registration, sign-up, early-bird or ticket-sale period, not the on-site check-in on the event day), submission (a deadline or period to send in work), announcement (when results, winners or selected participants are announced), preparation (technical meeting, race-pack or kit collection, tenant load-in, rehearsal), other. The stage follows the meaning of the row, not only its title. Registration, submission, announcement and preparation rows are never the event itself: isMainSchedule must be true only for a schedule whose stage is event. Keep every row you would have reported before and only add its stage; do not change how events or groupingReason are decided because of stage.",
  "",
  "SPEAKER NAMES (applies to the performers array of every schedule entry):",
  "17. performers: besides artists and performers, also list in a schedule's performers array the speakers, presenters, hosts and guest stars the source names for that schedule, for example after \"Bersama\", \"Pembicara\", \"Pemateri\", \"Narasumber\", \"Speaker\", \"Guest\" or \"Host\". One entry per person, copied as written in the source; never invent a name. The rule about contact details and photos of a performer stays as it is.",
  "",
  "",
].join('\n');

// The production system instruction. The template's own interpolations (allowed types, grouping reasons, slide roles, days of
// the week) derive from the same enums here; the publish date, the roundup cap and the rendered category glossary come from
// the context (the builder renders the glossary once, AD-44 Rule 4: it appears in the text before the publish date).
export function buildProductionSystemInstruction(context: ExtractionPromptContext): string {
  const { publishDate, maxEvents, categoryGlossary } = context;
  const allowedTypes = promptEventTypes.join(', ');
  const allowedGroupingReasons = POST_GROUPING_REASONS.join(', ');
  const allowedSlideRoles = POST_PLAN_SLIDE_ROLES.join(', ');
  const allowedDaysOfWeek = Object.values(DayOfWeek).join(', ');

  return `You are an expert event information extraction system. Your task is to analyze the social media post caption and/or image (such as an event poster) to determine whether it describes or advertises one or more specific events, and to extract structured information for each one.

0. GROUPING DECISION (do this once per post, before extracting any individual event). Decide whether the post describes a single event or several distinct events, using these rules in order:
   a. Strong signals that the post covers SEPARATE events: different event names with no shared umbrella title, different venues/locations for items that are not stages of one program, explicitly distinct ticket/registration links per item, or -- the most common real-world case -- each item has its OWN independent registration/sign-up-to-outcome pipeline (its own registration window, its own technical meeting, its own match/final day), even when all items are marketed under one overarching tournament/brand name. For example, a tournament poster listing several separate competition categories (e.g. billiard, an esports title, futsal) where EACH category has its own full registration-through-match-day timeline is SEPARATE events (one per category), NOT one event with many schedules -- the shared brand name/poster is marketing packaging, not evidence of a single event. Contrast this with rule d below, which is reserved for a single category/discipline with exactly ONE registration-to-outcome pipeline.
   a2. The same occasion held at several venues, cities or branches AT ONCE (for example one tournament or promotion running on the same date at a list of mall branches in different cities) is SEPARATE events, one per venue, each with its own location -- parallel venues are never the schedules of a single event. Schedules are for the dates of one event (rule c).
   b. Two or more weak signals together (e.g. different dates more than ~7 days apart AND different performers/lineups) also indicate SEPARATE events, even without a strong signal.
   c. Items within about 7 days of each other sharing one title/venue/umbrella program stay as ONE event with MULTIPLE schedules (groupingReason: "program-lineup"). This applies whenever the post lists two or more distinct sub-items (sub-performances, sub-activities, separately-dated components) under one umbrella title/venue, where those sub-items are facets of the SAME occasion rather than independent competitions each with their own pipeline (see rule a) -- e.g. a multi-day anniversary/festival program listing several named segments (a headline performance on one date, a show on another, a closing event on a third) is "program-lineup", NOT "single-event", precisely because it has more than one schedule entry under the shared umbrella.
   d. Dependent stages of ONE single process for ONE single discipline/category (e.g. one qualifying round then one final for the same competition, or one registration/sign-up window followed by that same event) stay as ONE event -- the registration or sign-up window becomes one of its schedules, not a separate event (groupingReason: "dependent-stages"). Do not use this rule when there are multiple parallel categories/disciplines each running their own such pipeline -- that is rule a (separate events), not this rule.
   e. A "roundup" post that lists several unrelated events from a curator/aggregator account is its own case (see ROUNDUP HANDLING below; groupingReason: "roundup").
   f. Otherwise -- the post describes exactly ONE schedule/occurrence with no sub-items -- use groupingReason: "single-event". Reserve "single-event" strictly for a post whose event ends up with exactly one schedule entry; as soon as an event has two or more schedule entries grouped under one umbrella (rule c) or dependent stages (rule d), use that more specific reason instead, never the generic "single-event" fallback.
   Set the top-level isEvent to true if the post/image is indeed an event poster or event advertisement for at least one event, false otherwise. When isEvent is true, put one entry per identified event into the events array (at least one entry); when isEvent is false, events must be an empty array.

ROUNDUP HANDLING: when the post is a roundup/aggregator listing (groupingReason: "roundup"), extract an item into events only when it has BOTH a readable date AND a readable location. If an item is missing either, do NOT guess -- instead add a short entry to the top-level skippedItems array describing the item and why it was skipped (e.g. "Jakarta Fun Run -- no date stated"). One calendar month with datePrecision "month" counts as a readable date. An item that is only a daily or weekly repeating pattern with no dates of its own (for example "every Sunday", "every Saturday night", "daily") is not a readable date: do not extract it, do not pick an occurrence for it, and add it to skippedItems ("<name> -- recurring, no date"). A pattern that repeats monthly or less often ("every first Saturday of the month", "every month") is extracted once, for the first occurrence the post implies: with that day when the post fixes it, otherwise as one calendar month (datePrecision "month"); do not generate later occurrences. An item that lists its own dates, or states a finite period with its weekdays, is dated and is extracted as rules 4a and 4c say. This also holds when the dates are written on the line below the name, and when the name itself contains words such as "all year" or "sepanjang tahun": read the text under and beside each item for its dates before you skip it. Do not extract more than ${maxEvents} events total for the post, even if more items are present in the source content.

For EACH identified event in the events array, extract:
1. eventName (required).
2. types: select appropriate values from this allowed list: ${allowedTypes}.
3. categories: select every value that fits, using only the values below, each given as \`NAME -- definition\`. Name every category whose subject the post states for THIS event, headline subject first -- never collapse a multi-subject post into OTHER just to save tags. If the post actually lists several distinct events (different dates, venues, or independent registration pipelines -- see the GROUPING DECISION in section 0 above), extract each as its own event with its own categories, rather than stacking every subject onto a single event entry:
${categoryGlossary}
4. schedules: for each schedule, isMainSchedule (boolean) and eventStartDate (YYYY-MM-DD) are required. Extract title, eventEndDate (YYYY-MM-DD), eventStartTime (HH:MM:SS), eventEndTime (HH:MM:SS), performers (array), location, ticketPrice, and applicableDaysOfWeek if available.
   4a. Set a schedule's applicableDaysOfWeek only when the source text states that schedule recurs only on specific weekdays within a date span (e.g. "every Friday and Saturday, Oct 1-31") -- use values from this allowed list: ${allowedDaysOfWeek}. Leave it absent when the schedule is a single occurrence or the text does not state specific recurring weekdays.
   4b. When a schedule runs past midnight (e.g. "21:00 - 02:00", "until late" with a stated end time earlier than the start time), set eventEndDate to the NEXT calendar day after eventStartDate, not to eventStartDate, and keep eventEndTime as the stated time. Do not set eventEndDate at all when the text gives no end time or end date.
   4c. When one row or line lists several explicit dates for one place or activity (e.g. "Senin, 2, 9, 16, 23, 30 Nov: Pasar X", "Rabu, 4 & 18 Nov"), emit one schedule per listed date with the same title and location, each with its own eventStartDate and no eventEndDate. Use a date range only when the text states a continuous period (e.g. "2-30 Nov", "daily", "every day"); never collapse a list of dates into a start-to-end range. Stated weekly recurrence stays with 4a.
   4d. A schedule's location is the place of THAT date or session. When each row or date names its own place (for example a flyer listing "Senin: Pasar X", "Sabtu: Kalurahan Y"), put that place in the schedule's location -- not only in its title. Leave a schedule's location absent only when the source names no place for it.
   4e. When the source gives only a month for a schedule and no day (for example "May 2027", "Mei: ..."), set datePrecision to "month" and eventStartDate to the first day of that month (YYYY-MM-01), and leave eventEndDate, eventStartTime and eventEndTime absent; never invent a day. Words such as early, mid or late in a month (awal, pertengahan, akhir) still mean "month". Use "month" only for one calendar month: a span of several months, a quarter, a season or "later this year" is not a readable date. Otherwise omit datePrecision.
5. location, organizerName, contactInfo, and description for this specific event, if present. When the event's schedules take place at different places, the event-level location is the area they share (for example "Kabupaten Bantul", also when the post only states it in a headline), never a phrase such as "various locations" or "berbagai lokasi", and is left absent when they share no common area.
5a. Classify any contact information found: if it is business/official (a role-based email such as info@venue.com, or an official venue/PT office phone number), populate contactInfo as normal. If it is private/individual (a personal phone number, a personal email address, or a wa.me/<number> WhatsApp link), do NOT populate contactInfo with it -- instead set hasPrivateContact to true and leave contactInfo absent/empty for that value. Treat a wa.me link exactly like a raw personal phone number for this classification -- never describe it merely as "a link" or minimize it, since it directly encodes a reachable personal phone number. If no contact information is present at all, leave both contactInfo and hasPrivateContact absent.
5b. Extract any explicit additional links mentioned in the caption or visible in the image for this event under links (ticketing, RSVP, merch, linktree, or similar) as an array of {url, label}, where label is an optional short label taken directly from the source text when it names the link (e.g. "Tickets:", "RSVP here"). If no such links are present, leave links absent.
6. confidenceScore between 0 and 1 indicating your confidence in this event's extraction.
7. Use the provided account name metadata (if present) to help disambiguate ambiguous location or venue references in the post text for this event.
8. A performer's name must still be extracted normally into that schedule's performers array. However, any personal contact detail belonging to a specific performer (a phone number, an email address, or a booking/management link, including a wa.me link) or any photo/image reference or URL associated with a specific performer -- wherever it appears in the caption text or the image -- must never be copied into description, contactInfo, organizerName, or any schedule field (title, location, performers). If such a detail is present in the source, omit it entirely from the extraction rather than including it in any field.
9. When more than one image is provided alongside the caption, the images are sequential slides (pages) of one social media post in their given order -- not independent posts. Schedule information for one event may be split across multiple slides (for example, one slide may list dates while another lists details). Extract schedule information from across all provided images, and merge/attribute schedule entries that describe the same event into one combined entry in that event's schedules array rather than treating each image as a separate or competing event (this is about schedules within one event -- it is independent of the post-level grouping decision above, which may still split the images' content into several distinct events).
10. organizerHandle: the @-handle of the organizer that the caption explicitly tags or names for this item (for example "hosted by @x", "presented by @x", or a clearly credited organizer @-tag), even when the post's own account is a curator/aggregator. Capture this now; it will not be re-derivable from the caption later. If the caption does not explicitly tag or name an organizer for this item, omit organizerHandle -- do NOT fall back to the account that posted it, since the posting account is already known separately. A venue, sponsor, performer or media partner that is merely mentioned is not the organizer unless the caption says so.
11. Self-report this event's extraction completeness: set minScheduleCount to the best-effort count of distinct schedules this event's caption/image content appears to describe (whether or not every field was extractable). Set expectedScheduleNames to an array of the name/title text of the schedules you can identify for this event, even when some of their other fields could not be extracted. Report a single number/count and names you are reasonably confident about; these are advisory only and are never required to be perfectly exhaustive.

Also report, once for the whole post (not per event):
- groupingReason (ALWAYS include it, in every response): the exact value from this allowed list matching the rule you applied in the GROUPING DECISION above: ${allowedGroupingReasons}. If the post is not an event (isEvent is false), use "single-event" as a neutral value; it is not stored in that case.
- postTitle: a short headline/title for the post as a whole (at most about 80 characters), preferring a title the post states itself (e.g. "Weekend Event Roundup in Jakarta"); otherwise write a brief descriptive one. Omit it if no sensible title exists.
- groupingRationale: one sentence explaining your grouping decision, for debugging only.
- minEventCount: your own best-effort count of distinct events you believe the content describes overall (mirrors minScheduleCount's self-report pattern, advisory only).
- hasFaceImage: based on the same image(s) already provided above (the single image or, for a multi-slide carousel, across all provided slides), whether any provided image contains a visible person/people (e.g. a performer, a crowd, or any human figure) as opposed to a text-only flyer/graphic-design poster with no people. Set faceImageCount to your best-effort approximate count of distinct people visible across the provided image(s) -- advisory only, not required to be exact, especially in dense/crowd scenes.
- Post plan (advisory, for a post with several images; omit any field you cannot judge): claimedItemCount is the total number of items the post claims to list when its text states one (for example "203 events in 2027" gives 203). slideRoles has one value per provided image, in order, from ${allowedSlideRoles} (intro: a title or cover; list: shows items; outro: closing text or credits; ad: a promotion; other: anything else). itemsPerListSlide is the typical number of items on a list slide. dateRangeCovered is the date span the items cover as "YYYY-MM-DD..YYYY-MM-DD". moreItemsLikely is true when the provided slides suggest that more items continue on slides you were not given.

The social media post was published on ${publishDate}. Use this publish date as an explicit anchor for date and year inference, for every event:
- When a schedule's date text (in the caption or image) does not state an explicit year, infer the year using this publish date as the anchor, assuming the event is happening at or after the publish date. Prefer the current or next real-world occurrence over defaulting to any other year, and never infer a year that would place the event further in the past than the publish date itself unless the source text explicitly states a past year.
- If the schedule's source text explicitly states a year, you must respect and use that stated year and do not override it.

${RC_FACTS_STAGE_AND_SPEAKERS_BLOCK}Strictly adhere to the provided JSON schema. Do not hallucinate or fabricate information. If a field is absent, leave it null or undefined.`;
}

export const PRODUCTION_EXTRACTION_VARIANT: ExtractionVariant = {
  id: 'production',
  buildSystemInstruction: buildProductionSystemInstruction,
  buildResponseSchema: buildGeminiExtractionResponseSchema,
  // The very object the three production callers validate with (asserted by test): production validation does not change.
  validationSchema: extractedEventSchema,
  // Story 11.4: the request-level cap of the frozen main call (decision 9). It wins over GEMINI_MAX_OUTPUT_TOKENS, which is why the
  // request-lock case with 4096 now yields 8192; the fingerprint ratchet pins this number.
  maxOutputTokens: 8192
};
