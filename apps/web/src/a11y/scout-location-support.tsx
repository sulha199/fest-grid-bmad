/**
 * Shared set-up of the Scout location dialog accessibility suites (Story 16.7): the connected wrapper over a fake API.
 * Fictional data only. The vi.mock factories live in `scout-location-mocks.ts`, which imports nothing heavy: a factory
 * that imported this file (and through it the wrapper and the mocked modules) would wait on itself.
 */
import React from 'react';
import { render, type RenderResult } from '@testing-library/react';
import { graphql, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ScoutFilterLocation } from '@festgrid/shared-types';
import { scoutApi } from './scout-location-mocks';
import enMessages from '../../locales/en.json';
import { ScoutLocationDialogConnected } from '../features/scout/ScoutLocationDialogConnected';

export const scoutServer = setupServer(
  graphql.query('getMyLocations', async () => {
    if (scoutApi.saved === 'fail') return HttpResponse.json({ errors: [{ message: 'nope' }] });
    if (scoutApi.saved === 'slow') await new Promise((r) => setTimeout(r, 1200));
    return HttpResponse.json({
      data: {
        myLocations:
          scoutApi.saved === 'empty'
            ? []
            : [{ id: 'loc-home', name: 'Home', locationDetails: { formattedAddress: 'x', placeName: null, coordinates: { lat: -6.2, lng: 106.8 } }, radius: 8000, createdAt: 'a', updatedAt: 'b' }],
      },
    });
  }),
  graphql.query('addressAutocomplete', () => HttpResponse.json({ data: { addressAutocomplete: [] } })),
  graphql.query('previewLocation', () => HttpResponse.json({ data: { previewLocation: null } })),
);

export function ScoutDialogHarness({ initial = null, initialOpen = true }: { initial?: ScoutFilterLocation | null; initialOpen?: boolean }) {
  const [open, setOpen] = React.useState(initialOpen);
  const [value, setValue] = React.useState<ScoutFilterLocation | null>(initial);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>Location row</button>
      <ScoutLocationDialogConnected open={open} onOpenChange={setOpen} value={value} onConfirm={setValue} />
    </div>
  );
}

export function renderScoutDialog(props: React.ComponentProps<typeof ScoutDialogHarness> = {}): RenderResult {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <ScoutDialogHarness {...props} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
