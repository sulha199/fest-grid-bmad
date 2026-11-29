/**
 * Story 11.19 (owner answer Q8, sprint change proposal CC-261124-vjh, C11) -- whether an account's default location may
 * stand in for an event's missing place. Only an organizer or venue account the moderators confirmed qualifies: a curator's or
 * a personal account's home city must not be pinned on someone else's event. An unclassified account (no type, or a type still
 * awaiting approval) never inherits.
 *
 * Structural string unions on purpose: this package must not import `@festgrid/database`. The backend lock test
 * (`should-inherit-account-default-location.lock.test.ts` in `ai-processor`) fails to compile when they drift from the
 * database enums.
 */
export type InheritableAccountType = 'ORGANIZER_VENUE_EVENT' | 'PERSONAL' | 'CURATOR_GUIDE';
export type InheritableAccountTypeStatus = 'CONFIRMED' | 'AWAITING_APPROVAL';

export interface AccountForLocationInheritance {
  accountType?: InheritableAccountType | null;
  accountTypeStatus?: InheritableAccountTypeStatus | null;
}

export function shouldInheritAccountDefaultLocation(account: AccountForLocationInheritance | null | undefined): boolean {
  return account?.accountType === 'ORGANIZER_VENUE_EVENT' && account.accountTypeStatus === 'CONFIRMED';
}
