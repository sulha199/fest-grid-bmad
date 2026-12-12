// POC helper (W1): writes the exact RC system instruction and response schema to private/prompts/ (RC.system.txt, RC.schema.json), re-dumps the
// production arm A for comparison, and prints the offline size comparison. No network call, no Gemini call, no database.
//   npx tsx dump-rc.ts          (from this folder, like dump-prompts.ts)
import { mkdirSync, writeFileSync } from 'node:fs';
import { buildGeminiExtractionRequest } from '../../../apps/backend/src/lib/ai-processor/build-gemini-request.ts';
import { measureGeminiSchemaComplexity } from '../../../apps/backend/src/lib/ai-gateway/gemini-schema-complexity.ts';
import { armRequest as placementArm } from './arms-placement.ts';
import { rcRequest } from './arms-rc.ts';

const built = await buildGeminiExtractionRequest({ postId: 'dump', accountId: 'poc', content: 'caption goes here', postUrl: '', publishedAt: '2026-11-20T00:00:00.000Z' } as any);
const A = built.request as any;
const arms: Record<string, any> = {
  A,
  'G-end': placementArm('G-end', A), // the POC arm RC is built from, for the comparison only
  RC: rcRequest(A),
  RC8: rcRequest(A, { stageValues: 'eight' }), // RC with the POC's eight stage values, comparison only
};
mkdirSync('private/prompts', { recursive: true });
for (const name of ['A', 'RC']) {
  writeFileSync(`private/prompts/${name}.system.txt`, arms[name].systemInstruction);
  writeFileSync(`private/prompts/${name}.schema.json`, JSON.stringify(arms[name].responseSchema, null, 1));
}

// ---- sizes
const MARKER = 'Strictly adhere to the provided JSON schema.';
const rows = Object.entries(arms).map(([name, r]) => {
  const c = measureGeminiSchemaComplexity(r.responseSchema);
  return { arm: name, systemChars: r.systemInstruction.length, schemaChars: JSON.stringify(r.responseSchema).length, nodes: c.nodes, enumValues: c.enumValues, maxOutputTokens: r.maxOutputTokens };
});
console.log('\nSIZES (chars; tokens are estimated as chars/4)');
console.table(rows);
const a = rows[0];
for (const row of rows.slice(1)) {
  const dSys = row.systemChars - a.systemChars, dSch = row.schemaChars - a.schemaChars;
  console.log(`${row.arm} vs A: system +${dSys} chars (~+${Math.round(dSys / 4)} tokens), schema +${dSch} chars (~+${Math.round(dSch / 4)} tokens), total ~+${Math.round((dSys + dSch) / 4)} tokens; nodes +${row.nodes - a.nodes}, enum values +${row.enumValues - a.enumValues}`);
}

// ---- where the added instruction text sits (RC system instruction against A)
const sysA: string = A.systemInstruction, sysRC: string = arms.RC.systemInstruction;
const cut = sysA.indexOf(MARKER);
const prefixSame = sysRC.startsWith(sysA.slice(0, cut));
const tailSame = sysRC.endsWith(sysA.slice(cut));
const added = sysRC.slice(cut, sysRC.length - (sysA.length - cut));
console.log(`\nINSERTION: A is a prefix of RC up to the closing line: ${prefixSame}; closing line and everything after it unchanged: ${tailSame}`);
console.log(`inserted block starts at char ${cut} of ${sysRC.length} (${((cut / sysRC.length) * 100).toFixed(1)}% of the RC prompt), length ${added.length} chars, ${added.split('\n').length} lines; the closing line is the last sentence of the prompt`);
for (const m of added.matchAll(/^(\d+)\. (\w+)|^([A-Z][A-Z ]+) \(/gm)) console.log('  ', m[0].slice(0, 60));

// ---- schema differences against A: path, type, enum size, required or not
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
const fa = flatten(A.responseSchema), frc = flatten(arms.RC.responseSchema);
console.log('\nSCHEMA CHANGES RC vs A (path | type | required | enum)');
for (const [p, v] of frc) {
  const old = fa.get(p);
  if (!old) console.log(`  ADDED   ${p} | ${v.type} | ${v.required ? 'required' : 'optional'}${v.enumValues ? ` | enum ${v.enumValues.join(',')}` : ''}`);
  else if (old.required !== v.required) console.log(`  CHANGED ${p} | required ${old.required} -> ${v.required}`);
}
for (const p of fa.keys()) if (!frc.has(p)) console.log(`  REMOVED ${p}`);
console.log(`\nrequest-level maxOutputTokens: A ${A.maxOutputTokens}, RC ${arms.RC.maxOutputTokens}`);
console.log('wrote private/prompts/A.system.txt, A.schema.json, RC.system.txt, RC.schema.json');
