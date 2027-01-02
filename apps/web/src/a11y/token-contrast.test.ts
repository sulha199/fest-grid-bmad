/**
 * Colour-contrast ratchet for the design tokens in `src/app/globals.css` (WCAG 2.2 1.4.3 text 4.5:1, 1.4.11 interface
 * components 3:1). jsdom has no layout, so axe cannot judge contrast there; the tokens are plain HSL values, so the
 * ratios are exact and need no browser. The Playwright axe suite (`e2e/a11y.spec.ts`) covers what is actually painted.
 *
 * It is a ratchet, not a promise of compliance: pairs that fail today are listed in KNOWN_BELOW_AA with the ratio
 * measured on 27 Nov 2026. A listed pair may not get worse, and it must be removed from the list the moment it passes
 * (the test fails on a stale entry). Every other pair must meet its threshold. Changing a token is a design decision
 * (DESIGN.md), so the list records the failures instead of silently changing colours.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { contrastRatio, hslTripleToRgb, readTokens } from './contrast';

const css = readFileSync(resolve(__dirname, '../app/globals.css'), 'utf8');
const THEMES = { light: readTokens(css, ':root'), dark: readTokens(css, '.dark') } as const;

type Theme = keyof typeof THEMES;
interface Pair {
  fg: string;
  bg: string;
  /** 4.5 for text, 3 for interface components and graphics. */
  min: number;
  what: string;
  /** The pair exists in this theme only. */
  only?: Theme;
}

