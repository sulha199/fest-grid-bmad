import type { WizardDefinition } from './wizard-registry.types';

/**
 * Where a finished wizard sends the user: a safe `redirect` first; then the moderator exit, only when the role is
 * known to be `moderator`; else the default exit. An unknown role (not loaded yet, failed) gets the default exit.
 */
export function resolveWizardExitPath(
  wizard: Pick<WizardDefinition, 'defaultExitPath' | 'moderatorExitPath'>,
  role: string | null | undefined,
  safeRedirect: string | null,
): string {
  if (safeRedirect) return safeRedirect;
  if (role === 'moderator' && wizard.moderatorExitPath) return wizard.moderatorExitPath;
  return wizard.defaultExitPath;
}
