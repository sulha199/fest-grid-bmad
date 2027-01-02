// The GraphQL resolver source: schema/resolvers.ts and every module in schema/resolver-modules/.
// A ratchet that reads resolver code reads all of it through here: reading resolvers.ts alone would pass
// without looking at a single resolver.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const srcDir = resolve(process.cwd(), 'src');

/** Paths relative to `src/`. Throws when the modules are not found, so no scan can pass on nothing. */
export function resolverSourceFiles(): string[] {
  const modules = readdirSync(resolve(srcDir, 'schema/resolver-modules'))
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
    .sort();
  if (modules.length < 5) throw new Error(`expected the resolver modules in src/schema/resolver-modules, found ${modules.length}`);
  return ['schema/resolvers.ts', ...modules.map((f) => `schema/resolver-modules/${f}`)];
}

export function readResolverSources(): string {
  return resolverSourceFiles()
    .map((f) => readFileSync(resolve(srcDir, f), 'utf8'))
    .join('\n');
}
