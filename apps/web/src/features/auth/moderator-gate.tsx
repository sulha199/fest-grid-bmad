'use client';

import React from 'react';
import { RouteLoader } from '@festgrid/ui';
import { useRequireModerator } from './use-require-moderator';

/**
 * Mounts its children for a moderator only, so the page inside it fetches nothing for anyone else. `useRequireModerator`
 * opens the sign-in popup for a signed-out visitor and sends a signed-in user home.
 */
export function ModeratorGate({ children }: { children: React.ReactNode }) {
  const { status } = useRequireModerator();
  return status === 'authorized' ? <>{children}</> : <RouteLoader />;
}
