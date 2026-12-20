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
const word = (alts: string): RegExp => new RegExp(`${B}(?:${alts})${E}`, 'iu');

const REG_CUE = word(
  'daftar|pendaftaran|mendaftar|daftarkan|registrasi|register|registration|reservasi|reserv|reservation|reservations|reserve|booking|book|rsvp|order|pesan|pemesanan|tiket|ticket'
);
const CP_CUE = word(
  'cp|c\\.p|contact|kontak|narahubung|hubungi|admin|info|informasi|information|konfirmasi|wa|whatsapp|watsap|wassap|telp|tlp|telepon|call|hotline|customer care|chat'
);
const NEG_CUE = word(
  'rek|rekening|bank|bca|bri|bni|bsi|mandiri|cimb|seabank|jago|gopay|ovo|dana|shopeepay|linkaja|qris|payment|pembayaran|transfer|a\\/n|atas nama|saluran|channel|grup|group|donasi|infaq|infak|sedekah|support kegiatan|sponsor|sponsorship|collaborate|kolaborasi|partnership|kerjasama|kerja sama'
);

// A post-event recap carries at least two DISTINCT recap cues ("dokumentasi" alone is a service an organizer offers). "hari terakhir"
// (last day) is not one: a registration-deadline post says it too ("Hari terakhir pendaftaran! Kemarin sudah 200 peserta").
const RECAP_CUES: readonly RegExp[] = [
  /terima kasih (?:kepada|atas)/iu,
  /selamat kepada (?:para )?pemenang/iu,
  /dokumentasi (?:acara|lomba|kegiatan|event)/iu,
  /telah (?:selesai|berlangsung)/iu,
  /kemarin/iu
];
const isRecap = (text: string): boolean => RECAP_CUES.filter((cue) => cue.test(text)).length >= 2;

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
  local: string;
  prevLines: string[];
  prefixLen: number;
}

/** Local window = up to 70 chars before and 25 after the number on its own line; plus up to 3 earlier non-empty lines. */
function contextAt(text: string, start: number, end: number): Context {
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const lineEndIdx = text.indexOf('\n', end);
  const lineEnd = lineEndIdx === -1 ? text.length : lineEndIdx;
  const before = text.slice(Math.max(lineStart, start - 70), start);
  const after = text.slice(end, Math.min(lineEnd, end + 25));
  const prefixLen = text.slice(lineStart, start).trim().length;
  const earlier = text.slice(0, Math.max(0, lineStart - 1)).split('\n');
  const prevLines: string[] = [];
  for (let i = earlier.length - 1; i >= 0 && prevLines.length < 3; i--) {
    const line = stripUrls(earlier[i]).trim();
    if (line) {
      prevLines.push(line.slice(0, 120));
    }
  }
  return { local: stripUrls(`${before} ${after}`), prevLines, prefixLen };
}

function readCues(line: string): { reg: boolean; cp: boolean; neg: boolean } {
  return { reg: REG_CUE.test(line), cp: CP_CUE.test(line), neg: NEG_CUE.test(line) };
}

/** Decides a role from the cues around one number; `null` when it must be dropped (payment, bank, donation, channel, sponsor). */
function decide(ctx: Context): Role | null {
  // Nearest evidence wins: the local window first; earlier lines only when the local window has no cue at all, or the number starts its
  // own line (a label such as "Contact Person:" sits on the line above).
  const lines = [ctx.local];
  const local = readCues(ctx.local);
  const heading = ctx.prevLines[0];
  if (ctx.prefixLen < 8 && heading !== undefined && heading.length <= 40) {
    const cues = readCues(heading);
    if (cues.neg && !cues.reg) {
      return null; // "Konfirmasi Donasi" / "Join Saluran WhatsApp" heading above the number
    }
  }
  if ((!local.reg && !local.cp && !local.neg) || ctx.prefixLen < 3) {
    lines.push(...ctx.prevLines);
  }
  for (const line of lines) {
    const { reg, cp, neg } = readCues(line);
    if (!reg && !cp && !neg) {
      continue;
    }
    if (neg && !reg) {
      return null;
    }
    return reg ? 'reg' : 'cp';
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

  const waSpans: Array<[number, number]> = [];
  for (const m of text.matchAll(WA_LINK_RE)) {
    const start = m.index;
    const numberPart = trimWaNumberPart(m[1]);
    const end = start + m[0].length - (m[1].length - numberPart.length);
    waSpans.push([start, end]);
    const e164 = toE164(numberPart);
    if (!e164) {
      continue;
    }
    const role = decide(contextAt(text, start, end));
    if (role === null) {
      continue;
    }
    // A wa.me link is a WhatsApp contact by construction: at least `cp`, even with no cue word around it.
    keep(e164, role === 'unknown' ? 'cp' : role, 'wa-link');
  }
  for (const m of text.matchAll(PHONE_RE)) {
    const start = m.index;
    if (waSpans.some(([a, b]) => start >= a && start < b)) {
      continue; // already handled as a wa.me link
    }
    const e164 = toE164(m[0]);
    if (!e164) {
      continue;
    }
    const role = decide(contextAt(text, start, start + m[0].length));
    if (role === null || role === 'unknown') {
      continue;
    }
    keep(e164, role, 'text');
  }
  return [...found.values()];
}
