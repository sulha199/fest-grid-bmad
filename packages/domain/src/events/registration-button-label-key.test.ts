import test from 'node:test';
import assert from 'node:assert/strict';
import { getRegisterButtonLabelKey } from './registration-button-label-key.js';

test('the closed map', () => {
  assert.equal(getRegisterButtonLabelKey(['COMPETITION']), 'registerButtonLabelCompetition');
  assert.equal(getRegisterButtonLabelKey(['WORKSHOP']), 'registerButtonLabelWorkshop');
  assert.equal(getRegisterButtonLabelKey(['SEMINAR']), 'registerButtonLabelSeminar');
});

test('the first listed type with an entry wins', () => {
  assert.equal(getRegisterButtonLabelKey(['FESTIVAL', 'SEMINAR', 'COMPETITION']), 'registerButtonLabelSeminar');
});

test('no entry, an empty, a missing or an unknown list: the default', () => {
  assert.equal(getRegisterButtonLabelKey(['FESTIVAL']), 'registerButtonLabel');
  assert.equal(getRegisterButtonLabelKey([]), 'registerButtonLabel');
  assert.equal(getRegisterButtonLabelKey(null), 'registerButtonLabel');
  assert.equal(getRegisterButtonLabelKey(undefined), 'registerButtonLabel');
  assert.equal(getRegisterButtonLabelKey(['toString', 'constructor']), 'registerButtonLabel');
});
