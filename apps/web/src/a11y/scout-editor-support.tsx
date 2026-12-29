/**
 * Shared set-up of the Scout filter editor accessibility suites in `apps/web` (Story 16.8): the connected wrapper over a fake API,
 * with the real location dialog and the real coming-soon popup. Fictional data only. The vi.mock factories live in
 * `scout-location-mocks.ts` (see the note in `scout-location-support.tsx`).
 */
import React from 'react';
import { render, type RenderResult } from '@testing-library/react';
import { graphql, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ScoutFilter } from '@festgrid/shared-types';
import enMessages from '../../locales/en.json';
import { ScoutFilterEditorConnected } from '../features/scout/ScoutFilterEditorConnected';

// `hold`: a promise the create answer waits for (a test shows the saving state, then resolves it).
export const editorApi: { cap: boolean; hold: Promise<void> | null } = { cap: false, hold: null };

export const editorServer = setupServer(
  graphql.query('getMyLocations', () =>
    HttpResponse.json({
      data: { myLocations: [{ id: 'loc-home', name: 'Home', locationDetails: { formattedAddress: 'x', placeName: null, coordinates: { lat: -6.2, lng: 106.8 } }, radius: 8000, createdAt: 'a', updatedAt: 'b' }] },
    }),
  ),
  graphql.query('addressAutocomplete', () => HttpResponse.json({ data: { addressAutocomplete: [] } })),
  graphql.query('previewLocation', () => HttpResponse.json({ data: { previewLocation: null } })),
  graphql.query('getMyFeatureInterests', () => HttpResponse.json({ data: { myFeatureInterests: [] } })),
  graphql.mutation('createScoutFilter', async () => {
    if (editorApi.hold) await editorApi.hold;
    return editorApi.cap
      ? HttpResponse.json({ errors: [{ message: 'refused', extensions: { code: 'SCOUT_FILTER_CAP_REACHED', cap: 3, activeCount: 3 } }], data: null })
      : HttpResponse.json({ errors: [{ message: 'nope' }] });
  }),
);

export const existingFilter: ScoutFilter = {
  id: '11111111-1111-4111-8111-111111111111',
  position: 1,
  types: [],
  categories: [],
  keyword: 'jazz',
  time: 'TODAY',
  location: null,
  notificationRequested: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

export function EditorPageHarness({ filter = null }: { filter?: ScoutFilter | null }) {
  const [open, setOpen] = React.useState(true);
  const openerRef = React.useRef<HTMLButtonElement | null>(null);
  return (
    <div>
      <button ref={openerRef} type="button" onClick={() => setOpen(true)}>
        Opener
      </button>
      <ScoutFilterEditorConnected open={open} onOpenChange={setOpen} filter={filter} filterNumber={1} restoreFocusTo={openerRef} />
    </div>
  );
}

export function renderEditor(props: React.ComponentProps<typeof EditorPageHarness> = {}): RenderResult {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <EditorPageHarness {...props} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
