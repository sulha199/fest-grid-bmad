import test from 'node:test';
import * as assert from 'node:assert';
import { accountTypeEnum, accountTypeStatusEnum } from '@festgrid/database';
import type {
  InheritableAccountType,
  InheritableAccountTypeStatus,
} from '@festgrid/domain/geolocation';

// Story 11.19 (AC 1) -- the domain function's structural unions must equal the database enums. The type-level checks fail
// `tsc` when either side gains or loses a value; the runtime check covers the value lists.
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
const typeLock: [Equal<InheritableAccountType, (typeof accountTypeEnum.enumValues)[number]>, Equal<InheritableAccountTypeStatus, (typeof accountTypeStatusEnum.enumValues)[number]>] = [true, true];

test('the domain account unions match the database enums', () => {
  assert.deepStrictEqual(typeLock, [true, true]);
  const types: InheritableAccountType[] = [...accountTypeEnum.enumValues];
  const statuses: InheritableAccountTypeStatus[] = [...accountTypeStatusEnum.enumValues];
  assert.deepStrictEqual([...types].sort(), ['CURATOR_GUIDE', 'ORGANIZER_VENUE_EVENT', 'PERSONAL']);
  assert.deepStrictEqual([...statuses].sort(), ['AWAITING_APPROVAL', 'CONFIRMED']);
});
