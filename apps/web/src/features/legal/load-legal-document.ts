import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { routing } from '@/i18n/routing';

/**
 * The Terms of Service and the Privacy Policy, one Markdown file per document and language in `apps/web/content/legal/`.
 * When they must be updated: the repository root `CLAUDE.md`, "Legal Documents Upkeep".
 */
export type LegalDocumentName = 'terms' | 'privacy';
export type LegalLocale = (typeof routing.locales)[number];

export interface LegalDocument {
  title: string;
  /** `YYYY-MM-DD`. */
  lastUpdated: string;
  /** Markdown without an `h1`: the page shows `title` as its heading. */
  body: string;
}

const FRONTMATTER = /^---\n([\s\S]*?)\n---\n/;

/** `YYYY-MM-DD` of a day that exists: `2026-02-30` would otherwise be shown as 2 March. */
function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export function parseLegalDocument(source: string): LegalDocument {
  const text = source.replace(/\r\n/g, '\n');
  const match = FRONTMATTER.exec(text);
  const field = (name: string) => match && new RegExp(`^${name}:(.*)$`, 'm').exec(match[1])?.[1].trim();
  const title = field('title');
  const lastUpdated = field('lastUpdated');
  if (!match || !title || !lastUpdated || !isCalendarDate(lastUpdated)) {
    throw new Error('A legal document needs a frontmatter block with `title` and `lastUpdated: YYYY-MM-DD`.');
  }
  return { title, lastUpdated, body: text.slice(match[0].length).trim() };
}

/** `next build` and Vitest both run from `apps/web`. The pages are static, so the files are read at build time. */
export async function loadLegalDocument(name: LegalDocumentName, locale: LegalLocale): Promise<LegalDocument> {
  return parseLegalDocument(await readFile(path.join(process.cwd(), 'content', 'legal', `${name}.${locale}.md`), 'utf8'));
}
