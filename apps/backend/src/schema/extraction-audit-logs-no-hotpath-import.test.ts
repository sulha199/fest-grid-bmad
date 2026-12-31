import test from 'node:test';
import * as assert from 'node:assert';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { readResolverSources } from '../lib/test-support/resolver-source.js';

// AD-29 Rule 5 -- no resolver serving a client-facing GraphQL field may ever read
// extraction_audit_logs. A pragmatic source-scan, matching
// events-postid-write-ratchet.test.ts's established precedent: resolvers.ts must contain no
// reference to extractionAuditLogs at all (import or otherwise).

test('the resolvers never reference extractionAuditLogs (AD-29 Rule 5)', () => {
  const content = readResolverSources();
  assert.ok(
    !content.includes('extractionAuditLogs'),
    'the resolvers must never import or reference extractionAuditLogs -- this table is offline/admin-eval-only, never a GraphQL-exposed field (AD-29 Rule 5)'
  );
});
