import { parsePhoneNumberFromString } from 'libphonenumber-js/max';
import { normalizeCaption } from './normalize-caption.js';
import { PHONE_RE, WA_LINK_RE, trimWaNumberPart } from './patterns.js';

/** `reg`: a registration cue decided it; `cp`: a contact cue (a `wa.me` link with no cue around it counts as `cp`). Never `unknown`. */
export type RegistrationPhoneRole = 'reg' | 'cp';

export interface DetectedRegistrationPhone {
  /** The number in E.164 form. The only place in this module that holds a number. */
  e164: string;
  role: RegistrationPhoneRole;
  /** `wa-link`: found in a `wa.me` or `api.whatsapp.com/send?phone=` link; `text`: found as written text. */
  source: 'text' | 'wa-link';
}

type Role = RegistrationPhoneRole | 'unknown';

// Word-ish boundary that also works next to emoji and punctuation.
const B = String.raw`(?<![\p{L}\p{N}_])`;
const E = String.raw`(?![\p{L}\p{N}_])`;
// Global: the cues are read with `matchAll` only (never `test` or `exec`), because the decision needs the position of each cue.
const word = (alts: string): RegExp => new RegExp(`${B}(?:${alts})${E}`, 'giu');

const REG_CUE = word(
  'daftar|pendaftaran|mendaftar|daftarkan|registrasi|register|registration|reservasi|reserv|reservation|reservations|reserve|booking|book|rsvp|order|pesan|pemesanan|tiket|ticket'
);
const CP_CUE = word(
  'cp|c\\.p|contact|kontak|narahubung|hubungi|admin|info|informasi|information|konfirmasi|wa|whatsapp|watsap|wassap|telp|tlp|telepon|call|hotline|customer care|chat'
);
// Payment, bank, donation, channel and sponsor words that mean the same wherever they stand.
const NEG_CUE = word(
  'rekening|bank|bca|bri|bni|bsi|mandiri|cimb|seabank|gopay|ovo|shopeepay|linkaja|qris|payment|pembayaran|transfer|a\\/n|atas nama|saluran|channel|grup|group|donasi|infaq|infak|sedekah|support kegiatan|sponsor|sponsorship|collaborate|kolaborasi|partnership|kerjasama|kerja sama'
);
// Words that are also a first name or a plain word ("Dana" is a wallet and a person; "rek" and "jago" are everyday words): a payment cue
// only in a payment context (see `isPaymentContext`), so "Pendaftaran: Dana 0812..." keeps its number.
const AMBIGUOUS_NEG_CUE = word('dana|jago|rek');
const PAYMENT_LEAD = /(?:ke|via|lewat|melalui|pakai|pake|transfer|tf|bayar|pembayaran|payment|e-?wallet|dompet digital|no|nomor)[ .:-]*$/iu;

// A post-event recap needs two DISTINCT recap cues, at least one of them STRONG. "hari terakhir" (last day) is no cue, and the two weak
// cues ("terima kasih", "kemarin") are everyday words of a registration-deadline post too ("Terima kasih atas antusiasmenya! Kemarin sudah
// 200 pendaftar"), so they never make a recap on their own. "dokumentasi" alone is a service an organizer offers.
const STRONG_RECAP_CUES: readonly RegExp[] = [
  /selamat kepada (?:para )?pemenang/iu,
  /dokumentasi (?:acara|lomba|kegiatan|event)/iu,
  /telah (?:selesai|berlangsung)/iu
];
const WEAK_RECAP_CUES: readonly RegExp[] = [/terima kasih (?:kepada|atas)/iu, /kemarin/iu];
const isRecap = (text: string): boolean => {
  const strong = STRONG_RECAP_CUES.filter((cue) => cue.test(text)).length;
  return strong >= 1 && strong + WEAK_RECAP_CUES.filter((cue) => cue.test(text)).length >= 2;
};

const URL_LIKE =
  /(?:https?:\/\/\S+|(?<![\w-])(?:wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com|bit\.ly|linktr\.ee|forms\.gle|lynk\.id)\S*|(?<![\w-])[\w-]+\.(?:com|id|co\.id|net|org|ac\.id|sch\.id)\S*)/giu;

function toE164(raw: string): string | null {
  const digits = raw.replace(/\(0\)/g, '').replace(/[^\d+]/g, '');
  const candidate = digits.startsWith('+') || digits.startsWith('0') ? digits : `+${digits}`;
  const parsed = parsePhoneNumberFromString(candidate, 'ID');
  if (!parsed || !parsed.isValid()) {
    return null;
  }
  // Indonesian mobile only (+62): no landline, premium or toll-free number, and no foreign number (the removal from free text knows only the
  // Indonesian shapes, so a stored foreign number would stay in `contactInfo` as well).
  return parsed.countryCallingCode === '62' && parsed.getType() === 'MOBILE' ? parsed.number : null;
}

const stripUrls = (line: string): string => line.replace(URL_LIKE, ' ');

