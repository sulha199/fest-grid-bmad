/**
 * The picture of a parity run: the prototype and the live render side by side, plus a third panel marking every pixel
 * that differs. A person sees at once what the numbers in the findings table mean. The diff panel is for the eye, not
 * a verdict (the verdict is the findings): elements that moved overprint each other, so read the first two panels first.
 */

import sharp from 'sharp';

/** Sum of the channel differences above which a pixel counts as changed (of 765). Ignores anti-aliasing noise. */
const PIXEL_THRESHOLD = 48;
const PAD = 16;
const HEAD = 36;
const BACKGROUND = '#e5e7eb';

export interface ParityImages {
  /** Prototype | live | difference, labelled. */
  sideBySide: Buffer;
  /** Share of pixels marked as different, 0 to 100, over the padded common size. */
  changedPercent: number;
  width: number;
  height: number;
}

const escapeXml = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function toRaw(png: Buffer, width: number, height: number): Promise<Buffer> {
  const meta = await sharp(png).metadata();
  return sharp(png)
    .ensureAlpha()
    .extend({ right: width - (meta.width ?? width), bottom: height - (meta.height ?? height), background: '#ffffff' })
    .raw()
    .toBuffer();
}

async function labelled(raw: Buffer, width: number, height: number, label: string): Promise<Buffer> {
  const png = await sharp(raw, { raw: { width, height, channels: 4 } }).png().toBuffer();
  const svg = Buffer.from(
    `<svg width="${width + PAD * 2}" height="${HEAD}"><text x="${PAD}" y="26" font-family="DejaVu Sans, Arial, sans-serif" font-size="20" font-weight="bold" fill="#111">${escapeXml(label)}</text></svg>`
  );
  return sharp({ create: { width: width + PAD * 2, height: height + HEAD + PAD, channels: 4, background: BACKGROUND } })
    .composite([{ input: svg, top: 0, left: 0 }, { input: png, top: HEAD, left: PAD }])
    .png()
    .toBuffer();
}

export async function composeParityImages(
  prototypePng: Buffer,
  livePng: Buffer,
  labels: { prototype: string; live: string; difference: string } = { prototype: 'Prototype', live: 'Live', difference: 'Difference (red)' }
): Promise<ParityImages> {
  const [pm, lm] = await Promise.all([sharp(prototypePng).metadata(), sharp(livePng).metadata()]);
  const width = Math.max(pm.width ?? 1, lm.width ?? 1);
  const height = Math.max(pm.height ?? 1, lm.height ?? 1);
  const [a, b] = await Promise.all([toRaw(prototypePng, width, height), toRaw(livePng, width, height)]);

  const diff = Buffer.alloc(width * height * 4);
  let changed = 0;
  for (let i = 0; i < width * height; i += 1) {
    const o = i * 4;
    const delta = Math.abs(a[o] - b[o]) + Math.abs(a[o + 1] - b[o + 1]) + Math.abs(a[o + 2] - b[o + 2]);
    if (delta > PIXEL_THRESHOLD) {
      diff[o] = 239;
      diff[o + 1] = 68;
      diff[o + 2] = 68;
      changed += 1;
    } else {
      // The prototype, washed out, so the red marks have something to sit on.
      const grey = Math.round(((a[o] + a[o + 1] + a[o + 2]) / 3) * 0.35 + 255 * 0.65);
      diff[o] = diff[o + 1] = diff[o + 2] = grey;
    }
    diff[o + 3] = 255;
  }

  const panels = await Promise.all([labelled(a, width, height, labels.prototype), labelled(b, width, height, labels.live), labelled(diff, width, height, labels.difference)]);
  const panelWidth = width + PAD * 2;
  const sideBySide = await sharp({ create: { width: panelWidth * 3, height: height + HEAD + PAD, channels: 4, background: BACKGROUND } })
    .composite(panels.map((input, index) => ({ input, left: index * panelWidth, top: 0 })))
    .png()
    .toBuffer();
  return { sideBySide, changedPercent: (100 * changed) / (width * height), width, height };
}
