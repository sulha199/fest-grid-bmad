// Fictional fixtures only: numbers are in the +62 8xx range and belong to no one.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { DetectedRegistrationPhone } from '../contact/detect-registration-phones.js';
import {
  MAX_REGISTRATION_PHONES_PER_EVENT,
  REGISTRATION_PHONE_LABELS,
  selectRegistrationPhones
} from './select-registration-phones.js';
import { toRegistrationOptionPreview } from './select-registration-options.js';

const reg: DetectedRegistrationPhone = { e164: '+6281234567890', role: 'reg', source: 'text' };
const cp: DetectedRegistrationPhone = { e164: '+6281311112222', role: 'cp', source: 'wa-link' };

describe('selectRegistrationPhones', () => {
  it('maps source to type and role to a label from the closed list, never a URL', () => {
    const { drafts } = selectRegistrationPhones([cp, reg], { postEventCount: 1 });
    assert.deepEqual(drafts, [
      { type: 'PHONE', phoneE164: reg.e164, url: null, label: 'Register', source: 'CAPTION', lowConfidence: false },
      { type: 'WHATSAPP', phoneE164: cp.e164, url: null, label: 'Contact', source: 'CAPTION', lowConfidence: false }
    ]);
    assert.deepEqual(REGISTRATION_PHONE_LABELS, { reg: 'Register', cp: 'Contact' });
  });

  it('attaches nothing unless the post yields exactly one event (D4), but still reports every number', () => {
    for (const postEventCount of [undefined, 0, 2, 5]) {
      const result = selectRegistrationPhones([reg, cp], { postEventCount });
      assert.deepEqual(result.drafts, []);
      assert.deepEqual(result.detectedE164, [reg.e164, cp.e164]);
    }
  });

  it('caps the options per event but not the numbers to remove, and lists each number once', () => {
    const many: DetectedRegistrationPhone[] = Array.from({ length: 7 }, (_, i) => ({ e164: `+628123456780${i}`, role: 'cp', source: 'text' }));
    const result = selectRegistrationPhones([...many, { ...many[0], source: 'wa-link' }], { postEventCount: 1 });
    assert.equal(result.drafts.length, MAX_REGISTRATION_PHONES_PER_EVENT);
    assert.equal(result.detectedE164.length, 7);
  });

  it('a number found as a link and as text gives two drafts, one per type', () => {
    const { drafts } = selectRegistrationPhones([reg, { ...reg, source: 'wa-link' }], { postEventCount: 1 });
    assert.deepEqual(drafts.map((d) => d.type), ['PHONE', 'WHATSAPP']);
  });
});

describe('toRegistrationOptionPreview for a phone draft', () => {
  it('shows the masked phone and no host, never the number', () => {
    const [draft] = selectRegistrationPhones([reg], { postEventCount: 1 }).drafts;
    const preview = toRegistrationOptionPreview(draft);
    assert.equal(preview.maskedPhone, '+62 8** **** 90');
    assert.equal(preview.destinationHost, null);
    assert.equal(JSON.stringify(preview).includes('81234567890'), false);
  });
});
