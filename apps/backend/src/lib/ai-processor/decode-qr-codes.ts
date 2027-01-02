// Story 12.2 (AD-57 Rule 4): decodes the QR codes of the images the request builder already fetched, so a registration link that a poster prints
// only as a code can become an option. Behind the switch `QR_DECODE_ENABLED` (env.ts, off by default) and loaded only through a dynamic import
// from `build-gemini-request.ts` when a caller passes the `qrDecode` option: the API, scraper and webhook Lambdas never bundle `zxing-wasm`.
//
// Memory is the reason for the gate: a WebAssembly module keeps the largest raster it was ever given (see FACE_DETECTION_MAX_EDGE in
// detect-and-blur-faces.ts), so the decoder only ever sees a DOWNSCALED greyscale copy (QR_DECODE_MAX_EDGE), made from the original fetched
// bytes, one image at a time, and nothing is kept after a call.
//
// Fail open (the opposite of the face blur): a bad, huge or unreadable image, a decoder error, a module that did not load or a decode that took too
// long is skipped and counted; the image still goes to the model unchanged and the post goes on. A payload, a URL or a caption is never logged:
// the only lines are `face-blur-mem` stages and one counts line per post.
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { countQrPayloadKinds } from '@festgrid/domain/events';
import { loadBackendEnv } from '../../env.js';
import { logFaceBlurMem } from './face-blur-mem-log.js';

/** Longest edge (px) of the copy the decoder sees: the same cap as FACE_DETECTION_MAX_EDGE. Never enlarged. */
export const QR_DECODE_MAX_EDGE = 1024;
/** At most this many symbols are read per image. */
export const QR_DECODE_MAX_SYMBOLS_PER_IMAGE = 4;
/**
 * The time one image may take (milliseconds). The WebAssembly read is synchronous and cannot be interrupted, so this is checked after the call:
 * an image over the budget has its result discarded and the rest of the post's images are not decoded.
 */
export const QR_DECODE_TIME_BUDGET_MS = 8000;

export type QrDecodeStatus = 'ok' | 'skipped' | 'timeout';

export interface QrDecodeResult {
  /** The raw decoded strings (never logged, never stored as such: the domain rules decide what becomes an option). */
  payloads: string[];
  status: QrDecodeStatus;
}

let decoderReadyPromise: Promise<boolean> | null = null;

function resolveWasmPath(): string {
  // Lambda: `apps/infrastructure/scripts/bundle-ai-processor-face-detection-assets.cjs` copies the reader binary next to index.js.
  // eslint-disable-next-line turbo/no-undeclared-env-vars
  const taskRoot = process.env.LAMBDA_TASK_ROOT;
  if (taskRoot) {
    return path.join(taskRoot, 'zxing_reader.wasm');
  }
  // Local dev/test: the binary ships inside the installed package (dist/reader), two levels above its CommonJS entry (dist/cjs/reader).
  const readerEntryPath = require.resolve('zxing-wasm/reader');
  return path.join(path.dirname(readerEntryPath), '..', '..', 'reader', 'zxing_reader.wasm');
}

/** Loads the WebAssembly module once per environment. A failure turns decoding off for this environment (never thrown). */
async function ensureDecoderReady(): Promise<boolean> {
  if (!decoderReadyPromise) {
    decoderReadyPromise = (async () => {
      try {
        const bytes = fs.readFileSync(resolveWasmPath());
        const wasmBinary = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
        await prepareZXingModule({ overrides: { wasmBinary }, fireImmediately: true });
        return true;
      } catch {
        // Not logged (the allowed lines are the stages and the counts line): every image of the post shows up as `skipped`.
        return false;
      }
    })();
  }
  return decoderReadyPromise;
}

/** Test hook: forget the loaded decoder state. */
export function resetDecoderForTests(): void {
  decoderReadyPromise = null;
}

/**
 * Decodes the QR codes of one image (never throws). Downscaled greyscale copy of the ORIGINAL bytes (never rotated, never the blurred copy),
 * QR format only, at most QR_DECODE_MAX_SYMBOLS_PER_IMAGE symbols.
 */
