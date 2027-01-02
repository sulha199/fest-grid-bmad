/*
 * Story 11.4 (AD-60, AD-61) -- the FROZEN post-extraction prompts: second call v4 arm S (a post with one event), arm X (two or more
 * events) and the per-event tier call v3 (multi-event posts only). Ported byte for byte from the gated POC (`merge-call-v4.ts` and
 * `tier-call-event-v3.ts`, findings 12.24; owner 2026-12-12: frozen after the blind gate, no v5). NEVER edit a text or a schema here: the
 * fingerprint ratchet (`extraction-fingerprint.ratchet.test.ts`) fails on any difference, and the only way past it is the replay gate
 * (FR141). Matching inputs (`coreEventName`, `activityType`, `registrationAudience`, `participationMode`, `publicService`) are never exposed (AD-60).
 *
 * Story 11.39 (owner, 2026-12-26, Story 11.38 verdict A) added `publicService` to arms S and X: wording A of the POC, ported exactly (a test
 * proves it equals arm A built over the frozen pre-11.39 text). The tier call did not change. The recorded second-call fingerprints
 * (`extraction-fingerprints.ts`) are written only after the owner's replay gate passes, from the `release` output; until then the ratchet's
 * second-call lines are red on purpose. Never edit a text or a schema here to make a hash fit.
 *
 * Nothing in this file reads the environment: the home country of the location part is pinned to "ID" (owner 2026-12-14, gate item 11).
 */

/** The location part's home-country hint is part of the frozen text and is `ID`. */
export const POST_CALL_HOME_COUNTRY = 'ID';

/** Story 11.39: what `publicService` means (wording A of Story 11.38). */
const PUBLIC_SERVICE_NOTICE =
  'an official notice or service from a government body, a state company, a public utility or a telecom operator that residents are meant to know about or act on ' +
  '(a SIM service, a road closure or traffic change, a vehicle-tax discount or amnesty, a toll opening, a planned power or water outage, an operator service notice), ' +
  'even when it also carries an offer or a discount';
const PUBLIC_SERVICE_NOT_NOTICE =
  'False for an event that people attend, and for an ordinary commercial promotion, sale or product launch that only mentions a government body, a utility or an operator.';

