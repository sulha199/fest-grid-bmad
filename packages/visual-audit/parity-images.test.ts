import test from 'node:test';
import * as assert from 'node:assert';
import sharp from 'sharp';
import { composeParityImages } from './src/compare/parity-images.js';

const solid = (width: number, height: number, color: string): Promise<Buffer> =>
  sharp({ create: { width, height, channels: 4, background: color } }).png().toBuffer();

test('identical images: 0 % changed, three panels wide', async () => {
  const img = await solid(40, 20, '#ff0000');
  const r = await composeParityImages(img, img);
  assert.strictEqual(r.changedPercent, 0);
  const meta = await sharp(r.sideBySide).metadata();
  assert.strictEqual(meta.width, (40 + 32) * 3);
  assert.strictEqual(meta.height, 20 + 36 + 16);
});

test('different colours: every pixel marked', async () => {
  const r = await composeParityImages(await solid(10, 10, '#ff0000'), await solid(10, 10, '#0000ff'));
  assert.strictEqual(r.changedPercent, 100);
});

test('a small colour change below the noise threshold is not marked', async () => {
  const r = await composeParityImages(await solid(10, 10, '#808080'), await solid(10, 10, '#828282'));
  assert.strictEqual(r.changedPercent, 0);
});

test('different sizes are padded to the larger one, and the padding counts as a difference only where content differs', async () => {
  const r = await composeParityImages(await solid(10, 10, '#ffffff'), await solid(20, 10, '#ffffff'));
  assert.strictEqual(r.width, 20);
  assert.strictEqual(r.changedPercent, 0, 'the padding is white, like the content');
  const r2 = await composeParityImages(await solid(10, 10, '#000000'), await solid(20, 10, '#000000'));
  assert.strictEqual(r2.changedPercent, 50, 'the right half exists only in one image');
});

test('labels with markup characters do not break the image', async () => {
  const img = await solid(10, 10, '#ffffff');
  const r = await composeParityImages(img, img, { prototype: 'A & <B>', live: 'live', difference: 'd' });
  assert.ok(r.sideBySide.length > 100);
});
