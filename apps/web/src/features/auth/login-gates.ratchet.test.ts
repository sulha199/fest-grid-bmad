import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, it, expect } from 'vitest';

// Every sign-in gate opens the shared popup (`useLoginPrompt().requestLogin`, or `useRequireSession` for a whole page). Only the navbar's
// Login item (`packages/ui` AppShell) and the auth callback's error redirect go to the /login page.
const SRC = join(__dirname, '..', '..');
const ALLOWED = ['app/auth/callback/route.ts'];
const NAVIGATION = /(?:\b(?:push|replace|redirect|assign)\(\s*|\bhref\s*[=:]\s*\{?\s*)[`'"][^`'"]*\/login(?![\w-])/;

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });

describe('sign-in gates', () => {
  it('the detector sees the usual ways to navigate to the login page', () => {
    for (const code of ['router.push("/login")', "router.replace('/login?x=1')", '<Link href="/login">', 'redirect(`/${locale}/login`)']) {
      expect(NAVIGATION.test(code)).toBe(true);
    }
    expect(NAVIGATION.test("import x from '@/components/providers/login-prompt-provider'")).toBe(false);
  });

  it('no file of apps/web sends a visitor to the /login page', () => {
    const offenders = sources(SRC)
      .filter((path) => NAVIGATION.test(readFileSync(path, 'utf8')))
      .map((path) => relative(SRC, path))
      .filter((path) => !ALLOWED.includes(path));
    expect(offenders).toEqual([]);
  });
});
