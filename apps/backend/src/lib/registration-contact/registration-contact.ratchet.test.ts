import test from 'node:test';
import * as assert from 'node:assert';
import { readFileSync } from 'fs';
import { join } from 'path';
import { REPO_ROOT, collectFiles, isScriptSourceFile } from '../test-support/source-scan.js';

// Story 12.10 (AC 7, 10, Task 7.2) -- source-scan ratchets, in the pattern of `registration-phones.ratchet.test.ts` (a regex scan of the
// non-test files under apps/backend/src, not an AST parse):
//  1. only the listed files select `registration_options.phone_e164` (so a new path cannot hand a number out unnoticed);
//  2. the new files' log calls carry no number, message text, IP or secret;
//  3. `GATEWAY_ADDRESS_STRATEGY` is read only by `gateway-address.ts` and its one caller, and `sourceIp` is interpreted nowhere else;
//  4. the operation string `registration-contact` appears only in `registration-contact-budget.ts`.

const backendSources = collectFiles([join(REPO_ROOT, 'apps/backend/src')], isScriptSourceFile);
const rel = (file: string) => file.replace('apps/backend/src/', '');

test('only the listed files select phone_e164', () => {
  const ALLOWED: Record<string, string> = {
    'schema/resolver-modules/events.ts': 'Query.registrationOptions selects it only to derive the masked phone, never to return it',
    'lib/registration-contact/reveal-registration-contact.ts': 'the reveal: the one place the number is returned (REVEALED)',
    'lib/outbound-links/resolve-outbound-link.ts': 'builds the wa.me or tel: destination after the budget slot',
    'lib/events/registration-options.ts': 'the write path compares stored numbers to dedupe (union, replace); it returns nothing to a client'
  };
  const selecting = backendSources
    .filter((file) => /phoneE164:\s*registrationOptions\.phoneE164/.test(file.content))
    .map((file) => rel(file.path))
    .sort();
  assert.deepStrictEqual(selecting, Object.keys(ALLOWED).sort(), 'a new file selects phone_e164: add it to ALLOWED with a reason, or do not');
});

test('the log calls of the new files carry no number, message, IP or secret', () => {
  const files = [
    'lib/registration-contact/registration-contact-budget.ts',
    'lib/registration-contact/reveal-registration-contact.ts',
    'lib/outbound-links/resolve-outbound-link.ts',
    'lib/client-ip/gateway-address.ts'
  ];
  for (const name of files) {
    const source = readFileSync(join(REPO_ROOT, 'apps/backend/src', name), 'utf8');
    const calls = source.match(/console\.(?:log|info|warn|error|debug)\([^;]*\)/g) ?? [];
    for (const call of calls) {
      assert.ok(!/phone|number|message|text|ip\b|address|secret|clientIp|url|destination/i.test(call.replace(/'registration_contact_budget_unavailable'/, '')), `${name}: ${call}`);
    }
    assert.ok(!/error\.message|String\(error\)|\$\{error/.test(source.replace(/\/\*[\s\S]*?\*\//g, '')), `${name} must not log or rethrow an error message`);
  }
});

test('GATEWAY_ADDRESS_STRATEGY and the gateway source IP are reached through one function', () => {
  const readers = backendSources.filter((file) => /GATEWAY_ADDRESS_STRATEGY/.test(file.content)).map((file) => rel(file.path)).sort();
  assert.deepStrictEqual(readers, ['lib/client-ip/gateway-address.ts', 'lib/client-ip/resolve-client-ip.ts']);
  const interpreters = backendSources.filter((file) => /normalizeIp\(\s*input\.sourceIp/.test(file.content)).map((file) => rel(file.path));
  assert.deepStrictEqual(interpreters, ['lib/client-ip/gateway-address.ts'], 'the source IP is interpreted only by resolveGatewayAddress');
  const sourceIpReaders = backendSources.filter((file) => /identity\??\.sourceIp/.test(file.content.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''))).map((file) => rel(file.path));
  assert.deepStrictEqual(sourceIpReaders, ['lib/auth/context.ts'], 'createContext hands identity.sourceIp over; nothing else reads it');
});

test('the operation string registration-contact appears only in registration-contact-budget.ts', () => {
  const users = backendSources
    .filter((file) => /['"`]registration-contact['"`]/.test(file.content))
    .map((file) => rel(file.path));
  assert.deepStrictEqual(users, ['lib/registration-contact/registration-contact-budget.ts']);
});

test('the one-window settings and limit function of part A are gone (part A2: one tier table, read in one place)', () => {
  const stale = backendSources
    .filter((file) => /REGISTRATION_CONTACT_BUDGET_(MAX_REQUESTS|WINDOW_MINUTES)|getRegistrationContactBudgetLimits|registrationContactBudget(MaxRequests|WindowMinutes)/.test(file.content))
    .filter((file) => !file.path.endsWith('registration-contact.ratchet.test.ts') && !file.path.endsWith('env.test.ts'))
    .map((file) => rel(file.path));
  assert.deepStrictEqual(stale, []);
  const tierReaders = backendSources
    .filter((file) => !/\.test\.ts$/.test(file.path) && /registrationContactBudgetTiers/.test(file.content))
    .map((file) => rel(file.path))
    .sort();
  assert.deepStrictEqual(tierReaders, ['env.ts', 'lib/registration-contact/registration-contact-budget.ts']);
});