interface Context {
  /** Text before the number on its own line (at most 70 characters, cut where another number's own label begins), URLs removed. */
  before: string;
  /** Text after the number on its own line (at most 25 characters); empty when the next number's label follows. */
  after: string;
  prevLines: string[];
  prefixLen: number;
}

type Span = readonly [number, number];

interface Cues {
  /** Distance in characters from the number to the nearest cue of each kind; `Infinity` when there is none. */
  reg: number;
  cp: number;
  neg: number;
}

interface Hit {
  index: number;
  end: number;
}

const hitsOf = (re: RegExp, text: string): Hit[] => [...text.matchAll(re)].map((m) => ({ index: m.index, end: m.index + m[0].length }));

/** Whether an ambiguous word is used as a payment cue: after a payment word, as a label ("DANA:", "(DANA)") or at a line start. */
function isPaymentContext(text: string, hit: Hit): boolean {
  const lead = text.slice(0, hit.index);
  return PAYMENT_LEAD.test(lead.slice(-25)) || /(?:^|\n|\()\s*$/u.test(lead) || /^\s*[:)]/u.test(text.slice(hit.end, hit.end + 3));
}

const negHitsOf = (text: string): Hit[] => [...hitsOf(NEG_CUE, text), ...hitsOf(AMBIGUOUS_NEG_CUE, text).filter((hit) => isPaymentContext(text, hit))];

/** Distance of the nearest hit to the number: from the end of a hit in `before`, from the start of a hit in `after`. */
const nearestOf = (beforeHits: Hit[], afterHits: Hit[], beforeLength: number): number =>
  Math.min(Infinity, ...beforeHits.map((h) => beforeLength - h.end), ...afterHits.map((h) => h.index));

/** A cue right behind the number ("0812 ... (DANA)") describes it; farther away it counts only when it is nearer than every positive cue. */
const ADJACENT_AFTER = 3;

function readCues(before: string, after: string): Cues {
  const both = (re: RegExp): number => nearestOf(hitsOf(re, before), hitsOf(re, after), before.length);
  const reg = both(REG_CUE);
  const cp = both(CP_CUE);
  const negBefore = nearestOf(negHitsOf(before), [], before.length);
  // After the number a payment cue that is followed by a colon is the label of the NEXT item ("CP: Budi 0812 ... Sponsor: PT Maju"), and one
  // that is not adjacent and not nearer than a registration or contact cue is the next sentence ("Hubungi kami 0812 ... untuk kerjasama sponsor").
  const negAfter = nearestOf([], negHitsOf(after).filter((h) => !/^\s*:/u.test(after.slice(h.end))), before.length);
  const positive = Math.min(reg, cp);
  return { reg, cp, neg: Math.min(negBefore, negAfter <= ADJACENT_AFTER || negAfter < positive ? negAfter : Infinity) };
}

const hasAnyCue = (cues: Cues): boolean => cues.reg !== Infinity || cues.cp !== Infinity || cues.neg !== Infinity;
const hasCueText = (text: string): boolean => hasAnyCue(readCues(text, ''));

/**
 * Local window = up to 70 chars before and 25 after the number on its own line; plus up to 3 earlier non-empty lines. Another number on
 * the same line owns the text up to its own start: its label ("Donasi: <number>") is not this number's cue. A number that follows with no
 * cue between the two ("CP: A / B") shares the label, so the window then reaches past it.
 */
function contextAt(text: string, start: number, end: number, spans: readonly Span[]): Context {
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const lineEndIdx = text.indexOf('\n', end);
  const lineEnd = lineEndIdx === -1 ? text.length : lineEndIdx;
  let beforeFrom = Math.max(lineStart, start - 70);
  let boundary = start;
  for (;;) {
    let prevEnd = -1;
    let prevStart = -1;
    for (const [a, b] of spans) {
      if (b <= boundary && b > prevEnd && b > beforeFrom) {
        prevEnd = b;
        prevStart = a;
      }
    }
    if (prevEnd === -1) {
      break;
    }
    if (hasCueText(text.slice(prevEnd, boundary))) {
      beforeFrom = prevEnd; // that cue is the label of this number; whatever lies before the previous number is not
      break;
    }
    boundary = prevStart;
  }
  const afterTo = Math.min(lineEnd, end + 25);
  const following = spans.map(([a]) => a).filter((a) => a >= end && a < afterTo);
  const nextStart = following.length > 0 ? Math.min(...following) : -1;
  const afterText = text.slice(end, afterTo);
  const after = nextStart !== -1 && hasCueText(text.slice(end, nextStart)) ? '' : afterText;
  const prefixLen = text.slice(lineStart, start).trim().length;
  const earlier = text.slice(0, Math.max(0, lineStart - 1)).split('\n');
  const prevLines: string[] = [];
  for (let i = earlier.length - 1; i >= 0 && prevLines.length < 3; i--) {
    const line = stripUrls(earlier[i]).trim();
    if (line) {
      prevLines.push(line.slice(0, 120));
    }
  }
  // A label glued to the number with an underscore ("Daftar_0812...") is still the label: the underscore is no word character here.
  return { before: stripUrls(text.slice(beforeFrom, start)).replace(/_+$/u, ' '), after: stripUrls(after), prevLines, prefixLen };
}