const TEXT = 4.5;
const UI = 3;
const PAIRS: Pair[] = [
  { fg: 'foreground', bg: 'background', min: TEXT, what: 'body text, the contact row\'s phone icon tile and the message preview box (Story 12.6 Part C); the rows, badge, chips and captions of the price section (Story 12.6 Part B)' },
  { fg: 'card-foreground', bg: 'card', min: TEXT, what: 'card text, also the side card\'s status and low-confidence lines (Story 12.5a)' },
  { fg: 'popover-foreground', bg: 'popover', min: TEXT, what: 'popover and menu text' },
  { fg: 'muted-foreground', bg: 'popover', min: TEXT, what: 'the MODERATOR tag of the Feed row in the user menu (Story 16.12); on its hover fill it is the `muted-foreground` on `muted` pair' },
  { fg: 'primary-foreground', bg: 'primary', min: TEXT, what: 'primary button text, the Directions trust line inside the phone bar primary and the modal footer primary (Story 12.5, G2 and L4)' },
  { fg: 'secondary-foreground', bg: 'secondary', min: TEXT, what: 'secondary button text' },
  { fg: 'accent-foreground', bg: 'accent', min: TEXT, what: 'accent text' },
  { fg: 'success-foreground', bg: 'success', min: TEXT, what: 'success text' },
  { fg: 'destructive-foreground', bg: 'destructive', min: TEXT, what: 'destructive button text' },
  { fg: 'muted-foreground', bg: 'muted', min: TEXT, what: 'muted text on a muted surface; the rows, badge, chips and captions of the price section (Story 12.6 Part B); the hint of an unchosen row on its hover fill in the Scout location dialog (Story 16.7)' },
  { fg: 'muted-foreground', bg: 'background', min: TEXT, what: 'muted text on the page; the status lines, the "Saved places" heading, the radius value and the optional-map sentence of the Scout location dialog body (Story 16.7)' },
  // Neobrutalist theme (2026-12-20): the yellow call-to-action, its hover, and the pastel category pills all carry ink text.
  { fg: 'brand-foreground', bg: 'brand', min: TEXT, what: 'Button default (yellow) text, the contact sheet and message preview headers, the "Main" mark and the bracket placeholders (Story 12.6 Part C); the rows, badge, chips and captions of the price section (Story 12.6 Part B)' },
  { fg: 'highlight-foreground', bg: 'highlight', min: TEXT, what: 'hover of the yellow button, star and climax pills, the hover of the list menu\'s "Segarkan" brand row (Story 15.7)' },
  { fg: 'cta-bar-foreground', bg: 'cta-bar', min: TEXT, what: 'text on the event action bar (phone, detail page, modal): the 12 px registration caption and status, the host line, the caution text and the low-confidence line (Story 12.5a)' },
  // Story 12.6 Part A: the sheet of registration options adds no new colour pair. A closed row's chip is `bg-muted text-muted-foreground`
  // (the `muted-foreground` on `muted` pair above), the chip of an open row is `bg-background` with `text-foreground` (`foreground` on
  // `background`, already listed), the caution box is `bg-pastel-amber` with `text-pastel-foreground` (the pair above), and the row's
  // action is `bg-brand` with `text-brand-foreground` (open row) or `bg-card` with `text-card-foreground` (closed row; both pairs above).
  { fg: 'muted-foreground', bg: 'card', min: TEXT, what: 'the side card\'s host line and caution text (Story 12.5a); the rows, badge, chips and captions of the price section (Story 12.6 Part B)' },
  { fg: 'pastel-foreground', bg: 'pastel-pink', min: TEXT, what: 'category pill on pink' },
  { fg: 'pastel-foreground', bg: 'pastel-violet', min: TEXT, what: 'category pill on violet' },
  { fg: 'pastel-foreground', bg: 'pastel-amber', min: TEXT, what: 'category pill on amber; the rows, badge, chips and captions of the price section (Story 12.6 Part B)' },
  { fg: 'pastel-foreground', bg: 'pastel-mint', min: TEXT, what: 'category pill on mint, the main contact row\'s icon tile and the preview\'s Open WhatsApp button (Story 12.6 Part C)' },
  { fg: 'ink', bg: 'background', min: UI, what: 'ink outline and hard shadow against the page' },
  { fg: 'ink', bg: 'card', min: UI, what: 'ink outline and hard shadow against a card or dialog' },
  { fg: 'ink', bg: 'muted', min: UI, what: 'ink outline of an ended row and its price chip on the muted surface (Story 12.6 Part B)' },
  { fg: 'accent-foreground', bg: 'accent', min: TEXT, what: 'accent hover surface text (yellow)' },
  // Story 16.8: the Scout filter editor. A chosen chip is `bg-ink text-background`; an unchosen one is `bg-card text-card-foreground`
  // (already listed) with the ink outline against the card (`ink` on `card`, listed). The Delete button is `text-destructive` on the card in
  // the light theme (the dark theme uses `dark:text-red-400`, a palette colour, not a token). The focus ring is read on the cream page
  // and on the yellow Save button. The switch pair is below (BUG-261230-6hx).
  { fg: 'background', bg: 'ink', min: TEXT, what: 'a chosen chip of the Scout filter editor (Story 16.8)' },
  { fg: 'ring', bg: 'brand', min: UI, what: 'the focus ring on the yellow Save button and sheet header (Story 16.8); dark theme: the ring token is the yellow itself, so there the ring is read through its 2 px page-coloured offset (`ring-offset-2`), the pair above', only: 'light' },
  // BUG-261230-6hx: a switch that is off is a `muted` track with an ink outline and an ink knob (`ink` on `card` and on `muted` are
  // listed above); on, it is a `primary` track with a page-colour knob.
  { fg: 'background', bg: 'primary', min: UI, what: 'the knob of a switch that is on' },
  { fg: 'primary', bg: 'muted', min: UI, what: 'the track of a switch that is on against the track of one that is off' },
  { fg: 'wizard-secondary', bg: 'background', min: TEXT, what: 'wizard secondary text' },
  { fg: 'wizard-primary', bg: 'background', min: UI, what: 'wizard primary as a UI colour' },
  { fg: 'ring', bg: 'background', min: UI, what: 'focus ring' },
  { fg: 'nav-active-indicator', bg: 'background', min: UI, what: 'active navigation indicator' },
  // WCAG 1.4.11 applies per component: the border of a text-entry control is what identifies it (3:1). `--border` (card
  // edges, dividers) and `--input` (outline buttons, which a visible label identifies) are decorative or redundant, so
  // they are not held to 3:1. Text-entry controls use `border-field-border`.
  { fg: 'field-border', bg: 'background', min: UI, what: 'text-entry control border' },
  { fg: 'field-border', bg: 'card', min: UI, what: 'text-entry control border on a card or dialog' },
  // Story 11.25 (page body): the highlight callout (title and list), the About card, the Information tiles, the source rows, the chips,
  // the schedule badges (Upcoming, Ended) and the ended notice.
  { fg: 'foreground', bg: 'muted', min: TEXT, what: 'highlight callout title, Upcoming badge and ended notice text on a muted surface (Story 11.25); the name of an unchosen row on its hover fill in the Scout location dialog (Story 16.7)' },
  { fg: 'foreground', bg: 'card', min: TEXT, what: 'tag and place chips, Information tiles, source row names, labelled follow button (Story 11.25)' },
  { fg: 'muted-foreground', bg: 'card', min: TEXT, what: 'About text, schedule details and source dates on a card (Story 11.25); the rows, badge, chips and captions of the price section (Story 12.6 Part B); the hint of an unchosen row and the footer reason of the Scout location dialog (Story 16.7)' },
  { fg: 'primary', bg: 'card', min: TEXT, what: 'source-post links as text on a card (Story 11.25)' },
  { fg: 'destructive', bg: 'card', min: TEXT, what: 'destructive text on a card or menu (light only: the dark theme uses text-red-400)', only: 'light' },
  // Story 16.7 (`ScoutLocationDialog`): the hint line of the chosen row is `brand-foreground` on the yellow fill (muted grey there is 1.5:1 in the
  // dark theme, so the dialog does not use it), its check mark is a
  // destructive icon on it, an error line is destructive text on the dialog body (`background`, light only like the pair above),
  // and "Use this place" is yellow text on ink (light) or on the dark background (`dark:bg-background`). The close button's hover
  // is `secondary-foreground` on `secondary` (a pair above), not white.
  { fg: 'destructive', bg: 'brand', min: UI, what: 'the check mark of the chosen row of the Scout location dialog (Story 16.7)' },
  { fg: 'destructive', bg: 'background', min: TEXT, what: 'error and refusal lines in the body of the Scout location dialog (Story 16.7; light only, the dark theme uses text-red-400)', only: 'light' },
  // Story 16.10 review: `destructive-text` is the error text of the Scout page and rows, both themes, on the page and on a card.
  { fg: 'destructive-text', bg: 'background', min: TEXT, what: 'error text of the Scout page and filter rows (Story 16.10)' },
  { fg: 'destructive-text', bg: 'card', min: TEXT, what: 'error text of the Scout page and filter rows on a card (Story 16.10)' },
  { fg: 'brand', bg: 'ink', min: TEXT, what: '"Use this place" of the Scout location dialog (Story 16.7)', only: 'light' },
  { fg: 'brand', bg: 'background', min: TEXT, what: '"Use this place" of the Scout location dialog in the dark theme (Story 16.7)', only: 'dark' },
];

