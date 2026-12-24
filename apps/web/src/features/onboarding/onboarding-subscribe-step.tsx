'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { BlockingLoader, useWizardStep } from '@festgrid/ui';
import { usePostHog } from '@festgrid/analytics';
import { SUPPORTED_PLATFORMS, parseSocialMediaAccountHandle } from '@festgrid/domain/subscriptions';
import { getPlatformDisplayName } from '@festgrid/domain/scraper';
import { useGetMySubscriptionsQuery, useSubscribeToAccountMutation } from '@/generated/graphql';
import { graphqlClient } from '@/lib/graphql-client';
import { useAuthSession } from '@/components/providers/auth-session-provider';
import { useQueryClient } from '@tanstack/react-query';
import { ClientError } from 'graphql-request';
import { useSubscriptionCapRefusal } from '@/features/subscriptions/use-subscription-cap-refusal';
import { SubscriptionCapNoticeConnected } from '@/features/subscriptions/SubscriptionCapNoticeConnected';
import { focusCapNotice } from '@/features/subscriptions/focus-cap-notice';

export function OnboardingSubscribeStep() {
  const t = useTranslations('OnboardingWizard');
  const posthog = usePostHog();
  const { setStepCompleted } = useWizardStep();
  const queryClient = useQueryClient();

  const { session } = useAuthSession();
  const { data: subscriptionsData, isLoading: isLoadingSubscriptions } = useGetMySubscriptionsQuery(graphqlClient, undefined, { enabled: !!session });
  const { mutateAsync: subscribeToAccount, isPending: isSaving } = useSubscribeToAccountMutation(graphqlClient);

  const [platform, setPlatform] = useState<string>(SUPPORTED_PLATFORMS[0]);
  const [handleInput, setHandleInput] = useState('');
  const { state: capState, show: showCapRefusal, clear: clearCapRefusal } = useSubscriptionCapRefusal();
  const capNoticeRef = useRef<HTMLDivElement>(null);

  const subscriptions = subscriptionsData?.mySubscriptions ?? [];
  const hasExistingSubscriptions = subscriptions.length > 0;

  useEffect(() => {
    if (hasExistingSubscriptions) {
      setStepCompleted(true);
    }
  }, [hasExistingSubscriptions, setStepCompleted]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // While the refusal stands there is no add button: Enter does not submit, it takes the user to the notice.
    // Editing the handle or the platform clears the refusal (the server re-checks anyway), which brings the button back.
    if (capState) {
      focusCapNotice(capNoticeRef.current);
      return;
    }
    const cleanHandle = parseSocialMediaAccountHandle(handleInput);
    if (!cleanHandle) {
      toast.error(t('invalidHandleError'));
      return;
    }

    try {
      const result = await subscribeToAccount({
        input: {
          platform,
          accountId: cleanHandle,
          username: cleanHandle,
          displayName: cleanHandle,
        },
      });

      await queryClient.invalidateQueries({ queryKey: ['getMySubscriptions'] });
      posthog.capture('wizard_subscribe_step_completed', { platform });
      setHandleInput('');
      setPlatform(SUPPORTED_PLATFORMS[0]);
      setStepCompleted(true);

      if (result.subscribeToAccount.alreadySubscribed) {
        toast.info(t('alreadySubscribedToast'));
      } else {
        toast.success(t('subscribeSuccessToast'));
      }
    } catch (err: any) {
      // A cap refusal is the notice, never a generic toast, and never completes the step (the wizard's Continue and Skip are untouched, FR127).
      if (showCapRefusal(err, { surface: 'onboarding_wizard', username: cleanHandle })) return;
      if (err instanceof ClientError) {
        const firstError = err.response?.errors?.[0];
        if (firstError?.extensions?.code === 'SCRAPER_CAPACITY_EXCEEDED') {
          toast.error('Apify usage is temporarily at capacity. New subscriptions are paused until the next cycle reset.');
          return;
        }
      }

      toast.error(t('subscribeErrorToast'));
    }
  };

  return (
    <div className="space-y-6">
      <BlockingLoader active={isSaving} label={t('savingLabel')} />

      {hasExistingSubscriptions && (
        <div className="space-y-2 rounded-md border bg-muted/30 p-3">
          {subscriptions.map((subscription: any) => {
            const account = subscription.account;
            const label = account?.displayName || account?.username;
            return (
              <div key={subscription.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="font-medium">{label}</span>
                <span className="text-muted-foreground">{getPlatformDisplayName(account?.platform || platform)}</span>
              </div>
            );
          })}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <label htmlFor="platform-select" className="text-sm font-medium text-gray-700 block">
            {t('platformLabel')}
          </label>
          <select
            id="platform-select"
            value={platform}
            onChange={(e) => {
              setPlatform(e.target.value);
              clearCapRefusal();
            }}
            className="flex h-10 w-full rounded-md border border-field-border bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {SUPPORTED_PLATFORMS.map((plat) => (
              <option key={plat} value={plat}>
                {getPlatformDisplayName(plat)}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <label htmlFor="account-handle-input" className="text-sm font-medium text-gray-700 block">
            {t('accountLabel')}
          </label>
          <input
            id="account-handle-input"
            type="text"
            value={handleInput}
            onChange={(e) => {
              setHandleInput(e.target.value);
              clearCapRefusal();
            }}
            placeholder={t('accountPlaceholder')}
            className="flex h-10 w-full rounded-md border border-field-border bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            required
          />
        </div>

        {capState ? (
          <div ref={capNoticeRef}>
            <SubscriptionCapNoticeConnected state={capState} variant="inline" showBlockedNote />
          </div>
        ) : (
          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={isSaving || !handleInput.trim()}
              className="inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 bg-indigo-600 text-white hover:bg-indigo-700 h-10 px-4 py-2"
            >
              {t('subscribeSubmitLabel')}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
export default OnboardingSubscribeStep;
