import { notFound } from 'next/navigation';
import { BottomBarFixture } from './bottom-bar-fixture';

export const dynamic = 'force-dynamic';

/**
 * Story 12.5b -- a fixture page for the bottom-bar slot's browser scenarios (`e2e/bottom-bar-slot.spec.ts`, `a11y.spec.ts`,
 * `responsive-overflow.spec.ts`). No real route claims the slot yet (Story 12.5 is the first consumer), so the scenarios claim it here.
 * Served only when `E2E_FAKE_AUTH=1` is set, exactly as `test-job-progress`; a real deployment never sets it, so the route reads as not found.
 */
export default function TestBottomBarPage() {
  if (process.env.E2E_FAKE_AUTH !== '1') notFound();
  return <BottomBarFixture />;
}
