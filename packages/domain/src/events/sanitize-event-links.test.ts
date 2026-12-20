import { test } from 'node:test';
import assert from 'node:assert';
import { sanitizeEventLinks } from './sanitize-event-links.js';
import { EventLink } from '@festgrid/shared-types';

test('sanitizeEventLinks - keeps valid http/https entries', () => {
  const links: EventLink[] = [
    { url: 'https://example.com/tickets', label: 'Tickets' },
    { url: 'http://example.com/rsvp' },
  ];

  const result = sanitizeEventLinks(links);

  assert.deepStrictEqual(result, [
    { url: 'https://example.com/tickets', label: 'Tickets' },
    { url: 'http://example.com/rsvp' },
  ]);
});

test('sanitizeEventLinks - drops javascript: URLs', () => {
  const result = sanitizeEventLinks([{ url: 'javascript:alert(1)' }]);
  assert.strictEqual(result, undefined);
});

test('sanitizeEventLinks - drops data: URLs', () => {
  const result = sanitizeEventLinks([{ url: 'data:text/html,<script>alert(1)</script>' }]);
  assert.strictEqual(result, undefined);
});

test('sanitizeEventLinks - drops malformed/unparseable URLs', () => {
  const result = sanitizeEventLinks([{ url: 'not a url' }]);
  assert.strictEqual(result, undefined);
});

test('sanitizeEventLinks - drops relative/protocol-relative URLs (no absolute http(s) protocol)', () => {
  const result = sanitizeEventLinks([{ url: '/relative/path' }, { url: '//example.com/foo' }]);
  assert.strictEqual(result, undefined);
});

test('sanitizeEventLinks - trims label whitespace', () => {
  const result = sanitizeEventLinks([{ url: 'https://example.com', label: '  Tickets  ' }]);
  assert.deepStrictEqual(result, [{ url: 'https://example.com', label: 'Tickets' }]);
});

test('sanitizeEventLinks - treats whitespace-only label as absent', () => {
  const result = sanitizeEventLinks([{ url: 'https://example.com', label: '   ' }]);
  assert.deepStrictEqual(result, [{ url: 'https://example.com' }]);
});

test('sanitizeEventLinks - treats empty-string label as absent', () => {
  const result = sanitizeEventLinks([{ url: 'https://example.com', label: '' }]);
  assert.deepStrictEqual(result, [{ url: 'https://example.com' }]);
});

test('sanitizeEventLinks - caps result at first 10 valid entries in source order', () => {
  const links: EventLink[] = Array.from({ length: 15 }, (_, i) => ({
    url: `https://example.com/${i}`,
  }));

  const result = sanitizeEventLinks(links);

  assert.strictEqual(result?.length, 10);
  assert.deepStrictEqual(
    result?.map((l) => l.url),
    links.slice(0, 10).map((l) => l.url)
  );
});

test('sanitizeEventLinks - cap counts only valid entries, skipping invalid ones before counting toward 10', () => {
  const links: EventLink[] = [
    { url: 'javascript:bad()' }, // dropped, not counted
    ...Array.from({ length: 10 }, (_, i) => ({ url: `https://example.com/${i}` })),
    { url: 'https://example.com/overflow' }, // 11th valid entry, must be capped out
  ];

  const result = sanitizeEventLinks(links);

  assert.strictEqual(result?.length, 10);
  assert.deepStrictEqual(
    result?.map((l) => l.url),
    Array.from({ length: 10 }, (_, i) => `https://example.com/${i}`)
  );
});

test('sanitizeEventLinks - returns undefined (not []) when input is undefined', () => {
  assert.strictEqual(sanitizeEventLinks(undefined), undefined);
});

test('sanitizeEventLinks - returns undefined (not []) when input is an empty array', () => {
  assert.strictEqual(sanitizeEventLinks([]), undefined);
});

test('sanitizeEventLinks - returns undefined (not []) when no valid entries remain after filtering', () => {
  const result = sanitizeEventLinks([{ url: 'javascript:x' }, { url: 'not a url' }]);
  assert.strictEqual(result, undefined);
});

