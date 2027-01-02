// Story 12.2 (AC 3, 9): the QR decode hook of the request builder. The decoder is a seam, so no WebAssembly module is needed here.
import test from 'node:test';
import * as assert from 'node:assert';
import { buildGeminiExtractionRequest } from './build-gemini-request.js';
import { type ProcessingJobMessage } from '@festgrid/domain/posts';
import { setDetectAndBlurFacesSeam, detectAndBlurFacesSeam } from './detect-and-blur-faces.js';
import { decodeQrCodesSeam, setDecodeQrCodesSeam, type QrDecodeResult } from './decode-qr-codes.js';

const message: ProcessingJobMessage = {
  postId: 'post-qr',
  accountId: 'account-1',
  content: 'Fun run on August 15th! Register through the code on the poster.',
  imageUrl: 'https://img.example.test/cover.jpg',
  additionalImageUrls: ['https://img.example.test/s1.jpg', 'https://img.example.test/s2.jpg'],
  postUrl: 'https://test.example/post',
  publishedAt: '2026-08-10T12:00:00Z',
};

test('buildGeminiExtractionRequest: QR decode hook', async (t) => {
  const originalFetch = globalThis.fetch;
  const originalSeam = decodeQrCodesSeam;
  const originalBlur = detectAndBlurFacesSeam;
  const originalLog = console.log;
  const originalError = console.error;
  let logs: string[] = [];
  t.beforeEach(() => {
    logs = [];
    console.log = (...args: unknown[]) => {
      logs.push(args.join(' '));
    };
    console.error = () => {};
    globalThis.fetch = (async (url: string | URL | Request) => ({
      ok: true,
      headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? 'image/jpeg' : null) },
      arrayBuffer: async () => Buffer.from(`bytes-of-${String(url)}`),
    })) as unknown as typeof fetch;
  });
  t.afterEach(() => {
    globalThis.fetch = originalFetch;
    setDecodeQrCodesSeam(originalSeam);
    setDetectAndBlurFacesSeam(originalBlur);
    console.log = originalLog;
    console.error = originalError;
  });

  await t.test('without the option the result has no decodedQrPayloads and the decoder is never called', async () => {
    let calls = 0;
    setDecodeQrCodesSeam(async () => {
      calls += 1;
      return { payloads: ['https://x.example.org/a'], status: 'ok' };
    });
    const result = await buildGeminiExtractionRequest(message);
    assert.strictEqual(calls, 0);
    assert.ok(!('decodedQrPayloads' in result));
  });

  await t.test('the request is deep-equal with decoding on (a stub that returns a URL) and off (AC 9)', async () => {
    setDecodeQrCodesSeam(async () => ({ payloads: ['https://tickets.example.org/run'], status: 'ok' }));
    const off = await buildGeminiExtractionRequest(message);
    const on = await buildGeminiExtractionRequest(message, { qrDecode: {} });
    assert.deepStrictEqual(on.request, off.request);
    assert.deepStrictEqual(on.imageBytes, off.imageBytes);
    assert.strictEqual(on.imagesSent, off.imagesSent);
    assert.deepStrictEqual(on.imageOutcomes, off.imageOutcomes);
    assert.deepStrictEqual(on.decodedQrPayloads, ['https://tickets.example.org/run', 'https://tickets.example.org/run', 'https://tickets.example.org/run']);
  });

  await t.test('decodes the cover and each inlined slide, once each, from the ORIGINAL bytes and one at a time, before the blur', async () => {
    const order: string[] = [];
    let inFlight = 0;
    let maxInFlight = 0;
    setDecodeQrCodesSeam(async (bytes) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      order.push(`decode:${bytes.toString()}`);
      await new Promise((resolve) => setImmediate(resolve));
      inFlight -= 1;
      return { payloads: [], status: 'ok' };
    });
    setDetectAndBlurFacesSeam(async (bytes) => {
      order.push(`blur:${bytes.toString()}`);
      return { buffer: Buffer.from('blurred'), faceCount: 0 };
    });
    await buildGeminiExtractionRequest(message, { qrDecode: {}, blurFacesBeforeAi: { isOwnerOptedIn: false } });
    assert.deepStrictEqual(order, [
      'decode:bytes-of-https://img.example.test/cover.jpg',
      'blur:bytes-of-https://img.example.test/cover.jpg',
      'decode:bytes-of-https://img.example.test/s1.jpg',
      'blur:bytes-of-https://img.example.test/s1.jpg',
      'decode:bytes-of-https://img.example.test/s2.jpg',
      'blur:bytes-of-https://img.example.test/s2.jpg',
    ]);
    assert.strictEqual(maxInFlight, 1);
  });

  await t.test('a slide beyond the carousel cap is never fetched or decoded', async () => {
    const urls: string[] = [];
    setDecodeQrCodesSeam(async (bytes) => {
      urls.push(bytes.toString());
      return { payloads: [], status: 'ok' };
    });
    await buildGeminiExtractionRequest(message, { qrDecode: {}, maxCarouselImages: 1 });
    assert.deepStrictEqual(urls, ['bytes-of-https://img.example.test/cover.jpg', 'bytes-of-https://img.example.test/s1.jpg']);
  });

  await t.test('fail open: a throwing decoder never drops an image, never fails the build, and the request is unchanged', async () => {
    const off = await buildGeminiExtractionRequest(message);
    setDecodeQrCodesSeam(async () => {
      throw new Error('decoder exploded with https://secret.example.org/payload');
    });
    const on = await buildGeminiExtractionRequest(message, { qrDecode: {} });
    assert.deepStrictEqual(on.request, off.request);
    assert.strictEqual(on.imagesSent, 3);
    assert.deepStrictEqual(on.decodedQrPayloads, []);
    assert.ok(!logs.join('\n').includes('secret.example.org'), 'an error text never reaches a log');
  });

  await t.test('a text-only post (no image) runs no decode and returns an empty list', async () => {
    let calls = 0;
    setDecodeQrCodesSeam(async () => {
      calls += 1;
      return { payloads: ['https://x.example.org/a'], status: 'ok' };
    });
    const result = await buildGeminiExtractionRequest({ ...message, imageUrl: undefined, additionalImageUrls: undefined }, { qrDecode: {} });
    assert.strictEqual(calls, 0);
    assert.deepStrictEqual(result.decodedQrPayloads, []);
  });

  await t.test('a cover whose fetch fails decodes nothing for it, and the slides are not decoded either (text-only, as before)', async () => {
    let calls = 0;
    setDecodeQrCodesSeam(async () => {
      calls += 1;
      return { payloads: [], status: 'ok' };
    });
    globalThis.fetch = (async () => ({ ok: false, status: 404, headers: { get: () => null } })) as unknown as typeof fetch;
    const result = await buildGeminiExtractionRequest(message, { qrDecode: {} });
    assert.strictEqual(calls, 0);
    assert.strictEqual(result.request.contents, message.content);
  });

  await t.test('the counts line is the only log line the decode adds, and carries no payload or URL', async () => {
    setDecodeQrCodesSeam(async (): Promise<QrDecodeResult> => ({ payloads: ['https://tickets.example.org/run', '000201xyz'], status: 'ok' }));
    await buildGeminiExtractionRequest({ ...message, additionalImageUrls: undefined }, { qrDecode: {} });
    const qrLines = logs.filter((line) => line.includes('[qr-decode]'));
    assert.deepStrictEqual(qrLines, ['[qr-decode] post=post-qr images=1 decoded=2 urls=1 payment=1 other=0 skipped=0']);
    assert.ok(!logs.join('\n').includes('tickets.example.org'));
  });
});
