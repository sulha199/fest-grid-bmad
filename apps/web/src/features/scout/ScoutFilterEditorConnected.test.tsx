import '@testing-library/jest-dom/vitest';
import React, { useRef, useState } from 'react';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { graphql, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ScoutFilter } from '@festgrid/shared-types';
import { EventType, withoutHeldInputValues } from '@festgrid/shared-types';
import enMessages from '../../../locales/en.json';

vi.mock('@/lib/graphql-client', async () => {
  const { GraphQLClient } = await import('graphql-request');
  return { graphqlClient: new GraphQLClient('http://localhost:4000/graphql') };
});

const analytics = vi.hoisted(() => ({ capture: vi.fn() }));
vi.mock('@festgrid/analytics', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  capturePostHogEvent: analytics.capture,
  usePostHog: () => ({ capture: analytics.capture }),
}));

const toasts = vi.hoisted(() => ({ message: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast: Object.assign((...args: unknown[]) => toasts.message(...args), { error: toasts.error, dismiss: vi.fn() }) }));

vi.mock('@festgrid/shared-types', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@festgrid/shared-types')>();
  return { ...actual, withoutHeldInputValues: vi.fn(actual.withoutHeldInputValues) };
});

vi.mock('@/lib/hooks/useViewerLocation', () => ({
  useViewerLocation: () => ({ isAvailable: true, isCapturing: false, coordinate: null, captureExplicit: vi.fn() }),
}));
vi.mock('@/components/providers/auth-session-provider', () => ({ useAuthSession: () => ({ session: { user: { id: 'user-1' } }, isLoading: false }) }));
vi.mock('@/components/providers/login-prompt-provider', () => ({ useLoginPrompt: () => ({ requestLogin: vi.fn() }) }));
vi.mock('@festgrid/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@festgrid/ui')>();
  return { ...actual, LocationPickerMapPanel: () => null };
});

import { ScoutFilterEditorConnected } from './ScoutFilterEditorConnected';

// Fictional fixtures only.
const FILTER_A: ScoutFilter = {
  id: '11111111-1111-4111-8111-111111111111',
  position: 1,
  types: ['FESTIVAL' as EventType],
  categories: [],
  keyword: 'aaa',
  time: null,
  location: null,
  notificationRequested: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};
const FILTER_B: ScoutFilter = { ...FILTER_A, id: '22222222-2222-4222-8222-222222222222', position: 2, keyword: 'bbb', types: [] };
const raw = (f: ScoutFilter) => ({
  id: f.id, position: f.position, types: f.types, categories: f.categories, keyword: f.keyword, time: f.time,
  location: f.location && f.location.kind === 'SAVED_LOCATION'
    ? { kind: 'SAVED_LOCATION', radiusMeters: f.location.radiusMeters, locationPreferenceId: f.location.locationPreferenceId, label: null, coordinates: null }
    : f.location && f.location.kind === 'CURRENT_POSITION'
      ? { kind: 'CURRENT_POSITION', radiusMeters: f.location.radiusMeters, locationPreferenceId: null, label: null, coordinates: null }
      : null,
  notificationRequested: f.notificationRequested, createdAt: f.createdAt, updatedAt: f.updatedAt,
});

type Call = { operation: string; variables: Record<string, any> };
let calls: Call[] = [];
let failWith: { code: string; extra?: Record<string, unknown> } | 'network' | null = null;
let deleteFailWith: typeof failWith = null;
let restoreFailWith: typeof failWith = null;
let deleteGate: Promise<void> | null = null;
const count = (op: string) => calls.filter((c) => c.operation === op).length;

function failure(f: NonNullable<typeof failWith>) {
  if (f === 'network') return HttpResponse.json({ errors: [{ message: 'boom keyword secret' }] });
  return HttpResponse.json({ errors: [{ message: 'refused', extensions: { code: f.code, ...f.extra } }], data: null });
}