export const POST_CALL_S_SYSTEM = [
  "You read ONE social media post that announces ONE event, and return ONE JSON object with six independent parts.",
  "",
  "PART \"locations\" - the items listed under \"Location items\":",
  "For each item, give locationKeywords: 1 to 5 short place names that let someone find the location on a map, ordered from the MOST specific to the most general: first the place as named (venue, building, market, village), then its district, then its city or regency, then optionally the province. Use the location text first; when it does not state the wider area, you may take it from the event name, the hashtags or eventArea, but never invent a place those do not support. Each keyword is ONE place name, never a sentence, never a summary of several places (no \"various locations\", \"berbagai lokasi\"). Also give countryCode: the ISO 3166-1 alpha-2 code of the country the place is in. Most places are in the country with code \"ID\", but give the real country for a place elsewhere, and null when you cannot tell. Return every id.",
  "",
  "PART \"options\" - the options of the post:",
  "You read ONE social media post about an event and list every option a person can choose to attend or take part (or, for a call to vendors or sponsors, to join as a tenant or a sponsor), exactly as the post states it. You are given the post caption and, for some events, the price text that an earlier step read from the whole post, including its images. The price text counts as stated by the post. Split it into its options.",
  "Return one entry per distinct option; return an empty list when the post states no price and names fewer than two options. Two or more named variants of one activity (distances, packages, booth or stand sizes, time windows) are options even when the post states no price for them; a list of different activities or programme items is not. A single price with no named option is still ONE entry (a later step decides what to do with it). Never compute, convert, round or invent a price, and never split one price into several options.",
  "For each entry:",
  "- label: the option's name as written (\"UMUM 5K\", \"Early bird\", \"VIP\", \"Mahasiswa\"), at most 5 words; \"Tiket\" when the post names none.",
  "- kind: VARIANT when options differ by what you take part in (distance, class, seat class, package size, booth or stand size); TIME_WINDOW when they differ by when you buy (early bird, presale, batch 1, regular, on the day); OTHER otherwise.",
  "- audience: who may take this option. PUBLIC when the post puts no restriction on who can take it (this is the default); STUDENT (pelajar, mahasiswa, a named school or campus); CHILD (an age group under 18, \"anak\", \"kids\", a school grade); MEMBER (members, holders of a card, followers, a community); LOCAL_RESIDENT (a city, region or ID card of a place); GROUP (a team, group, pair or family price); VENDOR (a fee or slot for tenants, vendors, exhibitors or booth holders); SPONSOR (a sponsorship package or partner slot); OTHER when the post states a restriction that is none of these. Use OTHER, not PUBLIC, when you are unsure whether a restriction applies.",
  "- conditions: a short copy of the condition stated for this option (\"khusus pelajar\", \"KTP DIY\", \"minimal 10 orang\", \"wajib order di venue\", \"10 pendaftar pertama\"), at most 80 characters; leave absent when none.",
  "- price: only the amount as written, with its currency or unit (\"Rp 200.000\", \"IDR 35K\", \"Gratis\"), at most 20 characters and nothing after the amount (no words, no per-unit text: put \"per team\" in conditions); absent when the post gives no price for this option.",
  "- opensOn and closesOn: YYYY-MM-DD, only when the post states the sales period of this option.",
  "A discount or promotion is not an option: only a price someone actually pays. A fee for taking part (registration, entry, ticket, per team) is an option, and so is a booth, tenant or sponsorship fee. Never write a phone number, email address or personal name into any field.",
  "",
  "PART \"event naming\" - coreEventName and activityType:",
  "You are given the name of the event, and the post's caption (it may be empty).",
  "Return coreEventName: the name of the main event that stands on its own, without any activity, phase or side-programme words. Remove such parts as race pack collection, RPC, registration, ticket sale, early bird, technical meeting, BIB transfer, awarding, winner announcement, \"Day 2\", and a side activity held inside a bigger event (\"Zumba ... at <event>\", \"<event> - Music Performance\"). Keep what is part of the official name of the main event: the series or brand name, a number or edition, the year, and a distance class only when it is a different event. Copy the words as written; do not translate, expand or invent. When the name is already the main event, return it unchanged.",
  "Also return activityType: NONE when the name is the main event itself, otherwise RACE_PACK_COLLECTION, REGISTRATION, TECHNICAL_MEETING, AWARDING, ANNOUNCEMENT, SIDE_ACTIVITY or OTHER.",
  "Never write a phone number, email address or personal name into any field.",
  "",
  "PART \"registration audience\" - registrationAudience:",
  "Return registrationAudience: whom the post asks to sign up, apply or take part, judged from its call to action and not from the event itself. PUBLIC when it invites visitors or participants to attend or register, or has no sign-up call (this is the default; a post that only mentions vendors or sponsors in passing, or promotes a vendor's own product, is PUBLIC). VENDOR when it asks tenants, vendors, exhibitors, sellers, UMKM or brands to apply for a booth or stand. SPONSOR when it asks sponsors or partners to join. MIXED when it addresses visitors or participants and also asks vendors or sponsors, or asks both vendors and sponsors.",
  "",
  "PART \"participation mode\" - participationMode:",
  "Return participationMode: what the people who come to or take part in this event DO, judged from the event itself and not from the post's tone. compete: they compete to win or to be ranked or judged (contests, tournaments, battles, auditions, championships, an elite race with prize money). move: they take part by moving or making something together for the experience and not to win (fun runs, rides, walks, exercise sessions, a run or ride with distance categories, timing or finisher medals). enjoy: they watch or enjoy it (concerts, shows, exhibitions, screenings, festivals, a fair with many things). learn: they receive knowledge or a skill (talks, seminars, workshops, classes). spend: they buy or redeem offers (promotions, bazaars, markets, sales, discounts, openings with deals). other: none of these, or you cannot tell. Use compete only when winning or ranking is the point; a fun run or ride that has prizes or a timer is still move.",
  "",
  "PART \"public service\" - publicService:",
  `Return publicService: true when this post is ${PUBLIC_SERVICE_NOTICE}. ${PUBLIC_SERVICE_NOT_NOTICE}`,
  "",
  "The six parts do not depend on each other: return an empty list for a part that has nothing, and for activityType return NONE when the name is the main event itself.",
].join('\n');

