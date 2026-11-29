import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  shouldInheritAccountDefaultLocation,
  type InheritableAccountType,
  type InheritableAccountTypeStatus,
} from './should-inherit-account-default-location.js';

const TYPES: Array<InheritableAccountType | null | undefined> = ['ORGANIZER_VENUE_EVENT', 'PERSONAL', 'CURATOR_GUIDE', null, undefined];
const STATUSES: Array<InheritableAccountTypeStatus | null | undefined> = ['CONFIRMED', 'AWAITING_APPROVAL', null, undefined];

describe('shouldInheritAccountDefaultLocation', () => {
  for (const accountType of TYPES) {
    for (const accountTypeStatus of STATUSES) {
      const expected = accountType === 'ORGANIZER_VENUE_EVENT' && accountTypeStatus === 'CONFIRMED';
      it(`type=${String(accountType)} status=${String(accountTypeStatus)} -> ${expected}`, () => {
        assert.equal(shouldInheritAccountDefaultLocation({ accountType, accountTypeStatus }), expected);
      });
    }
  }

  it('is false for a missing type and status keys', () => {
    assert.equal(shouldInheritAccountDefaultLocation({}), false);
  });

  it('is false for a null or undefined account', () => {
    assert.equal(shouldInheritAccountDefaultLocation(null), false);
    assert.equal(shouldInheritAccountDefaultLocation(undefined), false);
  });
});
