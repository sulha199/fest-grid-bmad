// Fictional fixtures only.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_QR_REGISTRATION_OPTIONS_PER_EVENT, selectQrRegistrationOptions } from './select-qr-registration-options.js';
import type { RegistrationOptionDraft } from './select-registration-options.js';

const draft = (url: string) => ({ type: 'LINK' as const, url, label: null, source: 'QR' as const, lowConfidence: true });

describe('selectQrRegistrationOptions', () => {
  it('returns one low-confidence QR draft per usable URL, in payload order, with a null label', () => {
    assert.deepEqual(
      selectQrRegistrationOptions(['https://a.example.org/x', 'hello', 'https://b.example.org/y'], { postEventCount: 1, links: undefined }),
      [draft('https://a.example.org/x'), draft('https://b.example.org/y')]
    );
  });

  it('attaches nothing unless the post yields exactly one event (0, 2 and absent)', () => {
    for (const postEventCount of [0, 2, undefined]) {
      assert.deepEqual(selectQrRegistrationOptions(['https://a.example.org/x'], { postEventCount, links: undefined }), []);
    }
  });

  it('never makes an option of a payment or unusable payload', () => {
    assert.deepEqual(
      selectQrRegistrationOptions(['000201abc', 'https://saweria.co/someone', 'tel:+6281234567890'], { postEventCount: 1, links: undefined }),
      []
    );
  });

  it('caps the options of one event at three', () => {
    const urls = [1, 2, 3, 4, 5].map((n) => `https://h${n}.example.org/p`);
    const result = selectQrRegistrationOptions(urls, { postEventCount: 1, links: undefined });
    assert.equal(MAX_QR_REGISTRATION_OPTIONS_PER_EVENT, 3);
    assert.deepEqual(result.map((d) => d.url), urls.slice(0, 3));
  });

  it('deduplicates by normalized URL inside the payloads and against the drafts already picked', () => {
    const existing: RegistrationOptionDraft[] = [
      { type: 'LINK', url: 'https://a.example.org/x/', label: 'Daftar', source: 'CAPTION', lowConfidence: false },
      { type: 'PHONE', phoneE164: '+6281234567890', url: null, label: 'Register', source: 'CAPTION', lowConfidence: false }
    ];
    assert.deepEqual(
      selectQrRegistrationOptions(['https://a.example.org/x?utm=1', 'https://b.example.org/y', 'https://B.example.org/y/'], { postEventCount: 1, links: undefined, existing }),
      [draft('https://b.example.org/y')]
    );
  });

  it('reuses the label of the model-read link with the same normalized URL, else null', () => {
    const links = [
      { url: 'https://b.example.org/y/', label: 'Beli tiket' },
      { url: 'https://c.example.org/z' },
      { url: 'https://b.example.org/y?dup=1', label: 'Second label' }
    ];
    assert.deepEqual(
      selectQrRegistrationOptions(['https://b.example.org/y', 'https://c.example.org/z', 'https://d.example.org/q'], { postEventCount: 1, links }),
      [{ ...draft('https://b.example.org/y'), label: 'Beli tiket' }, draft('https://c.example.org/z'), draft('https://d.example.org/q')]
    );
  });
});
