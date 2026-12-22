import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { splitSeconds } from './split-seconds';
import { CHECK_FAILED_WAIT_SECONDS } from './CheckFailedContent';
import en from '../../../locales/en.json';

const root = path.resolve(process.cwd(), 'src');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

// B2.8 (review round 2): a page that `/go/{id}` serves in place hydrates at the `/go/{id}` address, so it uses no router hook: next-intl's `Link`
// calls `usePathname`. These files are served there (404/503 unavailable, 429, call page, and the contents they share).
describe('pages served in place at /go/{id} use no router hook or next-intl Link', () => {
  for (const file of [
    'features/go/UnavailableContent.tsx',
    'features/go/RateLimitedContent.tsx',
    'features/go/CheckFailedContent.tsx',
    'features/go/RateLimitedCountdown.tsx',
    'app/[locale]/link-unavailable/page.tsx',
    'app/[locale]/link-rate-limited/page.tsx',
    'app/[locale]/link-call/page.tsx',
  ]) {
    it(file, () => {
      const source = read(file);
      expect(source).not.toMatch(/@\/i18n\/navigation|next\/navigation|useRouter|usePathname|useSearchParams/);
    });
  }
});

describe('the failed-check retry', () => {
  it('has its own wording (not the rate-limit wording) and a short fixed wait', () => {
    expect(CHECK_FAILED_WAIT_SECONDS).toBeGreaterThanOrEqual(5);
    expect(en.GoWarning.checkFailedUnknown).not.toBe(en.GoRateLimited.unknownWait);
    expect(en.GoWarning.checkFailedReady).not.toBe(en.GoRateLimited.ready);
    expect(read('features/go/CheckFailedContent.tsx')).toMatch(/seconds=\{CHECK_FAILED_WAIT_SECONDS\}/);
  });
  it('splitSeconds never returns NaN', () => {
    expect(splitSeconds(NaN)).toEqual({ hours: 0, minutes: 0, seconds: 0 });
  });
});
