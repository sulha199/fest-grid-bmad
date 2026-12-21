'use client';

import { RevealedNumberBlock, useCoarsePointer } from '@festgrid/ui';
import type { RevealedNumberBlockLabels } from '@festgrid/ui';

/**
 * Story 12.10 part B (B2.7, U6): the client half of the call page. It renders the shared `RevealedNumberBlock` (Call always, Copy number as well on
 * a fine pointer, no Hide) inside the `ph-no-capture` wrapper that block owns. The number arrives as a prop from the server page, which took it from
 * a verified token; it is held nowhere else.
 */
export function CallNumberBlock({ phoneE164, labels }: { phoneE164: string; labels: RevealedNumberBlockLabels }) {
  const isCoarsePointer = useCoarsePointer();
  return <RevealedNumberBlock phoneE164={phoneE164} isCoarsePointer={isCoarsePointer} alwaysShowCall labels={labels} />;
}
