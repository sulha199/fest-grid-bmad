// Story 12.2: fictional QR images for tests and for the memory-measurement fixture script. Generated with the `zxing-wasm` writer (never a real
// poster). The writer is loaded from the installed package's own `.wasm` (an offline run: the library's default would fetch it from a CDN).
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { prepareZXingModule as prepareWriter, writeBarcode } from 'zxing-wasm/writer';

let writerReady: Promise<void> | null = null;

async function ensureWriter(): Promise<void> {
  writerReady ??= (async () => {
    const entry = require.resolve('zxing-wasm/writer');
    const bytes = fs.readFileSync(path.join(path.dirname(entry), '..', '..', 'writer', 'zxing_writer.wasm'));
    const wasmBinary = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    await prepareWriter({ overrides: { wasmBinary }, fireImmediately: true });
  })();
  await writerReady;
}

/** A PNG of one QR code: black modules on white, `scale` pixels per module, quiet zone included. */
export async function makeQrPng(text: string, scale = 6): Promise<Buffer> {
  await ensureWriter();
  const result = await writeBarcode(text, { format: 'QRCode', scale, ecLevel: 'M' });
  if (!result.image) {
    throw new Error(`QR writer failed: ${result.error}`);
  }
  return Buffer.from(await result.image.arrayBuffer());
}

/** A JPEG-shaped poster: a flat light background of the given size with the given QR PNGs pasted at the given offsets. */
export async function makePoster(
  width: number,
  height: number,
  codes: { png: Buffer; left: number; top: number }[],
  format: 'jpeg' | 'png' = 'jpeg'
): Promise<Buffer> {
  const base = sharp({ create: { width, height, channels: 3, background: '#e8e2d0' } }).composite(codes.map((c) => ({ input: c.png, left: c.left, top: c.top })));
  return format === 'jpeg' ? base.jpeg({ quality: 85 }).toBuffer() : base.png().toBuffer();
}
