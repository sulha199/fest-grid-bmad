// POC helper (W2): writes the exact RC-stage and RC-facts system instruction and response schema to private/prompts/ (RC-stage.system.txt,
// RC-stage.schema.json, RC-facts.system.txt, RC-facts.schema.json), re-dumps A and RC for comparison, prints the offline size comparison and checks
// that the two split arms together carry exactly what RC adds. No network call, no Gemini call, no database.
//   npx tsx dump-rc-split.ts          (from this folder, like dump-rc.ts)
import { mkdirSync, writeFileSync } from 'node:fs';
import { buildGeminiExtractionRequest } from '../../../apps/backend/src/lib/ai-processor/build-gemini-request.ts';
import { measureGeminiSchemaComplexity } from '../../../apps/backend/src/lib/ai-gateway/gemini-schema-complexity.ts';
import { gateArmRequest, type GateArm } from './arms-rc-split.ts';

const built = await buildGeminiExtractionRequest({ postId: 'dump', accountId: 'poc', content: 'caption goes here', postUrl: '', publishedAt: '2026-11-20T00:00:00.000Z' } as any);
const A = built.request as any;
const names: GateArm[] = ['A', 'RC', 'RC-stage', 'RC-facts'];
const arms: Record<string, any> = Object.fromEntries(names.map((n) => [n, gateArmRequest(n, A)]));
mkdirSync('private/prompts', { recursive: true });
for (const name of names) {
  writeFileSync(`private/prompts/${name}.system.txt`, arms[name].systemInstruction);
  writeFileSync(`private/prompts/${name}.schema.json`, JSON.stringify(arms[name].responseSchema, null, 1));
}

// ---- sizes (tokens: chars/4 overstates by about 30%, see rc-prompt-spec.md section 7; the x0.77 column is that calibration, still an estimate)
const rows = names.map((name) => {
  const r = arms[name];
  const c = measureGeminiSchemaComplexity(r.responseSchema);
  return { arm: name, systemChars: r.systemInstruction.length, schemaChars: JSON.stringify(r.responseSchema).length, nodes: c.nodes, enumValues: c.enumValues, maxOutputTokens: r.maxOutputTokens };
});
console.log('\nSIZES (chars)');
console.table(rows);
const a = rows[0];
for (const row of rows.slice(1)) {
  const d = row.systemChars - a.systemChars + (row.schemaChars - a.schemaChars);
  console.log(`${row.arm} vs A: system +${row.systemChars - a.systemChars} chars, schema +${row.schemaChars - a.schemaChars} chars, total +${d} chars (chars/4 +${Math.round(d / 4)}, calibrated x0.77 about +${Math.round((d / 4) * 0.77)} prompt tokens); nodes +${row.nodes - a.nodes}, enum values +${row.enumValues - a.enumValues}`);
}

// ---- where the text sits, and what the split arms add
const MARKER = 'Strictly adhere to the provided JSON schema.';
const sysA: string = A.systemInstruction;
const cut = sysA.indexOf(MARKER);
const tail = sysA.slice(cut);
console.log('\nINSERTION AGAINST A (production prefix and closing line must be unchanged)');
for (const name of names.slice(1)) {
  const s: string = arms[name].systemInstruction;
  const added = s.slice(cut, s.length - tail.length);
  console.log(`  ${name}: prefix same ${s.startsWith(sysA.slice(0, cut))}; closing line and tail same ${s.endsWith(tail)}; added ${added.length} chars, ${added.split('\n').length} lines; items: ${[...added.matchAll(/^(\d+)\. (\w+)/gm)].map((m) => `${m[1]} ${m[2]}`).join(', ')}`);
}

// ---- schema paths against A, and the union check
type Flat = Map<string, { type: string; enumValues?: string[]; required: boolean }>;
function flatten(schema: any): Flat {
  const out: Flat = new Map();
  const walk = (node: any, path: string, required: boolean) => {
    if (!node || typeof node !== 'object') return;
    out.set(path, { type: node.type, enumValues: node.enum, required });
    if (node.type === 'OBJECT') for (const [k, v] of Object.entries<any>(node.properties ?? {})) walk(v, `${path}.${k}`, (node.required ?? []).includes(k));
    if (node.type === 'ARRAY' && node.items) walk(node.items, `${path}[]`, false);
  };
  walk(schema, '$', true);
  return out;
}
const fa = flatten(A.responseSchema);
const added = (name: string) => { const f = flatten(arms[name].responseSchema); return [...f.keys()].filter((p) => !fa.has(p)); };
const removed = (name: string) => { const f = flatten(arms[name].responseSchema); return [...fa.keys()].filter((p) => !f.has(p)); };
console.log('\nSCHEMA PATHS ADDED AGAINST A / REMOVED');
for (const name of names.slice(1)) console.log(`  ${name}: +${added(name).length} [${added(name).map((p) => p.replace('$.events[].', '')).join(' ')}]  -${removed(name).length} [${removed(name).join(' ')}]`);
const union = new Set([...added('RC-stage'), ...added('RC-facts')]);
const rcAdded = new Set(added('RC'));
console.log(`union of RC-stage and RC-facts additions equals RC additions: ${union.size === rcAdded.size && [...union].every((p) => rcAdded.has(p))}`);
const stageReq = (name: string) => flatten(arms[name].responseSchema).get('$.events[].schedules[].stage');
console.log(`stage field: RC ${JSON.stringify(stageReq('RC'))}; RC-stage ${JSON.stringify(stageReq('RC-stage'))}; RC-facts ${JSON.stringify(stageReq('RC-facts'))}`);
console.log(`stage in schedules.required: RC ${arms.RC.responseSchema.properties.events.items.properties.schedules.items.required.includes('stage')}, RC-stage ${arms['RC-stage'].responseSchema.properties.events.items.properties.schedules.items.required.includes('stage')}, RC-facts ${arms['RC-facts'].responseSchema.properties.events.items.properties.schedules.items.required.includes('stage')}`);
console.log(`maxOutputTokens: ${names.map((n) => `${n} ${arms[n].maxOutputTokens}`).join(', ')}`);
console.log('wrote private/prompts/{A,RC,RC-stage,RC-facts}.{system.txt,schema.json}');