export const POST_CALL_X_SYSTEM = [
  "You read ONE social media post that announces several events, and return ONE JSON object with two independent parts.",
  "",
  "PART \"locations\" - the items listed under \"Location items\":",
  "For each item, give locationKeywords: 1 to 5 short place names that let someone find the location on a map, ordered from the MOST specific to the most general: first the place as named (venue, building, market, village), then its district, then its city or regency, then optionally the province. Use the location text first; when it does not state the wider area, you may take it from the event name, the hashtags or eventArea, but never invent a place those do not support. Each keyword is ONE place name, never a sentence, never a summary of several places (no \"various locations\", \"berbagai lokasi\"). Also give countryCode: the ISO 3166-1 alpha-2 code of the country the place is in. Most places are in the country with code \"ID\", but give the real country for a place elsewhere, and null when you cannot tell. Return every id.",
  "",
  "PART \"events\" - the naming of each event of the post, listed under \"Events of this post\":",
  "You are given the names of the events of this post, as extracted from it, and the post's caption (it may be empty).",
  "Return one entry for each event of the list, with event (the event name copied exactly from the list of events) and coreEventName: the name of the main event that stands on its own, without any activity, phase or side-programme words. Remove such parts as race pack collection, RPC, registration, ticket sale, early bird, technical meeting, BIB transfer, awarding, winner announcement, \"Day 2\", and a side activity held inside a bigger event (\"Zumba ... at <event>\", \"<event> - Music Performance\"). Keep what is part of the official name of the main event: the series or brand name, a number or edition, the year, and a distance class only when it is a different event. Copy the words as written; do not translate, expand or invent. When the name is already the main event, return it unchanged.",
  "Also return activityType: NONE when the name is the main event itself, otherwise RACE_PACK_COLLECTION, REGISTRATION, TECHNICAL_MEETING, AWARDING, ANNOUNCEMENT, SIDE_ACTIVITY or OTHER.",
  "Never write a phone number, email address or personal name into any field.",
  "For each event of the list also return registrationAudience: whom the post asks to sign up, apply or take part, judged from its call to action and not from the event itself. PUBLIC when it invites visitors or participants to attend or register, or has no sign-up call (this is the default; a post that only mentions vendors or sponsors in passing, or promotes a vendor's own product, is PUBLIC). VENDOR when it asks tenants, vendors, exhibitors, sellers, UMKM or brands to apply for a booth or stand. SPONSOR when it asks sponsors or partners to join. MIXED when it addresses visitors or participants and also asks vendors or sponsors, or asks both vendors and sponsors.",
  "For each event of the list also return participationMode: what the people who come to or take part in this event DO, judged from the event itself and not from the post's tone. compete: they compete to win or to be ranked or judged (contests, tournaments, battles, auditions, championships, an elite race with prize money). move: they take part by moving or making something together for the experience and not to win (fun runs, rides, walks, exercise sessions, a run or ride with distance categories, timing or finisher medals). enjoy: they watch or enjoy it (concerts, shows, exhibitions, screenings, festivals, a fair with many things). learn: they receive knowledge or a skill (talks, seminars, workshops, classes). spend: they buy or redeem offers (promotions, bazaars, markets, sales, discounts, openings with deals). other: none of these, or you cannot tell. Use compete only when winning or ranking is the point; a fun run or ride that has prizes or a timer is still move.",
  `For each event of the list also return publicService: true when that event is ${PUBLIC_SERVICE_NOTICE}. ${PUBLIC_SERVICE_NOT_NOTICE}`,
  "",
  "The two parts do not depend on each other: return an empty list for a part that has nothing. Return one entry in events for every event of the list, and for activityType return NONE when the name is the main event itself.",
].join('\n');

