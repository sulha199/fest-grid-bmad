import { describe, expect, it } from 'vitest';
import en from '../../../locales/en.json';
import id from '../../../locales/id.json';

// Review round 2: implementation text says FestDaily (`project-context.md`), never the code name FestGrid.
describe('visitor copy of the contact and /go/ pages uses the product name FestDaily', () => {
  for (const [name, messages] of [['en', en], ['id', id]] as const) {
    for (const namespace of ['RegistrationContact', 'GoUnavailable', 'GoRateLimited', 'GoCall', 'GoWarning'] as const) {
      it(`${name}: ${namespace} never says FestGrid`, () => {
        expect(JSON.stringify((messages as Record<string, unknown>)[namespace])).not.toMatch(/FestGrid/);
      });
    }
  }

  it('the warning body still never says a listed site is safe, and names the product', () => {
    for (const messages of [en, id]) {
      expect(messages.GoWarning.body).toContain('FestDaily');
      expect(messages.GoWarning.body).not.toMatch(/\b(safe|aman)\b/i);
    }
  });
});
