// Story 12.2 (AC 10): decoding is wired into the re-extract preview only. A test per call site says whether decoding is requested.
import test from 'node:test';
import * as assert from 'node:assert';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { extractEventsWithGemini } from './extract-events-with-gemini.js';
import { setDecodeQrCodesSeam, decodeQrCodesSeam } from './decode-qr-codes.js';
import { setDetectAndBlurFacesSeam, detectAndBlurFacesSeam } from './detect-and-blur-faces.js';

process.env.BLUR_FACES_BEFORE_AI = 'false';

const QR_URL = 'https://tickets.example.org/fun-run';
const answer = JSON.stringify({
  isEvent: true,
  events: [{ eventName: 'QR Preview Event', types: ['PERFORMANCE'], categories: ['MUSIC'], schedules: [{ isMainSchedule: true, eventStartDate: '2031-11-01' }], confidenceScore: 0.9 }],
});
const message = {
  postId: 'post-qr-preview',
  accountId: 'account-1',
  content: 'Fun run',
  imageUrl: 'https://test.example/poster.jpg',
  postUrl: 'https://www.instagram.com/p/qr-preview/',
  publishedAt: '2026-10-03T10:00:00Z',
};

test('extractEventsWithGemini QR decode wiring', async (t) => {
  const original = { qr: process.env.QR_DECODE_ENABLED, decode: decodeQrCodesSeam, blur: detectAndBlurFacesSeam, fetch: globalThis.fetch };
  let decodeCalls = 0;
  t.beforeEach(() => {
    decodeCalls = 0;
    setDecodeQrCodesSeam(async () => {
      decodeCalls += 1;
      return { payloads: [QR_URL], status: 'ok' };
    });
    globalThis.fetch = (async () => ({
      ok: true,
      headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? 'image/jpeg' : null) },
      arrayBuffer: async () => Buffer.from('poster'),
    })) as any;
  });
  t.afterEach(() => {
    setDecodeQrCodesSeam(original.decode);
    setDetectAndBlurFacesSeam(original.blur);
    globalThis.fetch = original.fetch;
    if (original.qr === undefined) delete process.env.QR_DECODE_ENABLED;
    else process.env.QR_DECODE_ENABLED = original.qr;
  });
  const run = (isPreview: boolean) =>
    extractEventsWithGemini({ message: message as never, requestedByUserId: 'user-1', isPreview, callGemini: (async () => ({ text: answer })) as never });

  await t.test('a preview with the switch on decodes and returns the payloads', async () => {
    process.env.QR_DECODE_ENABLED = 'true';
    const result = await run(true);
    assert.strictEqual(decodeCalls, 1);
    assert.deepStrictEqual(result.decodedQrPayloads, [QR_URL]);
  });

  await t.test('a preview with the switch off never decodes and has no decodedQrPayloads', async () => {
    delete process.env.QR_DECODE_ENABLED;
    const result = await run(true);
    assert.strictEqual(decodeCalls, 0);
    assert.ok(!('decodedQrPayloads' in result));
  });

  await t.test('the non-preview manual extraction never decodes, switch on or off', async () => {
    process.env.QR_DECODE_ENABLED = 'true';
    const result = await run(false);
    assert.strictEqual(decodeCalls, 0);
    assert.ok(!('decodedQrPayloads' in result));
  });
});

test('the stepped extraction path and the manual extraction job request no decoding (source scan, AC 10)', () => {
  for (const file of ['process-extraction-step.ts', 'process-manual-extraction-job.ts']) {
    const source = readFileSync(path.join(__dirname, file), 'utf8');
    assert.ok(!/qrDecode|decodedQrPayloads|decode-qr-codes/.test(source), `${file} must not wire the QR decoder`);
  }
});
