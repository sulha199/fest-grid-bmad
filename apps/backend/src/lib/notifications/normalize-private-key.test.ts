import test from 'node:test';
import * as assert from 'node:assert';
import { generateKeyPairSync } from 'node:crypto';
import { cert } from 'firebase-admin/app';
import { normalizePrivateKey } from './normalize-private-key.js';

// A throwaway key made for this run; nothing here is a credential.
const pem = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
}).privateKey;
const oneLine = pem.trim().replace(/\n/g, '\\n');
const bodyOnly = oneLine.replace(/-----[A-Z ]+-----/g, '').replace(/^\\n|\\n$/g, '');
const accepts = (privateKey: string) => cert({ projectId: 'p', clientEmail: 'a@b.invalid', privateKey });

test('a one-line PEM with literal \\n, as in a service account file, is accepted', () => {
  assert.strictEqual(normalizePrivateKey(oneLine), pem);
  assert.doesNotThrow(() => accepts(normalizePrivateKey(oneLine)));
});

test('the base64 body alone (the production secret) gets its BEGIN and END lines back', () => {
  assert.ok(!bodyOnly.includes('BEGIN'));
  assert.strictEqual(normalizePrivateKey(bodyOnly), pem);
  assert.doesNotThrow(() => accepts(normalizePrivateKey(bodyOnly)));
});

test('a real PEM, quoted or with CRLF, comes out as the same PEM', () => {
  assert.strictEqual(normalizePrivateKey(pem), pem);
  assert.strictEqual(normalizePrivateKey(`"${oneLine}"`), pem);
  assert.strictEqual(normalizePrivateKey(pem.replace(/\n/g, '\r\n')), pem);
});

test('a value that is not a key is still refused', () => {
  assert.throws(() => accepts(normalizePrivateKey('test')));
});
