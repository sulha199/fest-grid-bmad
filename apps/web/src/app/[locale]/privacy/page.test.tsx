import { cleanup, render, screen, within } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../../locales/en.json';
import id from '../../../../locales/id.json';

const messages = { en, id } as unknown as Record<string, Record<string, Record<string, string>>>;

vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
  getTranslations: async ({ locale, namespace }: { locale: string; namespace: string }) => (key: string, values?: Record<string, string>) =>
    Object.entries(values ?? {}).reduce((text, [name, value]) => text.replace(`{${name}}`, value), messages[locale][namespace][key]),
}));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import PrivacyPage, { generateMetadata } from './page';

describe('privacy page', () => {
  afterEach(cleanup);

  const params = (locale: string) => ({ params: Promise.resolve({ locale }) });

  it('renders the Indonesian policy: one h1, the date in Indonesian, sections and a link to the terms', async () => {
    render(await PrivacyPage(params('id')));

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Kebijakan Privasi' })).toBeInTheDocument();
    expect(screen.getByText(/^Terakhir diperbarui: 26 Desember 2026$/)).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThan(5);
    expect(screen.getByRole('link', { name: 'Syarat Layanan' })).toHaveAttribute('href', '/terms');
    // The only channel for access, deletion and removal requests is clickable.
    expect(screen.getAllByRole('link', { name: 'festdailyapps@gmail.com' })[0]).toHaveAttribute('href', 'mailto:festdailyapps@gmail.com');
    expect(within(document.body).getAllByRole('list').length).toBeGreaterThan(0);
  });

  it('renders the English policy with its own metadata', async () => {
    render(await PrivacyPage(params('en')));

    expect(screen.getByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeInTheDocument();
    expect(screen.getByText(/^Last updated: December 26, 2026$/)).toBeInTheDocument();
    await expect(generateMetadata(params('en'))).resolves.toMatchObject({ title: en.Metadata.privacyTitle });
  });
});