export async function decodeQrCodes(imageBytes: Buffer, postId?: string): Promise<QrDecodeResult> {
  try {
    if (!(await ensureDecoderReady())) {
      return { payloads: [], status: 'skipped' };
    }
    logFaceBlurMem('qr-decode-before', { postId });
    const startedAt = Date.now();
    let payloads: string[] = [];
    {
      const { data, info } = await sharp(imageBytes)
        .flatten({ background: '#ffffff' })
        .resize({ width: QR_DECODE_MAX_EDGE, height: QR_DECODE_MAX_EDGE, fit: 'inside', withoutEnlargement: true })
        .greyscale()
        .raw()
        .toBuffer({ resolveWithObject: true });
      if (info.channels !== 1) {
        return { payloads: [], status: 'skipped' };
      }
      // The reader takes RGBA pixels (it converts to luminance itself): expand the one grey channel, in a buffer that dies with this block.
      const rgba = new Uint8ClampedArray(info.width * info.height * 4);
      for (let i = 0; i < data.length; i += 1) {
        const o = i * 4;
        rgba[o] = data[i];
        rgba[o + 1] = data[i];
        rgba[o + 2] = data[i];
        rgba[o + 3] = 255;
      }
      const results = await readBarcodes(
        { data: rgba, width: info.width, height: info.height, colorSpace: 'srgb' } as unknown as ImageData,
        { formats: ['QRCode'], maxNumberOfSymbols: QR_DECODE_MAX_SYMBOLS_PER_IMAGE }
      );
      payloads = results.filter((result) => result.isValid && result.text !== '').map((result) => result.text);
    }
    const timedOut = Date.now() - startedAt > QR_DECODE_TIME_BUDGET_MS;
    const symbolCount = timedOut ? 0 : payloads.length;
    logFaceBlurMem('qr-decode-after', { postId, symbols: symbolCount });
    return timedOut ? { payloads: [], status: 'timeout' } : { payloads, status: 'ok' };
  } catch {
    // The reason is not logged: an error text may carry image or payload detail. The image is counted as skipped by the caller.
    return { payloads: [], status: 'skipped' };
  }
}

export let decodeQrCodesSeam: (imageBytes: Buffer, postId?: string) => Promise<QrDecodeResult> = decodeQrCodes;
export function setDecodeQrCodesSeam(fn: typeof decodeQrCodes): void {
  decodeQrCodesSeam = fn;
}

export interface QrDecodeSessionOptions {
  postId: string;
  /** Lambda Context's getRemainingTimeInMillis; absent is treated as unlimited. */
  getRemainingTimeInMillis?: () => number;
}

/** One request's decoding: sequential by construction (the caller awaits each image), counted, and logged once per post. */
export interface QrDecodeSession {
  decodeImage(imageBytes: Buffer): Promise<void>;
  /** Logs the counts line and returns the raw payloads in image order. */
  finish(): string[];
}

export function createQrDecodeSession(options: QrDecodeSessionOptions): QrDecodeSession {
  const env = loadBackendEnv();
  const payloads: string[] = [];
  let images = 0;
  let skipped = 0;
  let budgetExhausted = false;

  return {
    async decodeImage(imageBytes: Buffer): Promise<void> {
      images += 1;
      const remainingMs = options.getRemainingTimeInMillis?.() ?? Infinity;
      // Keep the time the face blur needs (it fails closed and would drop slides from the request) even if this decode takes its whole budget.
      if (budgetExhausted || remainingMs < env.faceBlurMinRemainingTimeMs + QR_DECODE_TIME_BUDGET_MS) {
        skipped += 1;
        return;
      }
      const result = await decodeQrCodesSeam(imageBytes, options.postId);
      if (result.status === 'timeout') {
        budgetExhausted = true;
      }
      if (result.status !== 'ok') {
        skipped += 1;
        return;
      }
      payloads.push(...result.payloads);
    },
    finish(): string[] {
      const kinds = countQrPayloadKinds(payloads);
      console.log(
        `[qr-decode] post=${options.postId} images=${images} decoded=${payloads.length} urls=${kinds.urls} payment=${kinds.payment} other=${kinds.other} skipped=${skipped}`
      );
      return [...payloads];
    },
  };
}
