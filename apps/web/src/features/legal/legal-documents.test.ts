// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { routing } from '@/i18n/routing';
import { loadLegalDocument, parseLegalDocument, type LegalDocumentName } from './load-legal-document';

const DOCUMENTS: LegalDocumentName[] = ['terms', 'privacy'];
/** The document's structure: every block's kind, in order. A clause dropped from one language changes it. */
const shape = (body: string) =>
  body
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => (line.startsWith('## ') ? 'heading' : line.startsWith('- ') ? 'item' : 'paragraph'));

describe('legal documents', () => {
  it.each(DOCUMENTS)('%s: every language loads, with the same date and the same headings, paragraphs and list items', async (name) => {
    const [first, ...others] = await Promise.all(routing.locales.map((locale) => loadLegalDocument(name, locale)));

    expect(first.title).not.toBe('');
    expect(shape(first.body).filter((kind) => kind === 'heading').length).toBeGreaterThan(5);
    for (const other of others) {
      expect(other.lastUpdated).toBe(first.lastUpdated);
      expect(shape(other.body)).toEqual(shape(first.body));
    }
  });

  it.each(DOCUMENTS)('%s: has no h1 of its own (the page shows the title) and no table, which the renderer does not support', async (name) => {
    for (const locale of routing.locales) {
      const { body } = await loadLegalDocument(name, locale);
      expect(body).not.toMatch(/^# /m);
      expect(body).not.toMatch(/^\|/m);
    }
  });

  it('reads the frontmatter, also with Windows line endings', () => {
    const source = '---\r\ntitle: Terms\r\nlastUpdated: 2026-12-25\r\n---\r\n\r\nBody.\r\n';
    expect(parseLegalDocument(source)).toEqual({ title: 'Terms', lastUpdated: '2026-12-25', body: 'Body.' });
  });

  it.each([
    ['no frontmatter', 'Body.'],
    ['no title', '---\nlastUpdated: 2026-12-25\n---\nBody.'],
    ['an unreadable date', '---\ntitle: Terms\nlastUpdated: 25 December\n---\nBody.'],
    ['a day that does not exist', '---\ntitle: Terms\nlastUpdated: 2026-02-30\n---\nBody.'],
  ])('refuses a document with %s', (_case, source) => {
    expect(() => parseLegalDocument(source)).toThrow(/frontmatter/);
  });
});