/**
 * Pairs that fail today, with the ratio measured on 27 Nov 2026 (floor = the measured ratio, rounded to 2 places). They may
 * not get worse. Empty since the owner adopted the contrast proposal (a11y-contrast-proposal-2026-11-27.md): every token
 * pair passes. `destructive/card` is light-only because the dark `--destructive` is a button fill, not a text colour.
 */
const KNOWN_BELOW_AA: Record<string, number> = {};


const measured = (theme: Theme, p: Pair) => {
  const t = THEMES[theme];
  return contrastRatio(hslTripleToRgb(t[p.fg]), hslTripleToRgb(t[p.bg]));
};
const key = (theme: Theme, p: Pair) => `${theme} ${p.fg}/${p.bg}`;

describe('design token contrast', () => {
  for (const theme of Object.keys(THEMES) as Theme[]) {
    for (const p of PAIRS) {
      if (p.only && p.only !== theme) continue;
      const k = key(theme, p);
      if (!(k in KNOWN_BELOW_AA)) {
        it(`${k} (${p.what}) is at least ${p.min}:1`, () => {
          expect(measured(theme, p)).toBeGreaterThanOrEqual(p.min);
        });
      } else {
        it(`${k} (${p.what}) is a known failure that may not get worse, and is removed from the list once it passes`, () => {
          const ratio = measured(theme, p);
          expect(ratio, 'worse than the recorded floor').toBeGreaterThanOrEqual(KNOWN_BELOW_AA[k] - 0.01);
          expect(ratio, 'now passes: delete this entry from KNOWN_BELOW_AA').toBeLessThan(p.min);
        });
      }
    }
  }

  it('every listed known failure names a real pair', () => {
    const real = new Set((Object.keys(THEMES) as Theme[]).flatMap((th) => PAIRS.filter((p) => !p.only || p.only === th).map((p) => key(th, p))));
    for (const k of Object.keys(KNOWN_BELOW_AA)) expect(real.has(k), k).toBe(true);
  });
});

