import { WizardDefinition } from './wizard-registry.types';
import { OnboardingApiKeyStep } from '../onboarding/onboarding-api-key-step';
import { OnboardingSubscribeStep } from '../onboarding/onboarding-subscribe-step';
import { OnboardingNotificationStep } from '../onboarding/onboarding-notification-step';

export const wizardRegistry: Record<string, WizardDefinition> = {
  onboarding: {
    key: 'onboarding',
    defaultExitPath: '/',
    // Story 16.12: the Feed is for moderators only.
    moderatorExitPath: '/feed',
    // Its steps add an API key and follow accounts, both moderator-only.
    requiresModerator: true,
    steps: [
      { slug: 'api-key', canSkipStep: false, Component: OnboardingApiKeyStep },
      { slug: 'subscribe', canSkipStep: false, Component: OnboardingSubscribeStep },
      { slug: 'notifications', canSkipStep: true, Component: OnboardingNotificationStep },
    ],
  },
};