const server = setupServer(
  graphql.query('getMyLocations', ({ variables }) => {
    calls.push({ operation: 'getMyLocations', variables });
    return HttpResponse.json({
      data: { myLocations: [{ id: 'loc-home', name: 'Home', locationDetails: { formattedAddress: 'x', placeName: null, coordinates: { lat: -6.2, lng: 106.8 } }, radius: 8000, createdAt: 'a', updatedAt: 'b' }] },
    });
  }),
  graphql.query('getMyFeatureInterests', () => HttpResponse.json({ data: { myFeatureInterests: [] } })),
  graphql.query('getMyScoutFilters', ({ variables }) => {
    calls.push({ operation: 'getMyScoutFilters', variables });
    return HttpResponse.json({ data: { myScoutFilters: { items: [raw(FILTER_A), raw(FILTER_B)], limit: 3 } } });
  }),
  graphql.mutation('createScoutFilter', ({ variables }) => {
    calls.push({ operation: 'createScoutFilter', variables });
    if (failWith) return failure(failWith);
    return HttpResponse.json({ data: { createScoutFilter: { ...raw({ ...FILTER_A, id: '33333333-3333-4333-8333-333333333333', position: 3, types: [], keyword: variables.input.keyword }) } } });
  }),
  graphql.mutation('updateScoutFilter', ({ variables }) => {
    calls.push({ operation: 'updateScoutFilter', variables });
    if (failWith) return failure(failWith);
    return HttpResponse.json({ data: { updateScoutFilter: { ...raw(FILTER_A), keyword: variables.input.keyword, time: variables.input.time } } });
  }),
  graphql.mutation('deleteScoutFilter', async ({ variables }) => {
    calls.push({ operation: 'deleteScoutFilter', variables });
    if (variables.action === 'DELETE' && deleteGate) await deleteGate;
    const f = variables.action === 'RESTORE' ? restoreFailWith : deleteFailWith;
    if (f) return failure(f);
    return HttpResponse.json({ data: { deleteScoutFilter: { filter: raw(FILTER_A), interestChange: 'UNCHANGED' } } });
  }),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
beforeEach(() => {
  calls = [];
  failWith = null;
  deleteFailWith = null;
  restoreFailWith = null;
  deleteGate = null;
  analytics.capture.mockClear();
  toasts.message.mockClear();
  toasts.error.mockClear();
});
afterEach(cleanup);

let client: QueryClient;
const onOpenChangeSpy = vi.fn();

function Harness({ filter }: { filter: ScoutFilter | null }) {
  const [open, setOpen] = useState(true);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  return (
    <>
      <h1>The list</h1>
      <button ref={openerRef} type="button" onClick={() => setOpen(true)}>
        Opener
      </button>
      <ScoutFilterEditorConnected
        open={open}
        onOpenChange={(next) => {
          onOpenChangeSpy(next);
          setOpen(next);
        }}
        filter={filter}
        filterNumber={filter ? filter.position : 3}
        restoreFocusTo={openerRef}
      />
    </>
  );
}

function renderEditor(filter: ScoutFilter | null) {
  return renderEditorWith(filter);
}

function renderEditorWith(filter: ScoutFilter | null, seed?: (c: QueryClient) => void) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  client.setQueryData(['scout-filters'], { myScoutFilters: { items: [raw(FILTER_A), raw(FILTER_B)], limit: 3 } });
  seed?.(client);
  onOpenChangeSpy.mockClear();
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={enMessages as never}>
        <Harness filter={filter} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
const cachedIds = () => (client.getQueryData(['scout-filters']) as any).myScoutFilters.items.map((i: any) => i.id);
const save = () => screen.getByRole('button', { name: 'Save filter' });
const keyword = () => screen.getByLabelText('Keyword');

describe('ScoutFilterEditorConnected: save', () => {
  it('a new filter starts empty with Save off and a calm reason; creating sends the normalized input once and writes the cache', async () => {
    const user = userEvent.setup();
    renderEditor(null);
    expect(screen.getByRole('dialog', { name: 'Filter 3' })).toBeInTheDocument();
    expect(save()).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('Fill in at least one part to save.');
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    await user.type(keyword(), '  jazz  ');
    await user.click(save());
    await waitFor(() => expect(count('createScoutFilter')).toBe(1));
    expect(calls.find((c) => c.operation === 'createScoutFilter')!.variables.input).toEqual({ types: [], categories: [], keyword: 'jazz', time: null, location: null });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Filter 3' })).toBeNull());
    expect(cachedIds()).toContain('33333333-3333-4333-8333-333333333333');
    expect(onOpenChangeSpy).toHaveBeenLastCalledWith(false);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Opener' })).toHaveFocus());
  });

  it('an unchanged edit makes no request and closes; a changed one makes exactly one', async () => {
    const user = userEvent.setup();
    renderEditor(FILTER_A);
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    await user.click(save());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(count('updateScoutFilter')).toBe(0);
    cleanup();
    calls = [];
    renderEditor(FILTER_A);
    await user.click(screen.getByRole('radio', { name: 'Today' }));
    await user.click(save());
    await waitFor(() => expect(count('updateScoutFilter')).toBe(1));
    const sent = calls.find((c) => c.operation === 'updateScoutFilter')!.variables;
    expect(sent.id).toBe(FILTER_A.id);
    expect(sent.input).toMatchObject({ keyword: 'aaa', time: 'TODAY', types: ['FESTIVAL'] });
  });

  it('does not take a re-ordered list or a touched-and-restored field for a change', async () => {
    const user = userEvent.setup();
    renderEditor({ ...FILTER_A, types: ['FESTIVAL' as EventType, 'EXHIBITION' as EventType] });
    const group = screen.getByRole('group', { name: 'Type' });
    await user.click(within(group).getByRole('button', { name: 'Festival' }));
    await user.click(within(group).getByRole('button', { name: 'Festival' }));
    await user.click(save());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(count('updateScoutFilter')).toBe(0);
  });

  it('a keyword with no letter or number keeps Save off with the reason, and sends nothing', async () => {
    const user = userEvent.setup();
    renderEditor(null);
    await user.type(keyword(), '#');
    expect(save()).toHaveAttribute('aria-disabled', 'true');
    expect(keyword()).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('The keyword needs at least one letter or number.');
    await user.click(save());
    expect(keyword()).toHaveFocus();
    expect(count('createScoutFilter')).toBe(0);
  });

  it('a too long keyword shows its issue and is not cut', async () => {
    const user = userEvent.setup();
    renderEditor(null);
    await user.click(keyword());
    await user.paste('x'.repeat(200));
    expect((keyword() as HTMLInputElement).value).toHaveLength(200);
    expect(screen.getByRole('status')).toHaveTextContent(/at most \d+ characters/);
  });

  it('BAD_USER_INPUT with issues shows them in the sheet and keeps what was entered; the next change clears them', async () => {
    const user = userEvent.setup();
    failWith = { code: 'BAD_USER_INPUT', extra: { issues: ['KEYWORD_INVALID', 'SOMETHING_NEW'] } };
    renderEditor(null);
    await user.type(keyword(), 'jazz');
    await user.click(save());
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('The keyword needs at least one letter or number.'));
    expect(keyword()).toHaveValue('jazz');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.type(keyword(), 'x');
    expect(save()).not.toHaveAttribute('aria-disabled');
  });

  it('a saved place that was deleted (null id) keeps Save off until a place is chosen again, and says so in words', async () => {
    const user = userEvent.setup();
    renderEditor({ ...FILTER_A, location: { kind: 'SAVED_LOCATION', locationPreferenceId: null, radiusMeters: 8000 } });
    expect(screen.getByRole('button', { name: /Location.*Saved place deleted/ })).toBeInTheDocument();
    expect(save()).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('The saved place of this filter was deleted. Choose another place.');
    await user.click(save());
    expect(count('updateScoutFilter')).toBe(0);
    // Choosing a place again (the saved "Home") makes it valid.
    await user.click(screen.getByRole('button', { name: /Location/ }));
    await user.click(await screen.findByRole('radio', { name: 'Home, 8 km' }));
    await user.click(screen.getByRole('button', { name: 'Use this place' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Location.*Home · 8 km/ })).toBeInTheDocument());
    expect(save()).not.toHaveAttribute('aria-disabled');
  });

  it('an id missing from the loaded saved list counts as deleted', async () => {
    renderEditor({ ...FILTER_A, location: { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-other', radiusMeters: 8000 } });
    await waitFor(() => expect(screen.getByRole('button', { name: /Location.*Saved place deleted/ })).toBeInTheDocument());
    expect(save()).toHaveAttribute('aria-disabled', 'true');
  });

  it('LOCATION_NOT_FOUND from the server shows that issue and refetches the saved places', async () => {
    const user = userEvent.setup();
    failWith = { code: 'NOT_FOUND', extra: { issues: ['LOCATION_NOT_FOUND'] } };
    renderEditor({ ...FILTER_A, location: { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-home', radiusMeters: 8000 } });
    await waitFor(() => expect(screen.getByRole('button', { name: /Location.*Home · 8 km/ })).toBeInTheDocument());
    await user.type(keyword(), 'x');
    const before = count('getMyLocations');
    await user.click(save());
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('That saved place no longer exists. Choose another place.'));
    await waitFor(() => expect(count('getMyLocations')).toBeGreaterThan(before));
  });

  it('a filter that is gone says so in the sheet and marks the list stale', async () => {
    const user = userEvent.setup();
    failWith = { code: 'NOT_FOUND' };
    renderEditor(FILTER_A);
    await user.type(keyword(), 'x');
    await user.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent('This filter no longer exists. Close this and open the list again.');
    expect(client.getQueryState(['scout-filters'])?.isInvalidated).toBe(true);
  });

  it('after a gone answer a further edit keeps the reason: the alert stays, Save keeps its description and a press moves focus to the reason', async () => {
    const user = userEvent.setup();
    failWith = { code: 'NOT_FOUND' };
    renderEditor(FILTER_A);
    await user.type(keyword(), 'x');
    await user.click(save());
    await screen.findByRole('alert');
    await user.type(keyword(), 'y');
    expect(screen.getByRole('alert')).toHaveTextContent('This filter no longer exists. Close this and open the list again.');
    expect(save()).toHaveAttribute('aria-disabled', 'true');
    expect(save()).toHaveAccessibleDescription('This filter no longer exists. Close this and open the list again.');
    await user.click(save());
    expect(screen.getByRole('alert')).toHaveFocus();
    expect(count('updateScoutFilter')).toBe(1);
  });

  it.each([['NOT_FOUND'], ['INVALID_STATE_TRANSITION']])('an update answered %s: the sheet says the filter is gone, Save is off and a second press sends nothing', async (code) => {
    const user = userEvent.setup();
    failWith = { code };
    renderEditor(FILTER_A);
    await user.type(keyword(), 'x');
    await user.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent('This filter no longer exists. Close this and open the list again.');
    expect(save()).toHaveAttribute('aria-disabled', 'true');
    expect(save()).toHaveAccessibleDescription('This filter no longer exists. Close this and open the list again.');
    expect(client.getQueryState(['scout-filters'])?.isInvalidated).toBe(true);
    await user.click(save());
    expect(count('updateScoutFilter')).toBe(1);
    // A new opening starts clean.
    await user.keyboard('{Escape}');
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    await user.click(screen.getByRole('button', { name: 'Opener' }));
    expect(save()).not.toHaveAttribute('aria-disabled');
  });

  it('a cap answer to an update is not a create refusal: no popup, the generic sentence, the entries stay', async () => {
    const user = userEvent.setup();
    failWith = { code: 'SCOUT_FILTER_CAP_REACHED', extra: { cap: 3, activeCount: 3 } };
    renderEditor(FILTER_A);
    await user.type(keyword(), 'x');
    await user.click(save());
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save the filter. Try again.');
    expect(screen.queryByRole('dialog', { name: 'More saved filters are coming soon' })).toBeNull();
    expect(keyword()).toHaveValue('aaax');
  });

  it('a saved place the cached list does not know yet is not called deleted while the list refetches', async () => {
    const user = userEvent.setup();
    const filter: ScoutFilter = { ...FILTER_A, location: { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-home', radiusMeters: 8000 } };
    renderEditorWith(filter, (c) => c.setQueryData(['getMyLocations', {}], { myLocations: [] }));
    // The stale cache says "no places"; the answer in flight has "Home".
    expect(screen.getByRole('button', { name: /Location Saved place · 8 km/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Saved place deleted/ })).toBeNull();
    expect(save()).not.toHaveAttribute('aria-disabled');
    await waitFor(() => expect(screen.getByRole('button', { name: /Location.*Home · 8 km/ })).toBeInTheDocument());
    await user.type(keyword(), 'x');
    expect(save()).not.toHaveAttribute('aria-disabled');
  });

  it('any other error is a fixed sentence, the entries stay and no keyword is in the message', async () => {
    const user = userEvent.setup();
    failWith = 'network';
    renderEditor(null);
    await user.type(keyword(), 'jazzsecret');
    await user.click(save());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not save the filter. Try again.');
    expect(alert.textContent).not.toMatch(/secret|jazz/);
    expect(keyword()).toHaveValue('jazzsecret');
    expect(save()).not.toHaveAttribute('aria-disabled');
  });

  it('each opening starts again from the filter', async () => {
    const user = userEvent.setup();
    renderEditor(null);
    await user.type(keyword(), 'draft');
    await user.keyboard('{Escape}');
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await user.click(screen.getByRole('button', { name: 'Opener' }));
    expect(keyword()).toHaveValue('');
  });

  it('options come through withoutHeldInputValues with the draft values as the keep list', () => {
    renderEditor({ ...FILTER_A, types: ['FESTIVAL' as EventType] });
    expect(withoutHeldInputValues).toHaveBeenCalledWith(Object.values(EventType), ['FESTIVAL']);
    expect(within(screen.getByRole('group', { name: 'Type' })).getByRole('button', { name: 'Festival' })).toHaveAttribute('aria-pressed', 'true');
  });

  // Story 11.40: the editor reads the same web constant, so lifting the PUBLIC_SERVICE hold offers the type here too.
  it('offers Public Service in the type group and saves it as PUBLIC_SERVICE', async () => {
    const user = userEvent.setup();
    renderEditor(null);
    const types = within(screen.getByRole('group', { name: 'Type' }));
    await user.click(types.getByRole('button', { name: 'Public Service' }));
    expect(types.getByRole('button', { name: 'Public Service' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(save());
    await waitFor(() => expect(count('createScoutFilter')).toBe(1));
    expect(calls.find((c) => c.operation === 'createScoutFilter')!.variables.input.types).toEqual(['PUBLIC_SERVICE']);
  });
});

describe('ScoutFilterEditorConnected: the cap', () => {
  it('closes the sheet, opens the coming-soon popup and gives focus back to the opener, also when the popup closes', async () => {
    const user = userEvent.setup();
    failWith = { code: 'SCOUT_FILTER_CAP_REACHED', extra: { cap: 3, activeCount: 3 } };
    renderEditor(null);
    await user.type(keyword(), 'jazz');
    await user.click(save());
    const popup = await screen.findByRole('dialog', { name: 'More saved filters are coming soon' });
    expect(popup).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Filter 3' })).toBeNull();
    expect(client.getQueryState(['scout-filters'])?.isInvalidated).toBe(true);
    expect(analytics.capture).toHaveBeenCalledWith('coming_soon_opened', { featureId: 'scout_extra_filter', surface: 'scout_filter_editor', interestScore: 1 });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('button', { name: 'Opener' })).toHaveFocus();
    expect(document.body).not.toHaveFocus();
    // The draft was dropped with the sheet.
    await user.click(screen.getByRole('button', { name: 'Opener' }));
    expect(keyword()).toHaveValue('');
  });
});

describe('ScoutFilterEditorConnected: closing', () => {
  it('an unchanged draft closes at once', async () => {
    const user = userEvent.setup();
    renderEditor(FILTER_A);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('a changed draft asks first: Keep editing returns focus into the sheet, Discard closes and drops it', async () => {
    const user = userEvent.setup();
    renderEditor(FILTER_A);
    await user.type(keyword(), 'x');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    const discard = await screen.findByRole('alertdialog', { name: 'Discard your changes?' });
    expect(document.querySelector('[data-responsive-sheet]')).not.toBeNull();
    await user.click(within(discard).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog', { name: 'Discard your changes?' })).toBeNull());
    expect(screen.getByRole('dialog', { name: 'Filter 1' }).contains(document.activeElement)).toBe(true);
    expect(onOpenChangeSpy).not.toHaveBeenCalledWith(false);
    await user.keyboard('{Escape}');
    await user.click(await screen.findByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(onOpenChangeSpy).toHaveBeenLastCalledWith(false));
    expect(count('updateScoutFilter')).toBe(0);
  });

  it('Escape closes only the top layer: the location dialog, then the sheet', async () => {
    const user = userEvent.setup();
    renderEditor(FILTER_A);
    await user.click(screen.getByRole('button', { name: /Location/ }));
    await screen.findByRole('dialog', { name: 'Choose event location' });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Choose event location' })).toBeNull());
    expect(screen.getByRole('dialog', { name: 'Filter 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Location/ })).toHaveFocus();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('three layers stack: sheet, location dialog, discard dialog; Escape takes them one at a time', async () => {
    const user = userEvent.setup();
    renderEditor(FILTER_A);
    await user.type(keyword(), 'x');
    await user.click(screen.getByRole('button', { name: /Location/ }));
    await screen.findByRole('dialog', { name: 'Choose event location' });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Choose event location' })).toBeNull());
    await user.keyboard('{Escape}');
    await screen.findByRole('alertdialog', { name: 'Discard your changes?' });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog', { name: 'Discard your changes?' })).toBeNull());
    expect(screen.getByRole('dialog', { name: 'Filter 1' })).toBeInTheDocument();
  });
});

describe('ScoutFilterEditorConnected: delete and undo', () => {
  const listIds = () => cachedIds();

  it('deletes at once, closes, shows the undo toast; undo puts the filter back in its place', async () => {
    const user = userEvent.setup();
    renderEditor(FILTER_A);
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(calls.filter((c) => c.operation === 'deleteScoutFilter').map((c) => c.variables.action)).toEqual(['DELETE']);
    expect(listIds()).toEqual([FILTER_B.id]);
    expect(toasts.message).toHaveBeenCalledTimes(1);
    const [message, options] = toasts.message.mock.calls[0];
    expect(message).toBe('Filter 1 deleted');
    expect(options.action.label).toBe('Undo');
    options.action.onClick();
    await waitFor(() => expect(calls.filter((c) => c.operation === 'deleteScoutFilter').map((c) => c.variables.action)).toEqual(['DELETE', 'RESTORE']));
    await waitFor(() => expect(listIds()).toEqual([FILTER_A.id, FILTER_B.id]));
    expect(analytics.capture).not.toHaveBeenCalled();
  });

  it('an undo refused at the cap says so and the filter stays deleted', async () => {
    const user = userEvent.setup();
    restoreFailWith = { code: 'SCOUT_FILTER_CAP_REACHED', extra: { cap: 3, activeCount: 3 } };
    renderEditor(FILTER_A);
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(toasts.message).toHaveBeenCalled());
    toasts.message.mock.calls[0][1].action.onClick();
    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith('Could not bring the filter back: you can keep 3 filters.'));
    expect(listIds()).toEqual([FILTER_B.id]);
  });

  it('another undo error is a fixed sentence', async () => {
    const user = userEvent.setup();
    restoreFailWith = 'network';
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderEditor(FILTER_A);
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(toasts.message).toHaveBeenCalled());
    toasts.message.mock.calls[0][1].action.onClick();
    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith('Could not bring the filter back. Try again.'));
    spy.mockRestore();
  });

  it('after a delete the opener row is gone: focus lands on the list heading (not on the disabled opener, never on body)', async () => {
    const user = userEvent.setup();
    renderEditor(FILTER_A);
    const opener = screen.getByRole('button', { name: 'Opener', hidden: true });
    onOpenChangeSpy.mockImplementation((next: boolean) => {
      if (!next) opener.setAttribute('disabled', ''); // the row the sheet was opened from is switched off with the filter (removing it would upset React's own cleanup)
    });
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(screen.getByRole('heading', { name: 'The list' })).toHaveFocus());
    expect(document.activeElement).not.toBe(document.body);
    onOpenChangeSpy.mockReset();
  });

  it('a delete cancels a fetch in flight before it writes the list, and marks the list stale after it', async () => {
    const user = userEvent.setup();
    renderEditor(FILTER_A);
    const order: string[] = [];
    // Only the filter list's calls: the bell entry's own cache calls are not part of this order.
    const ofList = (key: unknown) => Array.isArray(key) && key[0] === 'scout-filters';
    const cancel = vi.spyOn(client, 'cancelQueries').mockImplementation(async (filters) => {
      if (ofList(filters?.queryKey)) order.push('cancel');
    });
    const setData = vi.spyOn(client, 'setQueryData').mockImplementation(((...args: unknown[]) => {
      if (ofList(args[0])) order.push('write');
      return args[1] as never;
    }) as never);
    const invalidate = vi.spyOn(client, 'invalidateQueries').mockImplementation(async (filters) => {
      if (ofList(filters?.queryKey)) order.push('invalidate');
    });
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(order).toEqual(['cancel', 'write', 'invalidate']));
    cancel.mockRestore();
    setData.mockRestore();
    invalidate.mockRestore();
  });

  it('while a delete runs the status and the loader say "Deleting the filter...", never "Saving"', async () => {
    const user = userEvent.setup();
    let release!: () => void;
    deleteGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    renderEditor(FILTER_A);
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.getAllByText('Deleting the filter...').length).toBeGreaterThanOrEqual(2));
    expect(screen.queryByText('Saving the filter...')).toBeNull();
    // One live region only: the loader's. The editor's own status line shows the text but is not a second announcement.
    const spoken = screen
      .getAllByRole('status', { hidden: true })
      .filter((node) => node.textContent?.includes('Deleting the filter...') && !node.querySelector(':scope > [aria-hidden="true"]'));
    expect(spoken).toHaveLength(1);
    expect(spoken[0].closest('[aria-busy="true"]')).not.toBeNull();
    release();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('a delete that fails leaves the sheet open with the error', async () => {
    const user = userEvent.setup();
    deleteFailWith = 'network';
    renderEditor(FILTER_A);
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not delete the filter. Try again.');
    expect(screen.getByRole('dialog', { name: 'Filter 1' })).toBeInTheDocument();
    expect(toasts.message).not.toHaveBeenCalled();
  });

  it('a filter already gone elsewhere closes the sheet, marks the list stale and shows no undo', async () => {
    const user = userEvent.setup();
    deleteFailWith = { code: 'INVALID_STATE_TRANSITION' };
    renderEditor(FILTER_A);
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(toasts.message).not.toHaveBeenCalled();
    expect(client.getQueryState(['scout-filters'])?.isInvalidated).toBe(true);
  });
});

describe('ScoutFilterEditorConnected: the filter is frozen at open', () => {
  it('a filter prop that becomes null while open still updates the opened filter (never a new one)', async () => {
    const user = userEvent.setup();
    const view = renderEditor(FILTER_A);
    view.rerender(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={enMessages as never}>
          <Harness filter={null} />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
    await user.type(keyword(), 'x');
    await user.click(save());
    await waitFor(() => expect(count('updateScoutFilter')).toBe(1));
    expect(count('createScoutFilter')).toBe(0);
    expect(calls.find((c) => c.operation === 'updateScoutFilter')!.variables.id).toBe(FILTER_A.id);
  });

  it('a filter prop swapped to another filter while open still sends the opened id', async () => {
    const user = userEvent.setup();
    const view = renderEditor(FILTER_A);
    view.rerender(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={enMessages as never}>
          <Harness filter={FILTER_B} />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
    await user.type(keyword(), 'x');
    await user.click(save());
    await waitFor(() => expect(count('updateScoutFilter')).toBe(1));
    expect(calls.find((c) => c.operation === 'updateScoutFilter')!.variables.id).toBe(FILTER_A.id);
  });
});

describe('ScoutFilterEditorConnected: delete after the server answered', () => {
  it('a cache step that throws after the server deleted still closes the sheet with the undo toast and no error', async () => {
    const user = userEvent.setup();
    renderEditor(FILTER_A);
    vi.spyOn(client, 'cancelQueries').mockRejectedValue(new Error('cache'));
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(toasts.message).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Could not delete the filter. Try again.')).toBeNull();
  });
});

describe('ScoutFilterEditorConnected: privacy', () => {
  it('no filter content, place or id reaches analytics, storage, history or the console; the only events are the popup\'s', async () => {
    const user = userEvent.setup();
    const secret = 'zzsecretkeyword';
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const push = vi.spyOn(window.history, 'pushState');
    const replace = vi.spyOn(window.history, 'replaceState');
    const consoles = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    try {
      renderEditor(null);
      await user.type(keyword(), secret);
      await user.click(save());
      await waitFor(() => expect(count('createScoutFilter')).toBe(1));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(analytics.capture).not.toHaveBeenCalled();

      cleanup();
      failWith = { code: 'SCOUT_FILTER_CAP_REACHED', extra: { cap: 3, activeCount: 3 } };
      renderEditor(null);
      await user.type(keyword(), secret);
      await user.click(save());
      await screen.findByRole('dialog', { name: 'More saved filters are coming soon' });

      const events = analytics.capture.mock.calls.map((c) => c[0]);
      expect(events).toEqual(['coming_soon_opened']);
      for (const call of analytics.capture.mock.calls) {
        expect(Object.keys(call[1]).sort()).toEqual(['featureId', 'interestScore', 'surface']);
      }
      const everything = JSON.stringify([analytics.capture.mock.calls, setItem.mock.calls, push.mock.calls, replace.mock.calls, consoles.map((c) => c.mock.calls)]);
      expect(everything).not.toContain(secret);
      expect(everything).not.toContain(FILTER_A.id);

      // The undo and delete failure paths log nothing that holds the id.
      for (const scenario of ['restore-network', 'restore-cap', 'delete-network'] as const) {
        cleanup();
        failWith = null;
        restoreFailWith = scenario === 'restore-network' ? 'network' : scenario === 'restore-cap' ? { code: 'SCOUT_FILTER_CAP_REACHED', extra: { cap: 3, activeCount: 3 } } : null;
        deleteFailWith = scenario === 'delete-network' ? 'network' : null;
        toasts.message.mockClear();
        renderEditor(FILTER_A);
        await user.click(screen.getByRole('button', { name: 'Delete' }));
        if (scenario !== 'delete-network') {
          await waitFor(() => expect(toasts.message).toHaveBeenCalled());
          const errorsBefore = toasts.error.mock.calls.length;
          toasts.message.mock.calls[0][1].action.onClick();
          await waitFor(() => expect(toasts.error.mock.calls.length).toBeGreaterThan(errorsBefore));
        } else {
          await screen.findByRole('alert');
        }
      }
      const afterFailures = JSON.stringify(consoles.map((c) => c.mock.calls));
      expect(afterFailures).not.toContain(FILTER_A.id);
    } finally {
      setItem.mockRestore();
      push.mockRestore();
      replace.mockRestore();
      consoles.forEach((c) => c.mockRestore());
    }
  });
});
