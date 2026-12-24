import React from 'react';
import { render, type RenderResult } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MESSAGES } from './link-blocks-mock-state';
import { LinkBlocksContent } from '../app/[locale]/moderator/tools/link-blocks-content';

/**
 * Story 12.4a (Task 6): the "Link blocks" tab of Moderator Tools rendered with the REAL EN and ID messages and fixed data, for the three
 * accessibility suites (axe, keyboard, screen reader). The suites that import this file mock the tab's hooks, the moderator guard, analytics,
 * toasts and `useMeQuery` with the helpers below. Fictional fixtures only (`blocked.example`, made-up uuids).
 */

export * from './link-blocks-mock-state';

export function renderLinkBlocks(locale: 'en' | 'id'): RenderResult {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]}>
        <LinkBlocksContent />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
