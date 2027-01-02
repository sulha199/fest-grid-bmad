/** Import-time side-effect registration: importing this module registers every example manifest
 * entry into `defaultRegistry` (mirrors `packages/graphql-select`'s own flat-module-per-concern
 * style; there is no dynamic directory scan since the registry rejects duplicates explicitly). */
import './event-card-masonry-thumbnail-fallback.js';
import './masonry-column-width-invariant.js';
import './count-badge-react-mount.js';
import './event-card-date-box-react-mount.js';
import './event-card-date-box-sizing.js';
import './grid-container-masonry.js';
import './grid-container-masonry-phase2.js';
import './event-action-bar-prototype-parity.js';
import './event-action-bar-neobrutalism-prototype-parity.js';
import './event-card-compact-prototype-parity.js';
import './event-schedule-timeline-prototype-parity.js';
import './event-source-posts-prototype-parity.js';
import './event-title-block-prototype-parity.js';
import './event-detail-body-prototype-parity.js';
import './event-card-grid-prototype-parity.js';
import './event-card-grid-dummy-date-label.js';
import './event-card-grid-month-date-label.js';
import './event-discovery-header-prototype-parity.js';
import './event-filter-drawer-prototype-parity.js';
import './event-empty-state-prototype-parity.js';
import './registration-sheet-phone-prototype-parity.js';
import './registration-sheet-bar-prototype-parity.js';
import './registration-sheet-aside-prototype-parity.js';
import './registration-contact-sheet-prototype-parity.js';
import './registration-contact-preview-prototype-parity.js';

export { entry as eventCardMasonryThumbnailFallback } from './event-card-masonry-thumbnail-fallback.js';
export { entry as masonryColumnWidthInvariant } from './masonry-column-width-invariant.js';
export { entry as countBadgeReactMount } from './count-badge-react-mount.js';
export { entry as eventCardDateBoxReactMount } from './event-card-date-box-react-mount.js';
// BUG-047: `event-card-date-box-overflow.ts` (Story 1.i1n/BUG-040's word/time-content overflow
// proof) is deleted — its motivating scenario (`EventCardDateBox`'s `dayVariant='word'` sizing)
// is dead code now that no content source ever produces word/time content (AC-DATE-1). Replaced
// by `event-card-date-box-sizing.ts`'s two entries below (AC-DATE-4/5, added during BUG-047's own
// code review after the width/height fixes were found to be under-guarded).
export { widthEntry as eventCardDateBoxWidthConsistency, heightEntry as eventCardDateBoxHeightMatchesThumbnail } from './event-card-date-box-sizing.js';
export { entry as gridContainerMasonry } from './grid-container-masonry.js';
export { entry as gridContainerMasonryPhase2 } from './grid-container-masonry-phase2.js';
export { c1Entry as eventActionBarParityC1 } from './event-action-bar-prototype-parity.js';
export { actionBarNeobrutalismEntry as eventActionBarNeobrutalismParity } from './event-action-bar-neobrutalism-prototype-parity.js';
export { compactRelatedEntry as eventCardCompactParityRelated } from './event-card-compact-prototype-parity.js';
export { timelineEntry as eventScheduleTimelineParity } from './event-schedule-timeline-prototype-parity.js';
export { sourcePostsEntry as eventSourcePostsParity } from './event-source-posts-prototype-parity.js';
export { titleBlockEntry as eventTitleBlockParity } from './event-title-block-prototype-parity.js';
export { detailBodyEntry as eventDetailBodyParity } from './event-detail-body-prototype-parity.js';
export { gridCardEntry as eventCardGridParity } from './event-card-grid-prototype-parity.js';
export { gridCardDummyDateEntry as eventCardGridDummyDateParity } from './event-card-grid-prototype-parity.js';
export { DUMMY_DATE_CARD_WIDTHS as eventCardGridDummyDateWidths } from './event-card-grid-dummy-date-label.js';
export { MONTH_DATE_CARD_WIDTHS as eventCardGridMonthDateWidths } from './event-card-grid-month-date-label.js';
export { discoveryHeaderEntry as eventDiscoveryHeaderParity } from './event-discovery-header-prototype-parity.js';
export { filterDrawerEntries as eventFilterDrawerParityEntries } from './event-filter-drawer-prototype-parity.js';
export { EVENT_EMPTY_STATE_ENTRY_NAME as eventEmptyStateParityName } from './event-empty-state-prototype-parity.js';
export { registrationSheetPhoneEntries } from './registration-sheet-phone-prototype-parity.js';
export { registrationSheetBarEntries } from './registration-sheet-bar-prototype-parity.js';
export { registrationSheetAsideEntries } from './registration-sheet-aside-prototype-parity.js';
export { registrationContactSheetEntries } from './registration-contact-sheet-prototype-parity.js';
export { registrationContactPreviewEntries } from './registration-contact-preview-prototype-parity.js';
