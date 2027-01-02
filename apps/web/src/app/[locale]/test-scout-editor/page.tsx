import { notFound } from 'next/navigation';
import { ScoutEditorFixture } from './fixture';

export const dynamic = 'force-dynamic';

/**
 * Story 16.8 (AC 22) -- a fixture page for the Scout filter editor's browser scenarios (`e2e/scout-editor.spec.ts`, `a11y.spec.ts`,
 * `responsive-popups.spec.ts`, `responsive-overflow.spec.ts`). No page mounts the editor until Story 16.10, so the scenarios mount it here.
 * Served only when `E2E_FAKE_AUTH=1` is set, exactly as `test-bottom-bar`; a real deployment never sets it, so the route reads as not found.
 */
export default function TestScoutEditorPage() {
  if (process.env.E2E_FAKE_AUTH !== '1') notFound();
  return <ScoutEditorFixture />;
}
