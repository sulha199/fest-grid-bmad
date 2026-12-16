// Part 4 step 1: align cached slide of each printed-yes key with the full-res scrape (aspect + 32x32 similarity). Counts only on stdout.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import sharp from 'sharp';
const keys = JSON.parse(readFileSync('private/fullres-keys.json', 'utf8'));
async function thumb(p) { const { data, info } = await sharp(p).rotate().grayscale().resize(32, 32, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true }); return data; }
function corr(a, b) { const n = a.length; let ma = 0, mb = 0; for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; } ma /= n; mb /= n; let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; sab += x * y; saa += x * x; sbb += y * y; } return sab / Math.sqrt(saa * sbb || 1); }
const out = [];
for (const [grp, key] of keys) {
  const [pid, slide] = key.split('|'); const i = Number(slide) - 1;
  const c = `private/img/${pid}-${i}.jpg`; const f = `private/img-fullres/${pid}-${i}.jpg`;
  if (!existsSync(f)) { out.push({ grp, key, status: 'no-fullres' }); continue; }
  const mc = await sharp(c).rotate().metadata(), mf = await sharp(f).rotate().metadata();
  const ar = (mc.width / mc.height) / (mf.width / mf.height);
  const r = corr(await thumb(c), await thumb(f));
  out.push({ grp, key, status: 'checked', arRatio: +ar.toFixed(3), corr: +r.toFixed(3), cw: mc.width, ch: mc.height, fw: mf.width, fh: mf.height });
}
writeFileSync('private/fullres-align.json', JSON.stringify(out, null, 1));
const chk = out.filter((o) => o.status === 'checked');
const ok = chk.filter((o) => Math.abs(o.arRatio - 1) < 0.03 && o.corr > 0.8);
console.log(`keys ${out.length}; no full-res file ${out.length - chk.length}; checked ${chk.length}; aligned (aspect within 3% and corr>0.8) ${ok.length}`);
console.log('not aligned (grp,idx):', chk.filter((o) => !ok.includes(o)).map((o) => `${o.grp[6]}:${out.indexOf(o)} ar=${o.arRatio} r=${o.corr}`).join(' | ') || 'none');
console.log('corr min/median', Math.min(...chk.map((o) => o.corr)), chk.map((o) => o.corr).sort((a, b) => a - b)[Math.floor(chk.length / 2)]);
