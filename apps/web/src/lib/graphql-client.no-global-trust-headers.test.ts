import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Story 12.10 (AC 8, owner 2026-12-20): the shared GraphQL client gets no global middleware that sends the visitor IP. Reading `headers()` per
// request would make every server-rendered page that uses it dynamic, and `trusted-proxy-headers.ts` imports `node:net`, which must never enter
// a client bundle (this module is shared with client components). A caller that needs the headers passes `buildTrustedProxyHeaders` per call.
describe('graphql-client.ts', () => {
  const source = readFileSync(join(__dirname, 'graphql-client.ts'), 'utf8').replace(/\/\/.*$/gm, '');

  it('imports neither trusted-proxy-headers nor next/headers', () => {
    expect(source).not.toMatch(/trusted-proxy-headers/);
    expect(source).not.toMatch(/next\/headers/);
    expect(source).not.toMatch(/node:net/);
  });

  it('sets no visitor-IP or proxy-secret header', () => {
    expect(source).not.toMatch(/x-festgrid-/i);
  });
});