// Story 11.4 review round 3 (owner asked to fold this into patch 2): a lone UTF-16 surrogate in a link reaches `events.links` (jsonb
// written through Drizzle, stored as a jsonb string) and then breaks the raw cast `(links #>> '{}')::jsonb` of the dedup match query.
const HIGH = '\ud83d';
const LOW = '\ude00';

test('sanitizeEventLinks - strips a lone surrogate from a label, and drops a label that was only one', () => {
  const result = sanitizeEventLinks([
    { url: 'https://example.com/a', label: `Tiket${HIGH} Early` },
    { url: 'https://example.com/b', label: `${LOW}Daftar` },
    { url: 'https://example.com/c', label: HIGH },
    { url: 'https://example.com/d', label: 'Daftar 😀' },
  ]);
  assert.deepStrictEqual(result, [
    { url: 'https://example.com/a', label: 'Tiket Early' },
    { url: 'https://example.com/b', label: 'Daftar' },
    { url: 'https://example.com/c' },
    { url: 'https://example.com/d', label: 'Daftar 😀' },
  ]);
});

test('sanitizeEventLinks - drops a link whose URL holds a lone surrogate (a URL is never rewritten), keeps the others', () => {
  const result = sanitizeEventLinks([
    { url: `https://example.com/a${HIGH}b`, label: 'Bad' },
    { url: `https://example.com/${LOW}`, label: 'Bad 2' },
    { url: 'https://example.com/ok', label: 'Ok' },
  ]);
  assert.deepStrictEqual(result, [{ url: 'https://example.com/ok', label: 'Ok' }]);
  assert.strictEqual(sanitizeEventLinks([{ url: `https://example.com/${HIGH}` }]), undefined);
});

test('sanitizeEventLinks - drops a link whose URL carries a phone number (Story 12.8)', () => {
  const result = sanitizeEventLinks([
    { url: 'https://wa.me/6281234567890', label: 'WA' },
    { url: 'https://api.whatsapp.com/send?phone=6281234567890' },
    { url: 'https://www.wa.me/6281234567890' },
    { url: 'https://chat.whatsapp.com/AbCdEf123', label: 'Grup' },
    { url: 'https://example.com/daftar' },
  ]);
  assert.deepEqual(result, [{ url: 'https://chat.whatsapp.com/AbCdEf123', label: 'Grup' }, { url: 'https://example.com/daftar' }]);
  assert.equal(sanitizeEventLinks([{ url: 'https://wa.me/6281234567890' }]), undefined);
});

test('sanitizeEventLinks - scrubs a number out of a label (Story 12.8)', () => {
  assert.deepEqual(sanitizeEventLinks([{ url: 'https://example.com/daftar', label: 'Hubungi 0812-3456-7890' }]), [
    { url: 'https://example.com/daftar', label: 'Hubungi [removed]' },
  ]);
  // A label that is nothing but the placeholder is no label (review round 3).
  assert.deepEqual(sanitizeEventLinks([{ url: 'https://example.com/daftar', label: '0812-3456-7890' }]), [{ url: 'https://example.com/daftar' }]);
});

test('sanitizeEventLinks - drops a link whose path, query or fragment carries a number, whatever the host (review round 3)', () => {
  const result = sanitizeEventLinks([
    { url: 'https://other.example/?phone=6281234567890', label: 'Daftar' },
    { url: 'https://other.example/chat/0812-3456-7890' },
    { url: 'https://other.example/a#wa=081234567890' },
    { url: 'https://other.example/%36281234567890/x' },
    { url: 'https://other.example/events/123456789012', label: 'Event page' },
    { url: 'https://other.example/tickets?id=4521' },
  ]);
  assert.deepEqual(result, [
    { url: 'https://other.example/events/123456789012', label: 'Event page' },
    { url: 'https://other.example/tickets?id=4521' },
  ]);
});

