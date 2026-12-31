import { describe, it, expect } from 'vitest';
import { resolveWizardExitPath } from './resolve-wizard-exit-path';

const wizard = { defaultExitPath: '/', moderatorExitPath: '/feed' };

describe('resolveWizardExitPath', () => {
  it('sends a moderator to the moderator exit', () => {
    expect(resolveWizardExitPath(wizard, 'moderator', null)).toBe('/feed');
  });
  it('sends any other role to the default exit', () => {
    expect(resolveWizardExitPath(wizard, 'user', null)).toBe('/');
  });
  it.each([undefined, null])('sends an unknown role (%s) to the default exit', (role) => {
    expect(resolveWizardExitPath(wizard, role, null)).toBe('/');
  });
  it('lets a safe redirect win over both', () => {
    expect(resolveWizardExitPath(wizard, 'moderator', '/favorites')).toBe('/favorites');
    expect(resolveWizardExitPath(wizard, 'user', '/favorites')).toBe('/favorites');
  });
  it('uses the default exit when the wizard has no moderator exit', () => {
    expect(resolveWizardExitPath({ defaultExitPath: '/x' }, 'moderator', null)).toBe('/x');
  });
});
