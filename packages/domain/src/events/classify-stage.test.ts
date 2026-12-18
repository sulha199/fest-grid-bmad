import { test } from 'node:test';
import assert from 'node:assert';
import type { ScheduleStage } from '@festgrid/shared-types';
import { classifyEventStages, classifyStage, TITLE_RULE_STAGES, type TitleRuleStage } from './classify-stage.js';

// Compile-time lock (the method of Story 11.9's LocationLadderStepName): tsc fails when either union gains or loses a member.
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Expect<T extends true> = T;
export type TitleRuleStageLock = Expect<Equal<TitleRuleStage, 'event' | 'registration' | 'submission' | 'announcement' | 'preparation'>>;
export type ScheduleStageLock = Expect<
  Equal<ScheduleStage, 'event' | 'registration' | 'submission' | 'announcement' | 'preparation' | 'other'>
>;

type Dates = { startDate: string | null; endDate: string | null };
const ONE_DATE: Dates = { startDate: '2026-12-01', endDate: null };
const NO_DATES: Dates = { startDate: null, endDate: null };

function stageOf(title: string | null, dates: Dates = NO_DATES): TitleRuleStage {
  return classifyStage({ title, ...dates });
}

function assertAll(titles: string[], expected: TitleRuleStage, dates: Dates = NO_DATES): void {
  for (const title of titles) {
    assert.strictEqual(stageOf(title, dates), expected, `${title} -> ${expected}`);
  }
}

test('TITLE_RULE_STAGES lists the five values in the POC order', () => {
  assert.deepStrictEqual([...TITLE_RULE_STAGES], ['event', 'registration', 'submission', 'announcement', 'preparation']);
});

test('POC parity: main-day override beats preparation, announcement and registration', () => {
  assertAll(['Technical Meeting & Match Day', 'Acara Puncak & Pengumuman', 'Check-in & Race Day', 'Grand Final Registration'], 'event');
});

test('POC parity: announcement is checked before registration and submission', () => {
  assertAll(
    ['Pengumuman Hasil Pendaftaran Batch 2', 'Announcement: Registration Open', 'Pengumuman Submission'],
    'announcement',
  );
});

test('POC parity: "batch" / "gelombang" alone is event, with registration they stay registration', () => {
  assertAll(['Webinar Batch 2', 'Workshop Gelombang 3'], 'event');
  assertAll(['Batch 2 Registration', 'Gelombang 1 Pendaftaran', 'Registration Batch 2', 'Pendaftaran Gelombang 3'], 'registration');
});

test('POC parity: "Race Pack Collection" stays preparation', () => {
  assert.strictEqual(stageOf('Race Pack Collection'), 'preparation');
});

test('POC parity: every main-day alternative is event', () => {
  assertAll(
    [
      'Acara Puncak',
      'Main Event',
      'Match Day',
      'Race Day',
      'Grand Final',
      'Final Day',
      'Day 2 Music',
      'Day 1 Main',
      'Day 3 Stage',
      'Konser Amal',
      'Festival Opening',
      'Opening Ceremony',
    ],
    'event',
  );
});

test('POC parity: every preparation alternative is preparation', () => {
  assertAll(
    [
      'Registrasi Ulang',
      'Daftar Ulang',
      'Re-registration',
      'Reregistration',
      'Check-in',
      'Checkin Peserta',
      'Penukaran Voucher',
      'Redeem Voucher',
      'Technical Meeting',
      'Teknikal Meeting',
      'TM Manager',
      'Race Pack',
      'Racepack',
      'RPC Day',
      'Pengambilan Kit',
      'Gladi Resik',
      'Rehearsal',
      'Check Sound',
      'Load-in',
      'Load In',
      'Loadin',
      'Briefing Panitia',
      'Rapat Manajer',
      'Manager Meeting',
      'Congress',
    ],
    'preparation',
  );
});

test('POC parity: every announcement alternative is announcement', () => {
  assertAll(['Pengumuman Pemenang', 'Winner Announcement', 'Announce Lineup', 'We announce the date'], 'announcement');
});

test('POC parity: every registration alternative is registration', () => {
  assertAll(
    [
      'Pendaftaran Peserta',
      'Registrasi Online',
      'Registration Open',
      'Daftar Sekarang',
      'Register Now',
      'Early Bird',
      'Earlybird',
      'Presale 2',
      'Pre-sale',
      'Penjualan Tiket',
      'Ticket Sale',
      'Ticketsale',
      'Tiket Dibuka',
      'Tiket On Sale',
      'Tiket Onsale',
      'Normal Ticket',
      'Regular Tickets',
      'Reguler Ticket',
      'Open Recruitment',
      'Last Call',
      'Application',
    ],
    'registration',
  );
});