/**
 * The role one block of text gives the number: `null` when a payment, bank, donation, channel or sponsor cue is there and no registration
 * cue is (or, with `byDistance`, when it is nearer to the number than every registration cue); `undefined` when the text has no cue. The
 * local window of the number is judged by distance; an earlier line is a heading and applies as a whole ("Daftar & Donasi" stays `reg`).
 */
function roleOf(cues: Cues, byDistance: boolean): Role | null | undefined {
  if (!hasAnyCue(cues)) {
    return undefined;
  }
  if (cues.neg !== Infinity && (cues.reg === Infinity || (byDistance && cues.neg < cues.reg))) {
    return null;
  }
  return cues.reg !== Infinity ? 'reg' : 'cp';
}

/** Decides a role from the cues around one number; `null` when it must be dropped (payment, bank, donation, channel, sponsor). */
function decide(ctx: Context): Role | null {
  // Nearest evidence wins: the local window first; earlier lines only when the local window has no cue at all, or the number starts its
  // own line (a label such as "Contact Person:" sits on the line above). Inside one block the nearest cue decides: "Pendaftaran:
  // transfer ke DANA <number>" is a payee, not a registration number.
  const local = readCues(ctx.before, ctx.after);
  const heading = ctx.prevLines[0];
  if (ctx.prefixLen < 8 && heading !== undefined && heading.length <= 40) {
    const cues = readCues(heading, '');
    if (cues.neg !== Infinity && cues.reg === Infinity) {
      return null; // "Konfirmasi Donasi" / "Join Saluran WhatsApp" heading above the number
    }
  }
  const blocks: Array<[Cues, boolean]> = [[local, true]];
  if (!hasAnyCue(local) || ctx.prefixLen < 3) {
    blocks.push(...ctx.prevLines.map((line): [Cues, boolean] => [readCues(line, ''), false]));
  }
  for (const [cues, byDistance] of blocks) {
    const role = roleOf(cues, byDistance);
    if (role !== undefined) {
      return role;
    }
  }
  return 'unknown';
}

const RANK: Record<RegistrationPhoneRole, number> = { reg: 2, cp: 1 };

/**
 * Finds the Indonesian mobile numbers of a post that carry a registration or contact cue (Story 12.8, AD-55/AD-56). Pure, no I/O, never
 * logs. Returns E.164 numbers with their role and source (one entry per number and source); it returns no name and no caption window. A post-event recap (two or more
 * distinct recap cues) yields nothing; a number next to a payment, bank, donation, channel, group or sponsor cue is dropped; a number
 * with no cue at all is dropped, except inside a `wa.me` link (a WhatsApp contact by construction, at least `cp`).
 */
export function detectRegistrationPhones(caption: string): DetectedRegistrationPhone[] {
  const text = normalizeCaption(caption);
  if (isRecap(text)) {
    return [];
  }

  const found = new Map<string, DetectedRegistrationPhone>();
  // One entry per number and source: a number found both in a link and as text gives two (Story 12.8 AC 2: one row per type).
  const keep = (e164: string, role: RegistrationPhoneRole, source: DetectedRegistrationPhone['source']): void => {
    const key = `${source}|${e164}`;
    const prev = found.get(key);
    if (!prev || RANK[role] > RANK[prev.role]) {
      found.set(key, { e164, role, source });
    }
  };

  const links: Array<{ start: number; end: number; numberPart: string }> = [];
  for (const m of text.matchAll(WA_LINK_RE)) {
    const numberPart = trimWaNumberPart(m[1]);
    links.push({ start: m.index, end: m.index + m[0].length - (m[1].length - numberPart.length), numberPart });
  }
  const phones = [...text.matchAll(PHONE_RE)].filter((m) => !links.some((l) => m.index >= l.start && m.index < l.end));
  // Every number of the text: a number's window stops where another number's own label begins.
  const spans: Span[] = [...links.map((l): Span => [l.start, l.end]), ...phones.map((m): Span => [m.index, m.index + m[0].length])];
  for (const { start, end, numberPart } of links) {
    const e164 = toE164(numberPart);
    if (!e164) {
      continue;
    }
    const role = decide(contextAt(text, start, end, spans));
    if (role === null) {
      continue;
    }
    // A wa.me link is a WhatsApp contact by construction: at least `cp`, even with no cue word around it.
    keep(e164, role === 'unknown' ? 'cp' : role, 'wa-link');
  }
  for (const m of phones) {
    const e164 = toE164(m[0]);
    if (!e164) {
      continue;
    }
    const role = decide(contextAt(text, m.index, m.index + m[0].length, spans));
    if (role === null || role === 'unknown') {
      continue;
    }
    keep(e164, role, 'text');
  }
  return [...found.values()];
}