test('sanitizeEventLinks - a trailing-dot host, another case and a percent-encoded path are the same link (review round 3)', () => {
  assert.equal(sanitizeEventLinks([{ url: 'https://wa.me./6281234567890' }, { url: 'https://WA.ME/6281234567890' }]), undefined);
  assert.equal(sanitizeEventLinks([{ url: 'https://api.whatsapp.com./SEND?phone=6281234567890' }]), undefined);
  assert.equal(sanitizeEventLinks([{ url: 'https://api.whatsapp.com/%53end?x=1' }]), undefined);
  // A malformed escape is judged as written, not thrown.
  assert.deepEqual(sanitizeEventLinks([{ url: 'https://other.example/a%E0%A4%A' }]), [{ url: 'https://other.example/a%E0%A4%A' }]);
  assert.deepEqual(sanitizeEventLinks([{ url: 'https://chat.whatsapp.com/invitecode' }]), [{ url: 'https://chat.whatsapp.com/invitecode' }]);
});

test('sanitizeEventLinks - a label that scrubs to nothing but [removed] is no label (review round 3)', () => {
  assert.deepEqual(sanitizeEventLinks([{ url: 'https://other.example/a', label: '0812-3456-7890' }]), [{ url: 'https://other.example/a' }]);
  assert.deepEqual(sanitizeEventLinks([{ url: 'https://other.example/a', label: 'Daftar 0812-3456-7890' }]), [
    { url: 'https://other.example/a', label: 'Daftar [removed]' },
  ]);
});

test('sanitizeEventLinks - one malformed percent escape or a double-encoded number does not hide a number (review round 4)', () => {
  assert.equal(sanitizeEventLinks([{ url: 'https://x.example/r?u=%zz&p=%2B6281234567890' }]), undefined);
  assert.equal(sanitizeEventLinks([{ url: 'https://x.example/r?p=%252B6281234567890' }]), undefined);
  assert.equal(sanitizeEventLinks([{ url: 'https://x.example/r?u=%E0%A4%A&p=0812-3456-7890' }]), undefined);
  // The path of a number host is read the same way: a bad escape elsewhere in it does not turn `/%53end` into something else.
  assert.equal(sanitizeEventLinks([{ url: 'https://api.whatsapp.com/%53end%zz?x=1' }]), undefined);
  assert.equal(sanitizeEventLinks([{ url: 'https://api.whatsapp.com/%2553end?x=1' }]), undefined);
  // Without a number the same escapes keep the link, as written.
  assert.deepEqual(sanitizeEventLinks([{ url: 'https://x.example/r?u=%zz&p=%2B12' }]), [{ url: 'https://x.example/r?u=%zz&p=%2B12' }]);
});

test('sanitizeEventLinks - a path id of a mobile shape is a number and the link is dropped (decided in review round 4: privacy over recall)', () => {
  assert.equal(sanitizeEventLinks([{ url: 'https://tix.example/event/0850123456789' }]), undefined);
  assert.deepEqual(sanitizeEventLinks([{ url: 'https://tix.example/event/8501234' }]), [{ url: 'https://tix.example/event/8501234' }]);
});

test('sanitizeEventLinks - a malformed byte between valid escapes, a deeper encoding or a glued prefix does not hide a number (review round 5)', () => {
  for (const url of [
    'https://x.example/?p=%FF%2B6281234567890',
    'https://x.example/?p=%FF%30812-3456-7890',
    'https://x.example/?p=%C3%28%2B6281234567890',
    'https://x.example/?p=%25252B6281234567890',
    'https://x.example/?ref=a%2B6281234567890',
    'https://x.example/?ref=WA081234567890',
  ]) {
    assert.equal(sanitizeEventLinks([{ url }]), undefined, url);
  }
  // Without a number the same malformed bytes keep the link, as written.
  assert.deepEqual(sanitizeEventLinks([{ url: 'https://x.example/?p=%FF%2B12' }]), [{ url: 'https://x.example/?p=%FF%2B12' }]);
});
