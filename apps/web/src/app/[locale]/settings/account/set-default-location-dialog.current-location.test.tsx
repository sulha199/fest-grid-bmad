vi.mock('@/lib/graphql-client', async () => {
  const { GraphQLClient } = await import('graphql-request');
  return { graphqlClient: new GraphQLClient('http://localhost:4000/graphql') };
});

import '@testing-library/jest-dom/vitest';
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeAll, afterEach, afterAll, beforeEach } from 'vitest';
import { graphql, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import enMessages from '../../../../../locales/en.json';

const mockCaptureGeo = vi.fn();

vi.mock('@festgrid/analytics', () => ({
  usePostHog: () => ({ capture: vi.fn() }),
}));

vi.mock('@/lib/hooks/useViewerLocation', () => ({
  useViewerLocation: () => ({
    isAvailable: true,
    isCapturing: false,
    captureExplicit: mockCaptureGeo,
  }),
}));

import { SetDefaultLocationDialog } from './set-default-location-dialog';

let previewShouldFail = false;
let previewVariables: Array<Record<string, unknown>> = [];

const server = setupServer(
  graphql.query('previewLocation', ({ variables }) => {
    previewVariables.push(variables);
    if (previewShouldFail) return HttpResponse.json({ errors: [{ message: 'preview failed' }] });
    return HttpResponse.json({
      data: {
        previewLocation: {
          coordinates: { lat: -6.25, lng: 106.85 },
          formattedAddress: 'Example Avenue 7, Exampletown',
          placeName: 'Example Place',
        },
      },
    });
  })
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  previewShouldFail = false;
  previewVariables = [];
  mockCaptureGeo.mockResolvedValue({ latitude: -6.25, longitude: 106.85 });
});
afterEach(() => {
  vi.useRealTimers();
  server.resetHandlers();
  cleanup();
  vi.clearAllMocks();
});
afterAll(() => server.close());

function renderDialog(ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale="en" messages={enMessages}>
        {ui}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

describe('SetDefaultLocationDialog: "Use my current location" shows the real address (Story 16.7, commit 2)', () => {
  it('shows the address of the previewLocation answer after "Use my current location"', async () => {
    renderDialog(<SetDefaultLocationDialog accountId="acc-1" isOpen={true} onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /use my current location/i }));

    await waitFor(() => {
      expect(screen.getByPlaceholderText('Search for an address...')).toHaveValue('Example Avenue 7, Exampletown');
    });
    expect(previewVariables).toEqual([{ latitude: -6.25, longitude: 106.85 }]);
  });

  it('shows the coordinates fallback when the preview fails', async () => {
    previewShouldFail = true;
    renderDialog(<SetDefaultLocationDialog accountId="acc-1" isOpen={true} onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /use my current location/i }));

    await waitFor(() => {
      expect(screen.getByPlaceholderText('Search for an address...')).toHaveValue('Current location (-6.2500, 106.8500)');
    });
  });

  it('an edit with stored coordinates keeps its stored text until the point changes', async () => {
    renderDialog(
      <SetDefaultLocationDialog
        accountId="acc-1"
        isOpen={true}
        mode="edit"
        onClose={vi.fn()}
        initialLocation={{
          formattedAddress: 'Stored Street 1, Exampletown',
          coordinates: { latitude: -6.3, longitude: 106.9 },
        }}
      />
    );

    const input = screen.getByPlaceholderText('Search for an address...');
    // Let the 300 ms debounce and any query run on a fake clock: nothing may be requested for the stored point.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(input).toHaveValue('Stored Street 1, Exampletown');
    expect(previewVariables).toEqual([]);

    fireEvent.click(screen.getByRole('button', { name: /use my current location/i }));
    await waitFor(() => expect(input).toHaveValue('Example Avenue 7, Exampletown'));
  });
});
