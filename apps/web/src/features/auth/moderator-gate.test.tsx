import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { ModeratorGate } from './moderator-gate';
import { useRequireModerator, type RequireModeratorStatus } from './use-require-moderator';

vi.mock('./use-require-moderator', () => ({ useRequireModerator: vi.fn() }));

function Page() {
  return <p>moderator page</p>;
}

function renderAs(status: RequireModeratorStatus) {
  vi.mocked(useRequireModerator).mockReturnValue({ status });
  return render(
    <ModeratorGate>
      <Page />
    </ModeratorGate>
  );
}

describe('ModeratorGate', () => {
  afterEach(cleanup);

  it('mounts the page for a moderator', () => {
    renderAs('authorized');
    expect(screen.getByText('moderator page')).toBeInTheDocument();
  });

  it.each(['loading', 'unauthenticated', 'unauthorized'] as const)('does not mount the page while %s', (status) => {
    renderAs(status);
    expect(screen.queryByText('moderator page')).not.toBeInTheDocument();
  });
});