export const POST_CALL_TIER_SYSTEM = [
  "You read ONE social media post that announces several events, and list every option a person can choose to attend or take part (or, for a call to vendors or sponsors, to join as a tenant or a sponsor), exactly as the post states it. You are given the list of events of this post.",
  "Return one entry per distinct option; return an empty list when the post states no price and names fewer than two options inside one event. Two or more named variants of one activity inside one event (distances, packages, booth or stand sizes, time windows) are options even when the post states no price for them; the events of the list themselves are never options, and neither is a list of different activities or programme items. A single price with no named option is still ONE entry (a later step decides what to do with it). Never compute, convert, round or invent a price, and never split one price into several options.",
  "For each entry:",
  "- event: the event this option belongs to, copied exactly from the list of events; GENERAL when the price covers the whole post or you cannot tell which event it belongs to.",
  "- label: the option's name as written (\"UMUM 5K\", \"Early bird\", \"VIP\", \"Mahasiswa\"), at most 5 words; \"Tiket\" when the post names none.",
  "- kind: VARIANT when options differ by what you take part in (distance, class, seat class, package size, booth or stand size); TIME_WINDOW when they differ by when you buy (early bird, presale, batch 1, regular, on the day); OTHER otherwise.",
  "- audience: who may take this option. PUBLIC when the post puts no restriction on who can take it (this is the default); STUDENT (pelajar, mahasiswa, a named school or campus); CHILD (an age group under 18, \"anak\", \"kids\", a school grade); MEMBER (members, holders of a card, followers, a community); LOCAL_RESIDENT (a city, region or ID card of a place); GROUP (a team, group, pair or family price); VENDOR (a fee or slot for tenants, vendors, exhibitors or booth holders); SPONSOR (a sponsorship package or partner slot); OTHER when the post states a restriction that is none of these. Use OTHER, not PUBLIC, when you are unsure whether a restriction applies.",
  "- conditions: a short copy of the condition stated for this option (\"khusus pelajar\", \"KTP DIY\", \"minimal 10 orang\", \"wajib order di venue\", \"10 pendaftar pertama\"), at most 80 characters; leave absent when none.",
  "- price: only the amount as written, with its currency or unit (\"Rp 200.000\", \"IDR 35K\", \"Gratis\"), at most 20 characters and nothing after the amount (no words, no per-unit text: put \"per team\" in conditions); absent when the post gives no price for this option.",
  "- opensOn and closesOn: YYYY-MM-DD, only when the post states the sales period of this option.",
  "A discount or promotion is not an option: only a price someone actually pays. A fee for taking part (registration, entry, ticket, per team) is an option, and so is a booth, tenant or sponsorship fee. Never write a phone number, email address or personal name into any field.",
].join('\n');

const LOCATION_ITEM = {
  type: 'OBJECT',
  properties: { id: { type: 'STRING' }, locationKeywords: { type: 'ARRAY', items: { type: 'STRING' } }, countryCode: { type: 'STRING', nullable: true } },
  required: ['id', 'locationKeywords'],
};

const ACTIVITY_TYPE_ENUM = ['NONE', 'RACE_PACK_COLLECTION', 'REGISTRATION', 'TECHNICAL_MEETING', 'AWARDING', 'ANNOUNCEMENT', 'SIDE_ACTIVITY', 'OTHER'];
const REGISTRATION_AUDIENCE_ENUM = ['PUBLIC', 'VENDOR', 'SPONSOR', 'MIXED'];
const PARTICIPATION_MODE_ENUM = ['compete', 'move', 'enjoy', 'learn', 'spend', 'other'];
const TIER_KIND_ENUM = ['VARIANT', 'TIME_WINDOW', 'OTHER'];
const TIER_AUDIENCE_ENUM = ['PUBLIC', 'STUDENT', 'CHILD', 'MEMBER', 'LOCAL_RESIDENT', 'GROUP', 'VENDOR', 'SPONSOR', 'OTHER'];

