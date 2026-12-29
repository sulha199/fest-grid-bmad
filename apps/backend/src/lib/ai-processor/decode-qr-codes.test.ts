// Story 12.2: the decoder on generated (fictional) QR images, its failure paths and its source rules. No network, no model, no database.
import test from 'node:test';
import * as assert from 'node:assert';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {
  QR_DECODE_MAX_EDGE,
  QR_DECODE_MAX_SYMBOLS_PER_IMAGE,
  QR_DECODE_TIME_BUDGET_MS,
  createQrDecodeSession,
  decodeQrCodes,
  resetDecoderForTests,
  setDecodeQrCodesSeam,
  decodeQrCodesSeam,
} from './decode-qr-codes.js';
import { makePoster, makeQrPng } from '../test-support/make-qr-image.js';
import { loadBackendEnv } from '../../env.js';

const URL_A = 'https://tickets.example.org/fun-run';
const URL_B = 'https://forms.example.net/join';

test('decodeQrCodes', async (t) => {
  await t.test('reads a small, a medium and a large code', async () => {
    for (const scale of [3, 6, 14]) {
      const png = await makeQrPng(URL_A, scale);
      assert.deepStrictEqual(await decodeQrCodes(png), { payloads: [URL_A], status: 'ok' }, `scale ${scale}`);
    }
  });

  await t.test('reads a code on a poster near the cap, and one that has to be downscaled (3000 px)', async () => {
    const code = await makeQrPng(URL_A, 8);
    const near = await makePoster(QR_DECODE_MAX_EDGE, QR_DECODE_MAX_EDGE, [{ png: code, left: 300, top: 400 }]);
    assert.deepStrictEqual((await decodeQrCodes(near)).payloads, [URL_A]);
    const bigCode = await makeQrPng(URL_A, 30);
    const large = await makePoster(3000, 4000, [{ png: bigCode, left: 800, top: 1500 }]);
    assert.deepStrictEqual((await decodeQrCodes(large)).payloads, [URL_A]);
  });

  await t.test('reads a rotated code and an inverted code', async () => {
    const code = await makeQrPng(URL_A, 8);
    const rotated = await sharp(code).rotate(90, { background: '#ffffff' }).png().toBuffer();
    assert.deepStrictEqual((await decodeQrCodes(rotated)).payloads, [URL_A]);
    const skewed = await sharp(code).rotate(17, { background: '#ffffff' }).png().toBuffer();
    assert.deepStrictEqual((await decodeQrCodes(skewed)).payloads, [URL_A]);
    const inverted = await sharp(code).negate({ alpha: false }).png().toBuffer();
    assert.deepStrictEqual((await decodeQrCodes(inverted)).payloads, [URL_A]);
  });

  await t.test('reads two codes of one image, and no more than the symbol cap', async () => {
    const a = await makeQrPng(URL_A, 6);
    const b = await makeQrPng(URL_B, 6);
    const two = await makePoster(1000, 600, [
      { png: a, left: 50, top: 50 },
      { png: b, left: 550, top: 50 },
    ]);
    assert.deepStrictEqual([...(await decodeQrCodes(two)).payloads].sort(), [URL_A, URL_B].sort());
    const many = await Promise.all([1, 2, 3, 4, 5, 6].map((n) => makeQrPng(`https://h${n}.example.org/p`, 5)));
    const crowded = await makePoster(1200, 800, many.map((png, i) => ({ png, left: 20 + (i % 3) * 390, top: 20 + Math.floor(i / 3) * 380 })));
    const result = await decodeQrCodes(crowded);
    assert.ok(result.payloads.length >= 1 && result.payloads.length <= QR_DECODE_MAX_SYMBOLS_PER_IMAGE, `got ${result.payloads.length}`);
  });

  await t.test('an image with no code is ok with no payload', async () => {
    const plain = await makePoster(800, 600, []);
    assert.deepStrictEqual(await decodeQrCodes(plain), { payloads: [], status: 'ok' });
  });

  await t.test('a 12 MP photo-sized image with a code decodes (it is downscaled before the reader sees it)', async () => {
    const code = await makeQrPng(URL_A, 40);
    const photo = await makePoster(4000, 3000, [{ png: code, left: 1200, top: 900 }]);
    assert.deepStrictEqual((await decodeQrCodes(photo)).payloads, [URL_A]);
  });

  await t.test('corrupt bytes are skipped, never thrown', async () => {
    assert.deepStrictEqual(await decodeQrCodes(Buffer.from('not an image at all')), { payloads: [], status: 'skipped' });
    assert.deepStrictEqual(await decodeQrCodes(Buffer.alloc(0)), { payloads: [], status: 'skipped' });
  });

  await t.test('a decoder module that fails to load turns decoding off, and reports skipped without throwing', async () => {
    const original = process.env.LAMBDA_TASK_ROOT;
    process.env.LAMBDA_TASK_ROOT = path.join(__dirname, 'no-such-task-root');
    resetDecoderForTests();
    try {
      const png = await makeQrPng(URL_A, 6);
      assert.deepStrictEqual(await decodeQrCodes(png), { payloads: [], status: 'skipped' });
    } finally {
      if (original === undefined) delete process.env.LAMBDA_TASK_ROOT;
      else process.env.LAMBDA_TASK_ROOT = original;
      resetDecoderForTests();
    }
    assert.deepStrictEqual((await decodeQrCodes(await makeQrPng(URL_A, 6))).payloads, [URL_A], 'a fresh environment loads it again');
  });
});

