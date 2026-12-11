// POC: fingerprint of the gated prompts (sha256 of system text + response schema, first 16 hex). Offline, no model call, no keys.
//   npx tsx rc-fingerprint.ts
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { buildGeminiExtractionRequest } from '../../../apps/backend/src/lib/ai-processor/build-gemini-request.ts';
import { gateArmRequest } from './arms-rc-split.ts';
const h = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16);
const msg = { postId: 'fp', accountId: 'poc', content: 'x', postUrl: '', publishedAt: '2026-12-10T00:00:00Z', ownerDisplayName: 'x' } as any;
const q = async () => { const e = console.error, l = console.log; console.error = () => {}; console.log = () => {}; try { return await buildGeminiExtractionRequest(msg); } finally { console.error = e; console.log = l; } };
const a = await q(); const b = await q();
for (const arm of ['A', 'RC'] as const) {
  const r1: any = gateArmRequest(arm, a.request), r2: any = gateArmRequest(arm, b.request);
  const f = (r: any) => `${h(String(r.systemInstruction))}+${h(JSON.stringify(r.responseSchema))}`;
  console.log(`${arm} main call: system ${String(r1.systemInstruction).length} chars, schema ${JSON.stringify(r1.responseSchema).length} chars, fingerprint ${f(r1)}; stable across two builds: ${f(r1) === f(r2)}; maxOutputTokens ${r1.maxOutputTokens}`);
}
for (const n of ['M2-S', 'M2-X', 'M3-S', 'M3-X', 'M3-T', 'M4-S', 'M4-X']) {
  const s = `private/prompts/${n}.system.txt`, c = `private/prompts/${n}.schema.json`;
  if (existsSync(s) && existsSync(c)) console.log(`${n} second call: fingerprint ${h(readFileSync(s, 'utf8'))}+${h(readFileSync(c, 'utf8'))}`);
}