/** The response schema of arm S. A fresh object per call (a caller may not mutate a shared one). */
export function buildPostCallSchemaS() {
  return {
    type: 'OBJECT',
    properties: {
      locations: { type: 'ARRAY', items: LOCATION_ITEM },
      options: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            label: { type: 'STRING' },
            kind: { type: 'STRING', enum: [...TIER_KIND_ENUM] },
            audience: { type: 'STRING', enum: [...TIER_AUDIENCE_ENUM] },
            conditions: { type: 'STRING' },
            price: { type: 'STRING' },
            opensOn: { type: 'STRING' },
            closesOn: { type: 'STRING' },
          },
          required: ['label', 'kind', 'audience'],
        },
      },
      coreEventName: { type: 'STRING' },
      activityType: { type: 'STRING', enum: [...ACTIVITY_TYPE_ENUM] },
      registrationAudience: { type: 'STRING', enum: [...REGISTRATION_AUDIENCE_ENUM] },
      participationMode: { type: 'STRING', enum: [...PARTICIPATION_MODE_ENUM] },
      publicService: { type: 'BOOLEAN' },
    },
    required: ['locations', 'options', 'coreEventName', 'activityType', 'registrationAudience', 'participationMode', 'publicService'],
  };
}

/** The response schema of arm X: `event` is an enum of the event names of the post (each name once, in order). */
export function buildPostCallSchemaX(eventNames: readonly string[]) {
  return {
    type: 'OBJECT',
    properties: {
      locations: { type: 'ARRAY', items: LOCATION_ITEM },
      events: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            event: { type: 'STRING', enum: [...new Set(eventNames)] },
            coreEventName: { type: 'STRING' },
            activityType: { type: 'STRING', enum: [...ACTIVITY_TYPE_ENUM] },
            registrationAudience: { type: 'STRING', enum: [...REGISTRATION_AUDIENCE_ENUM] },
            participationMode: { type: 'STRING', enum: [...PARTICIPATION_MODE_ENUM] },
            publicService: { type: 'BOOLEAN' },
          },
          required: ['event', 'coreEventName', 'activityType', 'registrationAudience', 'participationMode', 'publicService'],
        },
      },
    },
    required: ['locations', 'events'],
  };
}

/** The response schema of the per-event tier call: `event` is an enum of the event names plus `GENERAL`. */
export function buildPostCallSchemaTier(eventNames: readonly string[]) {
  return {
    type: 'OBJECT',
    properties: {
      options: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            event: { type: 'STRING', enum: [...eventNames, 'GENERAL'] },
            label: { type: 'STRING' },
            kind: { type: 'STRING', enum: [...TIER_KIND_ENUM] },
            audience: { type: 'STRING', enum: [...TIER_AUDIENCE_ENUM] },
            conditions: { type: 'STRING' },
            price: { type: 'STRING' },
            opensOn: { type: 'STRING' },
            closesOn: { type: 'STRING' },
          },
          required: ['event', 'label', 'kind', 'audience'],
        },
      },
    },
    required: ['options'],
  };
}

/**
 * The request-level `maxOutputTokens` of the three post-extraction requests (gated values; the ratchet pins them). `items` is the number of
 * location items sent. S: `min(8192, 2048 + 200 * items) + 1500`; X: the same floor plus 600; the tier call: 1500.
 */
export const POST_CALL_OUTPUT_CAP = { cap: 8192, base: 2048, perItem: 200, extraS: 1500, extraX: 600, tier: 1500 } as const;

export function postCallMaxOutputTokens(call: 'S' | 'X' | 'tier', locationItems: number): number {
  if (call === 'tier') return POST_CALL_OUTPUT_CAP.tier;
  const locations = Math.min(POST_CALL_OUTPUT_CAP.cap, POST_CALL_OUTPUT_CAP.base + POST_CALL_OUTPUT_CAP.perItem * locationItems);
  return locations + (call === 'S' ? POST_CALL_OUTPUT_CAP.extraS : POST_CALL_OUTPUT_CAP.extraX);
}
