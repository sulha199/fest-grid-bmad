/** Story 17.1 (AD-76): the kinds of consent record. The list is mirrored by the CHECK `user_consents_kind_check` (a later kind is a new migration). */
export const CONSENT_KINDS = ['TERMS', 'PERSONALIZATION'] as const;

export type ConsentKind = (typeof CONSENT_KINDS)[number];
