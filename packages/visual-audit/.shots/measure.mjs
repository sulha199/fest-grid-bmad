import { build } from 'esbuild';
import { chromium } from '@playwright/test';
import fs from 'node:fs';
const out = await build({ entryPoints: ['.shots/entry.tsx'], bundle: true, write: false, format: 'iife', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, loader: { '.tsx': 'tsx' } });
const css = fs.readFileSync('vendor/tailwind.parity.generated.css', 'utf8');
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
for (const w of [272, 288]) {
  const page = await b.newPage({ viewport: { width: 320, height: 800 } });
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${css}</style><style>:root{--font-space-grotesk:sans-serif;--font-jetbrains-mono:monospace}</style></head><body><div id="root"></div><script>window.__w=${w};</script><script>${out.outputFiles[0].text}</script></body></html>`);
  const res = await page.$$eval('[data-k]', (rows) => {
    const r = {};
    for (const row of rows) {
      const k = row.dataset.k; const n = Number(row.dataset.n);
      const span = row.querySelector('span.truncate'); const a = row.querySelector('a, span');
      if (!span) continue;
      const fits = span.scrollWidth <= span.clientWidth + 0.5;
      if (fits) r[k] = Math.max(r[k] ?? 0, n);
    }
    return r;
  });
  console.log('container', w, 'text width', await page.$eval('[data-k] span.truncate', (s) => s.parentElement.parentElement.getBoundingClientRect().width), JSON.stringify(res));
  await page.close();
}
await b.close();