test('POC parity: every submission alternative is submission', () => {
  assertAll(
    [
      'Pengumpulan Karya',
      'Pengiriman Naskah',
      'Submission',
      'Submit Karya',
      'Batas Akhir Pengumpulan',
      'Batas Kirim',
      'Batas Akhir Kirim',
      'Open Call',
      'Call for Papers',
      'Call for Paper',
      'Call for Entries',
      'Call for Submission',
    ],
    'submission',
  );
});

test('POC parity: no rule word is the default event', () => {
  assertAll(['Konferensi Tahunan', 'Webinar', 'Workshop Fotografi'], 'event');
});

test('fix 1 is not in classifyStage: a ticket-sale row stays registration for any dates', () => {
  const range = { startDate: '2026-12-01', endDate: '2026-12-05' };
  const titles = ['Presale 2', 'Normal Ticket Sale', 'Penjualan Tiket Tahap 1', 'Early Bird Ticket', 'Pre-sale', 'Ticketsale'];
  for (const dates of [ONE_DATE, range, NO_DATES]) assertAll(titles, 'registration', dates);
});

test('fix 1: other stages are never touched', () => {
  assert.strictEqual(stageOf('Pengumuman Presale', ONE_DATE), 'announcement');
  assert.strictEqual(stageOf('Submission Karya', ONE_DATE), 'submission');
  assert.strictEqual(stageOf('Check-in Presale', ONE_DATE), 'preparation');
  assert.strictEqual(stageOf('Konser Presale', ONE_DATE), 'event');
});

type Row = { title: string | null } & Dates;
const row = (title: string | null, dates: Dates = ONE_DATE): Row => ({ title, ...dates });
const RANGE: Dates = { startDate: '2026-12-01', endDate: '2026-12-05' };

test('fix 1: a sole ticket-sale row with one date is the event day (EN and ID)', () => {
  for (const title of ['Presale 2', 'Normal Ticket Sale', 'Penjualan Tiket Tahap 1', 'Early Bird Ticket', 'Pre-sale', 'Ticketsale']) {
    assert.deepStrictEqual(classifyEventStages([row(title)]), ['event'], title);
  }
  assert.deepStrictEqual(classifyEventStages([row('Presale 1', { startDate: '2026-12-01', endDate: '2026-12-01' })]), ['event']);
});

test('fix 1: a ticket-sale row stays registration when the event has a later event row', () => {
  assert.deepStrictEqual(
    classifyEventStages([row('Presale 2'), row('Festival Musik Kota', { startDate: '2026-12-20', endDate: null })]),
    ['registration', 'event'],
  );
  assert.deepStrictEqual(
    classifyEventStages([row('Penjualan Tiket Tahap 1'), row('Webinar Fotografi', { startDate: '2026-12-20', endDate: null })]),
    ['registration', 'event'],
  );
});

test('fix 1: a ticket-sale row with only preparation and announcement rows around it is the event day', () => {
  assert.deepStrictEqual(
    classifyEventStages([row('Presale 2'), row('Race Pack Collection'), row('Pengumuman Pemenang'), row('Open Call'), row('Check-in')]),
    ['event', 'preparation', 'announcement', 'submission', 'preparation'],
  );
});

test('fix 1: two ticket-sale rows and no event row are both the event day', () => {
  assert.deepStrictEqual(
    classifyEventStages([row('Early Bird Ticket'), row('Normal Ticket Sale', { startDate: '2026-12-10', endDate: null })]),
    ['event', 'event'],
  );
});

test('fix 1: a range, no date, or a registration word keeps the row registration', () => {
  assert.deepStrictEqual(classifyEventStages([row('Presale 2', RANGE)]), ['registration']);
  assert.deepStrictEqual(classifyEventStages([row('Presale 2', NO_DATES)]), ['registration']);
  assert.deepStrictEqual(classifyEventStages([row('Early Bird')]), ['event']);
  assert.deepStrictEqual(classifyEventStages([row('Early Bird', NO_DATES)]), ['registration']);
  for (const title of ['Early Bird Registration', 'Pendaftaran Peserta', 'Presale Registrasi', 'Register Early Bird']) {
    assert.deepStrictEqual(classifyEventStages([row(title)]), ['registration'], title);
  }
});

test('fix 1: a registration row without ticket-sale wording stays registration', () => {
  for (const title of ['Normal Ticket', 'Tiket Dibuka', 'Tiket On Sale', 'Last Call', 'Open Recruitment']) {
    assert.deepStrictEqual(classifyEventStages([row(title)]), ['registration'], title);
  }
});

