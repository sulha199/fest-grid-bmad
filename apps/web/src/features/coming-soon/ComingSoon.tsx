'use client';

import { useCallback, useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { ComingSoonDialog } from '@festgrid/ui';
import type { ComingSoonFeatureId, ComingSoonSurface } from '@festgrid/shared-types';
import { useAuthSession } from '@/components/providers/auth-session-provider';
import { useLoginPrompt } from '@/components/providers/login-prompt-provider';
import { useFeatureInterest, type FeatureInterestSource } from './use-feature-interest';
import { trackComingSoonChange, trackComingSoonOpened } from './coming-soon-analytics';

export interface ComingSoonProps {
  featureId: ComingSoonFeatureId;
  surface: ComingSoonSurface;
  open: boolean;
  onOpenChange(open: boolean): void;
  title: string;
  description: string;
  showProBadge?: boolean;
  /** The bell of Story 16.11 brings its own source: the switch shows that filter's bell and the wrapper does not touch the network. */
  interest?: FeatureInterestSource;
}

/** The title and the description of an announced feature (`ComingSoon.features.<id>`), for the caller to pass in. */
export function useComingSoonFeatureText(featureId: ComingSoonFeatureId): { title: string; description: string } {
  const t = useTranslations('ComingSoon');
  return { title: t(`features.${featureId}.title`), description: t(`features.${featureId}.description`) };
}

/**
 * The web side of the shared coming-soon popup (Story 16.5, AD-74). It alone sends the three analytics events. A signed-out caller gets
 * the shared sign-in popup and nothing is sent; a refused sign-in closes the popup.
 */
export function ComingSoon({ featureId, surface, open, onOpenChange, title, description, showProBadge, interest }: ComingSoonProps) {
  const t = useTranslations('ComingSoon');
  const { session, isLoading } = useAuthSession();
  const { requestLogin } = useLoginPrompt();
  const signedIn = !!session;
  const shown = open && signedIn;
  const own = useFeatureInterest(featureId, shown && !interest);
  const source = interest ?? own;

  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  // The sign-in popup, through the project's one gate.
  useEffect(() => {
    if (!open || signedIn || isLoading) return;
    let active = true;
    void requestLogin().then((ok) => {
      if (active && !ok) onOpenChangeRef.current(false);
    });
    return () => {
      active = false;
    };
  }, [open, signedIn, isLoading, requestLogin]);

  // `coming_soon_opened`: once per opening, not per re-render or status change.
  const openedSent = useRef(false);
  const idsRef = useRef({ featureId, surface });
  idsRef.current = { featureId, surface };
  useEffect(() => {
    if (!shown) {
      openedSent.current = false;
      return;
    }
    if (openedSent.current) return;
    openedSent.current = true;
    trackComingSoonOpened(idsRef.current);
  }, [shown]);

  const inFlight = useRef(false);
  const sourceRef = useRef(source);
  sourceRef.current = source;
  const handleChange = useCallback(async (next: boolean) => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const change = await sourceRef.current.set(next);
      trackComingSoonChange(change, idsRef.current);
    } catch {
      // The source shows the failure (status 'error'); nothing is sent.
    } finally {
      inFlight.current = false;
    }
  }, []);

  return (
    <ComingSoonDialog
      featureId={featureId}
      open={shown}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      showProBadge={showProBadge}
      interested={source.interested}
      interestStatus={source.status}
      onInterestedChange={(next) => void handleChange(next)}
      labels={{
        proBadge: t('proBadge'),
        switchLabel: t('switchLabel'),
        switchOn: t('switchOn'),
        switchOff: t('switchOff'),
        hintOn: t('hintOn'),
        hintOff: t('hintOff'),
        error: t('error'),
        close: t('close'),
      }}
    />
  );
}
