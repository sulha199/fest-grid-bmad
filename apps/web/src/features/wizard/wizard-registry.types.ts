import React from 'react';

export interface WizardStepDefinition {
  slug: string;
  canSkipStep?: boolean;
  Component: React.ComponentType<any>;
}

export interface WizardDefinition {
  key: string;
  /** Where the wizard ends for everyone (also while the role is still unknown). */
  defaultExitPath: string;
  /** Used instead of `defaultExitPath` only when the role is known to be `moderator`. */
  moderatorExitPath?: string;
  /** The whole wizard is for moderators: its page is wrapped in `ModeratorGate`. */
  requiresModerator?: boolean;
  steps: WizardStepDefinition[];
}