test('fix 1: only the ticket-sale rows with one date are promoted, the others keep their stage', () => {
  assert.deepStrictEqual(
    classifyEventStages([row('Presale 1'), row('Presale 2', RANGE), row('Pendaftaran Peserta'), row('Pengumuman Presale')]),
    ['event', 'registration', 'registration', 'announcement'],
  );
});

test('fix 1: empty input gives an empty list, order is preserved', () => {
  assert.deepStrictEqual(classifyEventStages([]), []);
  assert.deepStrictEqual(
    classifyEventStages([row('Pengumuman Pemenang'), row('Presale 2'), row('Rehearsal'), row('Open Call')]),
    ['announcement', 'event', 'preparation', 'submission'],
  );
});

test('fix 2: pickup phrases stay preparation', () => {
  assertAll(
    [
      'Race Collection',
      'Kit Collection',
      'Jersey Collection Day',
      'Bib-Collection',
      'Bib Collection',
      'Race-Collection',
      'Race Pack Collection',
      'Pengambilan Kit',
      'Wristband Collection',
      'Ticket Collection',
      'Tiket Collection',
      'Bib Number Collection',
      'Bib  Number  Collection',
      'Collection Schedule',
      'Jadwal Collection Schedule Peserta',
    ],
    'preparation',
  );
});

test('fix 2: "collection" in a product post is an event, and "launch" is never a phase', () => {
  assertAll(
    ['Summer Collection Launch', 'Peluncuran Koleksi Terbaru', 'Product Launch', 'Collection Day', 'Collection', 'Launching Party', 'Number Collection', 'Collection Scheduled Talk', 'Collection Launch Schedule'],
    'event',
  );
  // "launch" next to a registration word is decided by the registration word, not by "launch"
  assert.strictEqual(stageOf('Launching Pendaftaran'), 'registration');
});

test('fix 3: an announcement mixed with a presentation or a prize-giving is event', () => {
  assertAll(
    [
      'Pengumuman & Penyerahan Hadiah',
      'Pengumuman Pemenang & Pembagian Hadiah',
      'Pengumuman  Pembagian   Hadiah',
      'Announcement and Presentation',
      'Pengumuman & Presentasi',
      'Announcement & Awarding',
      'Penganugerahan & Pengumuman',
      'Announcement & Awards Night',
      'Awards Ceremony Announcement',
      'Announce Award Night',
      'Pengumuman Awards  Ceremony',
      'Announcement Presentations',
    ],
    'event',
  );
});

test('fix 3: an announcement word alone, or with a bare "awards", stays announcement', () => {
  assertAll(
    [
      'Pengumuman Pemenang',
      'Winner Announcement',
      'Award Announcement',
      'Awards Announcement',
      'Pengumuman Pemenang XYZ Awards',
      'Rewards Announcement',
      'Rewarding Announcement',
      'Announcement Rewards Night',
    ],
    'announcement',
  );
});

test('fix 3: "representation" and "representasi" are not a presentation (leading word boundary); "presentations" still counts', () => {
  assertAll(['Announcement: Representation of Delegates', 'Pengumuman Representasi Peserta'], 'announcement');
  assert.strictEqual(stageOf('Announcement Presentations'), 'event');
});

test('fix 3: a companion word alone is the default event', () => {
  assertAll(['Presentation Day', 'Presentasi Karya', 'Awarding', 'Awards Night', 'Penganugerahan', 'Penyerahan Hadiah', 'Pembagian Hadiah'], 'event');
});

test('fix 3: preparation and main-day words still win over the announcement rule', () => {
  assert.strictEqual(stageOf('Check-in & Pengumuman & Presentasi'), 'preparation');
  assert.strictEqual(stageOf('Konser & Pengumuman & Presentasi'), 'event');
});

test('no case returns "other"', () => {
  const titles = ['Presale 2', 'Race Collection', 'Awards Announcement', 'Webinar', 'Open Call', '', 'Pengumuman'];
  for (const title of titles) {
    for (const dates of [NO_DATES, ONE_DATE]) {
      assert.notStrictEqual(stageOf(title, dates) as string, 'other');
      assert.ok((TITLE_RULE_STAGES as readonly string[]).includes(stageOf(title, dates)));
    }
  }
});

test('Story 11.11: an `event` stage of another source blocks the ticket-sale promotion; other stages and none do not', () => {
  assert.deepStrictEqual(classifyEventStages([row('Presale 2')], ['event']), ['registration']);
  assert.deepStrictEqual(classifyEventStages([row('Presale 2')], ['registration', 'other', 'preparation']), ['event']);
  assert.deepStrictEqual(classifyEventStages([row('Presale 2')], []), ['event']);
  assert.deepStrictEqual(classifyEventStages([row('Presale 2')]), classifyEventStages([row('Presale 2')], []));
});
