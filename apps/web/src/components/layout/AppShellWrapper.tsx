'use client';

import * as React from 'react';
import { ReactNode } from 'react';
import { usePathname, useRouter, Link } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { switchLocale } from '@/lib/switch-locale';
import { useLocale, useTranslations } from 'next-intl';
import { useAuthSession } from '@/components/providers/auth-session-provider';
import { AppShell, NavKey, AmbientLocationBanner, isGeolocationCaptureFailure, PwaInstallBanner, PwaInstallIosModal } from '@festgrid/ui';
import { Share, SquarePlus } from 'lucide-react';
import { useMeQuery, useModeratorPendingItemCountQuery } from '@/generated/graphql';
import { graphqlClient } from '@/lib/graphql-client';
import { useHasApiKey } from '@/features/onboarding/use-has-api-key';
import { useAmbientCapabilityAskSlot, AmbientCapabilityAskParticipant } from '@/lib/hooks/useAmbientCapabilityAskSlot';
import { useAmbientCapabilityAskSlotStore } from '@/lib/state/ambient-capability-ask-slot-store';
import { useViewerLocation } from '@/lib/hooks/useViewerLocation';
import { usePwaInstallPrompt } from '@/lib/hooks/usePwaInstallPrompt';
import { usePostHog, isAnalyticsConfigured, requestAnalyticsChoice, useAnalyticsConsent } from '@festgrid/analytics';
import { useJobsFinishedCount } from '@/features/jobs/use-jobs-notice';

// Any route under /wizard is excluded from the PWA install banner (AC12) — not
// part of onboarding, since Chrome's own beforeinstallprompt engagement gate
// would not be satisfied that early in the user journey.
const WIZARD_ROUTE_PREFIX = '/wizard';

// Any slug works here — the goal is only to warm the shared @modal
// layout/loading JS chunks once per session (identical for every real event
// slug); the target page's own data fetch is skipped during prefetch since
// it's inside a Suspense boundary bounded by loading.tsx.
const MODAL_PREFETCH_WARMUP_SLUG = '__prefetch-warmup__';

// Each language under its own name, never translated: a visitor who cannot read the current language still finds theirs.
// The `Record` over the routing locales makes a new locale without a name a type error.
const LANGUAGE_NAMES: Record<(typeof routing.locales)[number], string> = {
  en: 'English',
  id: 'Bahasa Indonesia',
};
const LANGUAGE_OPTIONS = routing.locales.map((code) => ({ code, label: LANGUAGE_NAMES[code] }));

