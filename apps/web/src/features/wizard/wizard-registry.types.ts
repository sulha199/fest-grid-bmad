import React from 'react';

export interface WizardStepDefinition {
  slug: string;
  canSkipStep?: boolean;
  Component: React.ComponentType<any>;
}

export interface WizardDefinition {
  key: string;
  defaultExitPath: string;
  /** The whole wizard is for moderators: its page is wrapped in `ModeratorGate`. */
  requiresModerator?: boolean;
  steps: WizardStepDefinition[];
}