test('createQrDecodeSession', async (t) => {
  const original = decodeQrCodesSeam;
  t.after(() => setDecodeQrCodesSeam(original));
  const logs: string[] = [];
  const originalLog = console.log;
  t.beforeEach(() => {
    logs.length = 0;
    console.log = (...args: unknown[]) => {
      logs.push(args.join(' '));
    };
  });
  t.afterEach(() => {
    console.log = originalLog;
  });
  const bytes = Buffer.from('x');

  await t.test('collects payloads in image order and logs one counts line with counts only', async () => {
    const answers = [
      { payloads: [URL_A, 'WIFI:T:WPA;S:Home;P:secret;;'], status: 'ok' as const },
      { payloads: ['000201abc', URL_B], status: 'ok' as const },
    ];
    setDecodeQrCodesSeam(async () => answers.shift()!);
    const session = createQrDecodeSession({ postId: 'post-1' });
    await session.decodeImage(bytes);
    await session.decodeImage(bytes);
    assert.deepStrictEqual(session.finish(), [URL_A, 'WIFI:T:WPA;S:Home;P:secret;;', '000201abc', URL_B]);
    assert.deepStrictEqual(logs, ['[qr-decode] post=post-1 images=2 decoded=4 urls=2 payment=1 other=1 skipped=0']);
  });

  await t.test('a skipped image is counted and the post goes on; a timeout stops decoding for the rest of the post', async () => {
    const answers = [
      { payloads: [], status: 'skipped' as const },
      { payloads: [URL_A], status: 'ok' as const },
      { payloads: [URL_B], status: 'timeout' as const },
    ];
    let calls = 0;
    setDecodeQrCodesSeam(async () => {
      calls += 1;
      return answers.shift()!;
    });
    const session = createQrDecodeSession({ postId: 'post-2' });
    for (let i = 0; i < 5; i += 1) await session.decodeImage(bytes);
    assert.deepStrictEqual(session.finish(), [URL_A]);
    assert.strictEqual(calls, 3, 'after the timeout no further image is decoded');
    assert.deepStrictEqual(logs, ['[qr-decode] post=post-2 images=5 decoded=1 urls=1 payment=0 other=0 skipped=4']);
    assert.ok(QR_DECODE_TIME_BUDGET_MS > 0);
  });

  await t.test('is skipped, without calling the decoder, when the remaining Lambda time is below the face-blur floor', async () => {
    let calls = 0;
    setDecodeQrCodesSeam(async () => {
      calls += 1;
      return { payloads: [URL_A], status: 'ok' };
    });
    const session = createQrDecodeSession({ postId: 'post-3', getRemainingTimeInMillis: () => 1000 });
    await session.decodeImage(bytes);
    assert.strictEqual(calls, 0);
    assert.deepStrictEqual(session.finish(), []);
    assert.deepStrictEqual(logs, ['[qr-decode] post=post-3 images=1 decoded=0 urls=0 payment=0 other=0 skipped=1']);
  });

  await t.test('keeps the face-blur floor free even when one decode takes its whole budget', async () => {
    const floor = loadBackendEnv().faceBlurMinRemainingTimeMs;
    let calls = 0;
    setDecodeQrCodesSeam(async () => {
      calls += 1;
      return { payloads: [URL_A], status: 'ok' };
    });
    const tooTight = createQrDecodeSession({ postId: 'post-4', getRemainingTimeInMillis: () => floor + QR_DECODE_TIME_BUDGET_MS - 1 });
    await tooTight.decodeImage(bytes);
    assert.strictEqual(calls, 0, 'one millisecond short of floor plus budget: skipped');
    const enough = createQrDecodeSession({ postId: 'post-5', getRemainingTimeInMillis: () => floor + QR_DECODE_TIME_BUDGET_MS });
    await enough.decodeImage(bytes);
    assert.strictEqual(calls, 1, 'exactly floor plus budget: decoded');
  });
});

test('source rules of the QR files: no network, no payload in a log (AC 7, AC 12)', () => {
  const files = [
    path.join(__dirname, 'decode-qr-codes.ts'),
    path.join(__dirname, '..', '..', '..', '..', '..', 'packages', 'domain', 'src', 'events', 'classify-qr-payload.ts'),
    path.join(__dirname, '..', '..', '..', '..', '..', 'packages', 'domain', 'src', 'events', 'select-qr-registration-options.ts'),
  ];
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    const code = source.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/\bfetch\s*\(/.test(code), `${file} must not call fetch`);
    assert.ok(!/from\s+['"](node:)?(http|https|http2|net|tls|dns|dgram)['"]|from\s+['"](node-fetch|undici|axios|got)['"]/.test(code), `${file} must import no network client`);
    assert.ok(!/\bXMLHttpRequest\b|\bWebSocket\b/.test(code), `${file} opens no socket`);
    // Log calls: only the two face-blur-mem stages and the counts line may exist, and never with a payload, URL, caption or bytes.
    const logCalls = code.match(/(console\.(log|error|warn|info|debug)|logFaceBlurMem)\s*\([^;]*\);?/g) ?? [];
    for (const call of logCalls) {
      assert.ok(
        /logFaceBlurMem\('qr-decode-(before|after)', \{ postId(, symbols: symbolCount)? \}\)/.test(call) || /console\.log\(\s*`\[qr-decode\] post=\$\{options\.postId\}/.test(call),
        `unexpected log call in ${file}: ${call}`
      );
      assert.ok(!/payload|\.text\b|imageBytes|caption|url/i.test(call.replace(/\[qr-decode\][^`]*/, '')), `a log call names a payload, URL, caption or bytes: ${call}`);
    }
  }
});