// Story 16.7 (round 2): the dark-theme error and refusal lines of the Scout location dialog are `text-red-400` (a palette value, not a
// token: the dark `--destructive` is a button fill) on the dark `background` of the dialog body.
describe('Scout location dialog error colour (Story 16.7)', () => {
  const RED_400: [number, number, number] = [248, 113, 113]; // #f87171
  it('red-400 on the dark background is at least 4.5:1', () => {
    expect(contrastRatio(RED_400, hslTripleToRgb(THEMES.dark.background))).toBeGreaterThanOrEqual(TEXT);
  });
});

// Layout fix L3 (AC 18, answer S2, approved 2026-12-16): the LIVE status line is `text-emerald-700` in light and
// `dark:text-emerald-400` in dark, on the bar's `background`. Tailwind palette values (not design tokens), so they are pinned here.
describe('live status line colours (Story 12.5, L3)', () => {
  const EMERALD_700: [number, number, number] = [4, 120, 87]; // #047857
  const EMERALD_400: [number, number, number] = [52, 211, 153]; // #34d399
  it('emerald-700 on the light background is at least 4.5:1', () => {
    expect(contrastRatio(EMERALD_700, hslTripleToRgb(THEMES.light.background))).toBeGreaterThanOrEqual(TEXT);
  });
  it('emerald-400 on the dark background is at least 4.5:1', () => {
    expect(contrastRatio(EMERALD_400, hslTripleToRgb(THEMES.dark.background))).toBeGreaterThanOrEqual(TEXT);
  });
});

// Story 11.25 (Task 10, owner decision HA, 2026-12-18): the prize icon tile of the highlight callout is the only green: `text-emerald-800` on
// `bg-emerald-100` in light, `dark:text-emerald-300` on `dark:bg-emerald-950` in dark. Palette values (not design tokens), so they are pinned
// here; an icon is a graphic part, so 3:1 is the floor (WCAG 1.4.11), and the pairs are checked at the text floor too. The neutral tiles use
// `foreground` on `background` (a pair above) and the callout rows use `foreground` and `muted-foreground` on `muted` (pairs above).
describe('highlight prize tile colours (Story 11.25, Task 10)', () => {
  const EMERALD_100: [number, number, number] = [209, 250, 229]; // #d1fae5
  const EMERALD_800: [number, number, number] = [6, 95, 70]; // #065f46
  const EMERALD_300: [number, number, number] = [110, 231, 183]; // #6ee7b7
  const EMERALD_950: [number, number, number] = [2, 44, 34]; // #022c22
  it('light: emerald-800 on emerald-100 is at least 4.5:1', () => {
    expect(contrastRatio(EMERALD_800, EMERALD_100)).toBeGreaterThanOrEqual(TEXT);
  });
  it('dark: emerald-300 on emerald-950 is at least 4.5:1', () => {
    expect(contrastRatio(EMERALD_300, EMERALD_950)).toBeGreaterThanOrEqual(TEXT);
  });
});

// Story 16.8 (round 2): the Scout filter editor's Delete button and error lines in the dark theme are `dark:text-red-400` (a palette value,
// not a token) on the dark `card` (the footer, the alert) and on the dark `background`; the Delete hover is the yellow `accent` fill with
// `accent-foreground` text in both themes (pair `accent-foreground` on `accent`, listed above), never red on yellow.
describe('Scout filter editor colours (Story 16.8)', () => {
  const RED_400: [number, number, number] = [248, 113, 113]; // #f87171
  it('dark: red-400 on the card is at least 4.5:1', () => {
    expect(contrastRatio(RED_400, hslTripleToRgb(THEMES.dark.card))).toBeGreaterThanOrEqual(TEXT);
  });
  it('light: destructive on the yellow accent is what the old hover used, and it is under 4.5:1 (so the hover uses accent-foreground)', () => {
    expect(contrastRatio(hslTripleToRgb(THEMES.light.destructive), hslTripleToRgb(THEMES.light.accent))).toBeLessThan(TEXT);
  });
  it('dark: red-400 on the yellow accent is under 4.5:1 (so the hover uses accent-foreground)', () => {
    expect(contrastRatio(RED_400, hslTripleToRgb(THEMES.dark.accent))).toBeLessThan(TEXT);
  });
  it('the disabled-looking Save is muted-foreground on muted at 4.5:1 or more, in both themes', () => {
    for (const theme of ['light', 'dark'] as const) {
      expect(contrastRatio(hslTripleToRgb(THEMES[theme]['muted-foreground']), hslTripleToRgb(THEMES[theme].muted))).toBeGreaterThanOrEqual(TEXT);
    }
  });
});
