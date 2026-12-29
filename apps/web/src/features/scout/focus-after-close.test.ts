import { afterEach, describe, expect, it } from 'vitest';
import { focusOpenerOrFallback } from './focus-after-close';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('focusOpenerOrFallback', () => {
  it('focuses the opener when it is connected and enabled', () => {
    document.body.innerHTML = '<main><h1>List</h1><button id="o">Open</button></main>';
    const opener = document.getElementById('o') as HTMLElement;
    expect(focusOpenerOrFallback(opener)).toBe(opener);
    expect(document.activeElement).toBe(opener);
  });

  it('falls back to the first heading when the opener was removed', () => {
    document.body.innerHTML = '<main><h1>List</h1><button id="o">Open</button></main>';
    const opener = document.getElementById('o') as HTMLElement;
    opener.remove();
    const result = focusOpenerOrFallback(opener);
    expect(result?.tagName).toBe('H1');
    expect(document.activeElement).toBe(result);
  });

  it('falls back when the opener is disabled or aria-disabled', () => {
    document.body.innerHTML = '<main><h1>List</h1><button id="o" disabled>Open</button><button id="a" aria-disabled="true">A</button></main>';
    expect(focusOpenerOrFallback(document.getElementById('o'))?.tagName).toBe('H1');
    expect(focusOpenerOrFallback(document.getElementById('a'))?.tagName).toBe('H1');
  });

  it('falls back to main when there is no heading, and to null on a bare document', () => {
    document.body.innerHTML = '<main id="m"></main>';
    expect(focusOpenerOrFallback(null)?.id).toBe('m');
    document.body.innerHTML = '';
    expect(focusOpenerOrFallback(undefined)).toBeNull();
  });
});