export function AppShellWrapper({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations('Nav');
  const tUserMenu = useTranslations('UserMenu');
  const tHistory = useTranslations('HistoryPage');
  const tAmbientLocationBanner = useTranslations('AmbientLocationBanner');
  const tPwaInstallPrompt = useTranslations('PwaInstallPrompt');
  const posthog = usePostHog();
  const { user, isLoading, signOut } = useAuthSession();
  const hasApiKey = useHasApiKey();

  const isAuthenticated = !!user && !isLoading;
  const avatarUrl = user?.user_metadata?.avatar_url || undefined;
  const displayName = user?.user_metadata?.full_name || user?.email || undefined;

  const { data: meData } = useMeQuery(graphqlClient, undefined, {
    enabled: isAuthenticated,
  });
  const role = meData?.me?.role || undefined;
  const isModerator = role?.toLowerCase() === 'moderator';

  // Kept reasonably current, not instantaneous (PRD Section 3.9.3) -- a 60s poll rather than a
  // push mechanism, matching this app's lack of any existing realtime/subscription plumbing.
  const { data: pendingItemData } = useModeratorPendingItemCountQuery(graphqlClient, undefined, {
    enabled: isAuthenticated && isModerator,
    refetchInterval: 60_000,
  });
  const moderatorPendingItemCount = pendingItemData?.moderatorPendingItemCount ?? 0;

  // Story 10.13 (notify when a job finishes): jobs that ended since the Jobs page was last opened, for the Jobs menu entry's badge.
  const jobsFinishedCount = useJobsFinishedCount(isAuthenticated);

  React.useEffect(() => {
    router.prefetch(`/events/${MODAL_PREFETCH_WARMUP_SLUG}`);
  }, [router]);

  // Story 0.39 — the viewer-location ambient ask participant.
  const {
    canShowAmbientAsk: canShowLocationAsk,
    captureExplicit: captureLocationExplicit,
    dismissPermanently: dismissLocationPermanently,
    remindLater: remindLocationLater,
  } = useViewerLocation();
  const [isLocationAskPending, setIsLocationAskPending] = React.useState(false);
  const markAmbientSlotDismissedThisSession = useAmbientCapabilityAskSlotStore(
    (state) => state.markDismissedThisSession
  );

  // Story 0.38 — the PWA install-prompt ambient ask participant. Lower
  // priority than Story 0.39's 'location' participant (registered after it in
  // the array below), per that story's own fixed ordering (AC11).
  const {
    canShow: canShowPwaInstallAsk,
    platform: pwaInstallPlatform,
    promptInstall,
    dismissPermanently: dismissPwaInstallPermanently,
    remindLater: remindPwaInstallLater,
  } = usePwaInstallPrompt();
  const isWizardRoute = pathname.startsWith(WIZARD_ROUTE_PREFIX);
  const [isPwaInstallIosModalOpen, setIsPwaInstallIosModalOpen] = React.useState(false);

  // Story 0.42 — the shared Ambient Capability Ask slot. List position IS the
  // priority order (index 0 highest) — 'location' before 'pwa-install', per
  // Story 0.39's fixed ordering (AC11). AC12 — never eligible on the
  // onboarding wizard route.
  // FIND-261227-9k2: one question at a time. The asks wait until the analytics banner is answered (where there is one).
  const analyticsConsent = useAnalyticsConsent();
  const isAnalyticsQuestionOpen = isAnalyticsConfigured() && !analyticsConsent;
  const ambientAskParticipants: AmbientCapabilityAskParticipant[] = [
    { id: 'location', canShow: !isAnalyticsQuestionOpen && canShowLocationAsk },
    { id: 'pwa-install', canShow: !isAnalyticsQuestionOpen && canShowPwaInstallAsk && !isWizardRoute },
  ];
  const ambientAskWinnerId = useAmbientCapabilityAskSlot(ambientAskParticipants);

  const handleDismissPwaInstallPermanent = () => {
    dismissPwaInstallPermanently();
    markAmbientSlotDismissedThisSession();
    posthog.capture('pwa_install_prompt_dismissed_permanent', { source: 'banner' });
  };

  const handleRemindPwaInstallLater = () => {
    remindPwaInstallLater();
    markAmbientSlotDismissedThisSession();
    posthog.capture('pwa_install_prompt_dismissed_cooldown', { source: 'banner' });
  };

  const handlePwaInstallClick = async (source: 'banner' | 'settings') => {
    const outcome = await promptInstall();
    if (outcome === 'accepted') {
      posthog.capture('pwa_install_prompt_accepted', { source, platform: 'android' });
    } else if (outcome === 'dismissed') {
      posthog.capture('pwa_install_prompt_declined', { source, platform: 'android' });
    } else if (outcome === 'ios-instructions') {
      posthog.capture('pwa_install_ios_modal_opened', { source });
      setIsPwaInstallIosModalOpen(true);
    }
    // 'unavailable' — defensive no-op, should not occur if canShow gated correctly.
  };

  const hasFiredPwaInstallBannerShown = React.useRef(false);
  React.useEffect(() => {
    if (ambientAskWinnerId === 'pwa-install' && !hasFiredPwaInstallBannerShown.current) {
      hasFiredPwaInstallBannerShown.current = true;
      posthog.capture('pwa_install_banner_shown');
    }
  }, [ambientAskWinnerId, posthog]);

  const handleEnableLocationClick = async () => {
    setIsLocationAskPending(true);
    try {
      await captureLocationExplicit();
      posthog.capture('viewer_location_ambient_consent_resolved', { outcome: 'granted' });
    } catch (error) {
      // Story 1.i1f review finding 9 — a timeout / unavailable / unknown capture
      // is a failed attempt, not a consent decision; only a real
      // 'permission-denied' is a denial. Tagging every failure as 'denied'
      // corrupted the consent funnel this event exists to measure.
      posthog.capture('viewer_location_ambient_consent_resolved', {
        outcome: isGeolocationCaptureFailure(error) ? error.code : 'unknown',
      });
    } finally {
      setIsLocationAskPending(false);
    }
  };

  const handleDismissLocationPermanent = () => {
    dismissLocationPermanently();
    markAmbientSlotDismissedThisSession();
    posthog.capture('viewer_location_ambient_dismissed_permanent');
  };

  const handleRemindLocationLater = () => {
    remindLocationLater();
    markAmbientSlotDismissedThisSession();
    posthog.capture('viewer_location_ambient_dismissed_cooldown');
  };

  const hasFiredLocationBannerShown = React.useRef(false);
  React.useEffect(() => {
    if (ambientAskWinnerId === 'location' && !hasFiredLocationBannerShown.current) {
      hasFiredLocationBannerShown.current = true;
      posthog.capture('viewer_location_ambient_banner_shown');
    }
  }, [ambientAskWinnerId, posthog]);

  const ambientBannerById: Record<string, React.ReactNode> = {
    location: (
      <AmbientLocationBanner
        labels={{
          message: tAmbientLocationBanner('message'),
          enableButtonLabel: tAmbientLocationBanner('enableButtonLabel'),
          notNowButtonLabel: tAmbientLocationBanner('notNowButtonLabel'),
          remindLaterButtonLabel: tAmbientLocationBanner('remindLaterButtonLabel'),
        }}
        onEnableClick={handleEnableLocationClick}
        onDismissPermanent={handleDismissLocationPermanent}
        onRemindLater={handleRemindLocationLater}
        isPending={isLocationAskPending}
      />
    ),
    'pwa-install': (
      <PwaInstallBanner
        labels={{
          message: tPwaInstallPrompt('bannerMessage'),
          installButtonLabel: tPwaInstallPrompt('installButtonLabel'),
          howToInstallButtonLabel: tPwaInstallPrompt('howToInstallButtonLabel'),
          notNowButtonLabel: tPwaInstallPrompt('notNowButtonLabel'),
          remindLaterButtonLabel: tPwaInstallPrompt('remindLaterButtonLabel'),
        }}
        platform={pwaInstallPlatform}
        onInstallClick={() => handlePwaInstallClick('banner')}
        onDismissPermanent={handleDismissPwaInstallPermanent}
        onRemindLater={handleRemindPwaInstallLater}
      />
    ),
  };
  const ambientBanner: React.ReactNode =
    ambientAskWinnerId != null ? ambientBannerById[ambientAskWinnerId] : undefined;

  const labels: Record<NavKey, string> = {
    discover: t('discover'),
    scout: t('scout'),
    favorites: t('favorites'),
    calendar: t('calendar'),
    login: t('login'),
    menu: t('menu'),
  };

  // The `/go/` pages are served in place by a route handler outside the locale segment: `/{locale}/go/...` does not exist, so no switch there.
  const languageOptions = pathname.startsWith('/go/') ? [] : LANGUAGE_OPTIONS;

  const userMenuLabels = {
    profile: tUserMenu('profile'),
    locations: tUserMenu('locations'),
    aiFilters: tUserMenu('aiFilters'),
    privacySettings: tUserMenu('privacySettings'),
    accountSettings: tUserMenu('accountSettings'),
    manualPostSelection: tUserMenu('manualPostSelection'),
    reports: tUserMenu('reports'),
    archive: tUserMenu('archive'),
    // Story 16.12: the Feed is a moderator entry of the user menu, with a visible tag.
    feed: tUserMenu('feed'),
    moderatorMark: tUserMenu('moderatorMark'),
    // Story 15.3: the entry text lives in the HistoryPage namespace (one owner for the history strings).
    history: tHistory('menuLabel'),
    moderatorItems: tUserMenu('moderatorItems'),
    moderatorTools: tUserMenu('moderatorTools'),
    widgets: tUserMenu('widgets'),
    jobs: tUserMenu('jobs'),
    // Formatted only when there is a badge: no sentence is needed (and no plural formatting runs) for a count of 0.
    jobsBadgeLabel: jobsFinishedCount > 0 ? tUserMenu('jobsBadgeLabel', { count: jobsFinishedCount }) : '',
    logout: tUserMenu('logout'),
    close: tUserMenu('close'),
    language: tUserMenu('language'),
    terms: tUserMenu('terms'),
    privacy: tUserMenu('privacy'),
    analyticsChoice: tUserMenu('analyticsChoice'),
  };

  return (
    <>
      <AppShell
        ambientBanner={ambientBanner}
        isAuthenticated={isAuthenticated}
        avatarUrl={avatarUrl}
        displayName={displayName}
        currentPath={pathname}
        renderLink={Link}
        labels={labels}
        menuHeading={t('menuHeading')}
        collapseSidebarLabel={t('collapseSidebar')}
        expandSidebarLabel={t('expandSidebar')}
        role={role}
        moderatorPendingItemCount={moderatorPendingItemCount}
        jobsBadgeCount={jobsFinishedCount}
        jobsBadgeLabel={userMenuLabels.jobsBadgeLabel}
        moderatorPendingLabel={moderatorPendingItemCount > 0 ? tUserMenu('moderatorPendingLabel', { count: moderatorPendingItemCount }) : undefined}
        onSignOut={signOut}
        userMenuLabels={userMenuLabels}
        onOpenAnalyticsChoice={isAnalyticsConfigured() ? requestAnalyticsChoice : undefined}
        languageOptions={languageOptions}
        currentLanguage={locale}
        onSelectLanguage={(code) => switchLocale(pathname, code)}
        resolveHref={(entry) => (entry.requiresApiKey && !hasApiKey ? `/wizard/onboarding/api-key?redirect=${encodeURIComponent(entry.href || '/')}` : entry.href || '/')}
      >
        {children}
      </AppShell>
      <PwaInstallIosModal
        open={isPwaInstallIosModalOpen}
        labels={{
          title: tPwaInstallPrompt('iosModalTitle'),
          shareStepText: tPwaInstallPrompt('iosModalShareStep'),
          addToHomeScreenStepText: tPwaInstallPrompt('iosModalAddToHomeScreenStep'),
          closeLabel: tPwaInstallPrompt('iosModalCloseLabel'),
        }}
        shareIcon={Share}
        addToHomeScreenIcon={SquarePlus}
        onClose={() => setIsPwaInstallIosModalOpen(false)}
      />
    </>
  );
}
