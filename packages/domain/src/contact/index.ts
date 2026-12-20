// Story 12.8: backend-only subpath (`@festgrid/domain/contact`). It pulls in `libphonenumber-js/max`, so it is never re-exported from the
// package root or the `events` barrel, and nothing under `apps/web` or `packages/ui` imports it (a ratchet test pins this).
export { normalizeCaption } from './normalize-caption.js';
export { scrubContactData, REMOVED } from './scrub-contact-data.js';
export { detectRegistrationPhones } from './detect-registration-phones.js';
export type { DetectedRegistrationPhone, RegistrationPhoneRole } from './detect-registration-phones.js';
export { removeKnownNumbers, removeIndonesianMobileNumbers } from './remove-known-numbers.js';
