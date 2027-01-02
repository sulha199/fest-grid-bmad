import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, it, expect } from 'vitest';

// Every sign-in gate opens the shared popup (`useLoginPrompt().requestLogin`, or `useRequireSession` for a whole page). Only the signed-out
// user menu's "Log in" entry (its path is set in the AppShell of `packages/ui`) and the auth callback's error redirect go to the /login page. Any quoted `/login` path
// counts, so that `push({ pathname })`, `new URL()`, `window.location =` and a constant are seen too.
const ROOT = join(__dirname, '..', '..', '..', '..', '..');
const SOURCE_DIRS = ['apps/web/src', 'packages/ui/src'];
const ALLOWED = ['apps/web/src/app/auth/callback/route.ts', 'packages/ui/src/core/app-shell/AppShell.tsx'];
const LOGIN_PATH = /[`'"](?:\/?\$\{[^}`]*\})*\/login(?=[`'"?#])/;

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.(test|stories)\.tsx?$/.test(entry.name) ? [path] : [];
  });

describe('sign-in gates', () => {
  it('the detector sees the usual ways to navigate to the login page', () => {
    for (const code of [
      'router.push("/login")',
      "router.replace('/login?x=1')",
      '<Link href="/login">',
      'redirect(`/${locale}/login`)',
      'router.push({ pathname: "/login" })',
      'window.location = "/login"',
      'NextResponse.redirect(new URL("/login", url))',
      "const TO = '/login'",
    ]) {
      expect(LOGIN_PATH.test(code)).toBe(true);
    }
    expect(LOGIN_PATH.test("import x from '@/components/providers/login-prompt-provider'")).toBe(false);
    expect(LOGIN_PATH.test("import { LoginContent } from '@/app/[locale]/login/login-content'")).toBe(false);
  });

  it('only the navbar and the auth callback point at the /login page', () => {
    const offenders = SOURCE_DIRS.flatMap((dir) => sources(join(ROOT, dir)))
      .filter((path) => LOGIN_PATH.test(readFileSync(path, 'utf8')))
      .map((path) => relative(ROOT, path))
      .filter((path) => !ALLOWED.includes(path));
    expect(offenders).toEqual([]);
  });
});
