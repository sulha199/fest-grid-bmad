import '@testing-library/jest-dom/vitest'
import React from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render, screen, waitFor, fireEvent, cleanup, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeAll, afterEach, afterAll, beforeEach } from 'vitest'
import { graphql, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ScoutFilterLocation } from '@festgrid/shared-types'
import enMessages from '../../../locales/en.json'
import idMessages from '../../../locales/id.json'
import { useViewerLocationStore } from '@/lib/state/viewer-location-store'
import { DEFAULT_CENTER } from '@/features/locations/use-place-picker'

vi.mock('@/lib/graphql-client', async () => {
  const { GraphQLClient } = await import('graphql-request')
  return { graphqlClient: new GraphQLClient('http://localhost:4000/graphql') }
})

// Nothing in the dialog's tree may send an analytics event: any call to these fails the privacy test below.
const analyticsSpy = vi.hoisted(() => ({ capture: vi.fn(), usePostHog: vi.fn() }))
vi.mock('@festgrid/analytics', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  capturePostHogEvent: analyticsSpy.capture,
  usePostHog: () => {
    analyticsSpy.usePostHog()
    return { capture: analyticsSpy.capture }
  },
}))

const mockCapture = vi.fn()
let mockAvailable = true
vi.mock('@/lib/hooks/useViewerLocation', () => ({
  useViewerLocation: () => ({
    isAvailable: mockAvailable,
    isCapturing: false,
    // Mirrors the real hook: the device position lives in the store; the wrapper must never read it.
    coordinate: useViewerLocationStore.getState().coordinate,
    captureExplicit: mockCapture,
  }),
}))

let mockSession: object | null = { user: { id: 'user-1' } }
vi.mock('@/components/providers/auth-session-provider', () => ({
  useAuthSession: () => ({ session: mockSession, isLoading: false }),
}))

// The map itself needs WebGL: a stand-in with the same props.
vi.mock('@festgrid/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@festgrid/ui')>()
  return {
    ...actual,
    LocationPickerMapPanel: (props: any) => (
      <div data-testid="mock-map" data-center={JSON.stringify(props.center)} data-marker={JSON.stringify(props.marker)}>
        <button type="button" data-testid="mock-map-click" onClick={() => props.onMarkerChange({ latitude: -6.3, longitude: 106.9 })}>
          Click Map
        </button>
        <button type="button" onClick={props.onCancel}>Cancel map</button>
        <button type="button" disabled={props.isConfirmDisabled} onClick={props.onConfirm}>Confirm point</button>
      </div>
    ),
  }
})

import { ScoutLocationDialogConnected } from './ScoutLocationDialogConnected'

let requests: Array<{ operation: string; type: 'query' | 'mutation'; variables: Record<string, unknown> }> = []
let previewMode: 'ok' | 'fail' = 'ok'
let savedMode: 'ok' | 'fail' = 'ok'

const server = setupServer(
  graphql.query('getMyLocations', ({ variables }) => {
    requests.push({ operation: 'getMyLocations', type: 'query', variables })
    if (savedMode === 'fail') return HttpResponse.json({ errors: [{ message: 'nope' }] })
    return HttpResponse.json({
      data: {
        myLocations: [
          { id: 'loc-home', name: 'Home', locationDetails: { formattedAddress: 'x', placeName: null, coordinates: { lat: -6.2, lng: 106.8 } }, radius: 8000, createdAt: 'a', updatedAt: 'b' },
        ],
      },
    })
  }),
  graphql.query('addressAutocomplete', ({ variables }) => {
    requests.push({ operation: 'addressAutocomplete', type: 'query', variables })
    return HttpResponse.json({ data: { addressAutocomplete: [{ placeId: 'place-1', description: 'Example Hall, Exampletown' }] } })
  }),
  graphql.query('previewLocation', ({ variables }) => {
    requests.push({ operation: 'previewLocation', type: 'query', variables })
    if (previewMode === 'fail') return HttpResponse.json({ errors: [{ message: 'preview failed' }] })
    const lat = (variables.latitude as number | undefined) ?? -6.25
    const lng = (variables.longitude as number | undefined) ?? 106.85
    return HttpResponse.json({
      data: {
        previewLocation: {
          formattedAddress: variables.placeId ? 'Example Hall, Exampletown, Exampleland' : `Resolved Street at ${lat}, ${lng}`,
          placeName: 'Example Hall',
          coordinates: { lat, lng },
          provider: 'GEOAPIFY',
        },
      },
    })
  }),
  graphql.mutation('createUserLocation', ({ variables }) => {
    requests.push({ operation: 'createUserLocation', type: 'mutation', variables })
    return HttpResponse.json({ data: {} })
  })
)

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
beforeEach(() => {
  requests = []
  previewMode = 'ok'
  savedMode = 'ok'
  mockAvailable = true
  mockSession = { user: { id: 'user-1' } }
  mockCapture.mockResolvedValue({ latitude: -1, longitude: 1 })
  useViewerLocationStore.setState({ coordinate: null, capturedAt: null })
})
afterEach(() => {
  server.resetHandlers()
  cleanup()
  vi.clearAllMocks()
})
afterAll(() => server.close())

function Harness({ initial = null, initialOpen = true, onConfirmSpy }: { initial?: ScoutFilterLocation | null; initialOpen?: boolean; onConfirmSpy: (v: ScoutFilterLocation | null) => void }) {
  const [open, setOpen] = React.useState(initialOpen)
  const [value, setValue] = React.useState<ScoutFilterLocation | null>(initial)
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>Location row</button>
      <ScoutLocationDialogConnected
        open={open}
        onOpenChange={setOpen}
        value={value}
        onConfirm={(next) => {
          onConfirmSpy(next)
          setValue(next)
        }}
      />
    </div>
  )
}

function renderConnected(props: Partial<React.ComponentProps<typeof Harness>> = {}, locale: 'en' | 'id' = 'en') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const onConfirmSpy = vi.fn()
  const view = render(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale={locale} messages={locale === 'en' ? enMessages : idMessages}>
        <Harness onConfirmSpy={onConfirmSpy} {...props} />
      </NextIntlClientProvider>
    </QueryClientProvider>
  )
  return { onConfirmSpy, queryClient, ...view }
}

/** The queries of one operation that were ever run (an observer that is disabled leaves an idle, never-fetched entry). */
const fetchedQueries = (queryClient: QueryClient, operation: string) =>
  queryClient.getQueryCache().findAll({ queryKey: [operation] }).filter((q) => q.state.dataUpdateCount > 0 || q.state.fetchStatus !== 'idle' || q.state.status !== 'pending')

const choosePlace = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('radio', { name: /^Pick another place/ }))
}
const address = () => screen.getByPlaceholderText('Search address or place name') as HTMLInputElement
const confirm = () => screen.getByRole('button', { name: 'Use this place' })

describe('ScoutLocationDialogConnected: saved locations', () => {
  it('reads getMyLocations only while open and signed in', async () => {
    const user = userEvent.setup()
    const closed = renderConnected({ initialOpen: false })
    expect(requests).toEqual([])
    expect(fetchedQueries(closed.queryClient, 'getMyLocations')).toHaveLength(0)
    // The same page, opened: now it reads (so the closed state above proves "not while closed", not a dead mock).
    await user.click(screen.getByRole('button', { name: 'Location row' }))
    await screen.findByRole('radio', { name: 'Home, 8 km' })
    expect(requests.filter((r) => r.operation === 'getMyLocations')).toHaveLength(1)
    cleanup()

    requests = []
    mockSession = null
    const signedOut = renderConnected()
    await screen.findByRole('dialog')
    expect(screen.getAllByRole('radio')).toHaveLength(3)
    expect(requests).toEqual([])
    expect(fetchedQueries(signedOut.queryClient, 'getMyLocations')).toHaveLength(0)
  })

  it('shows a saved row with its radius and confirms it with its id', async () => {
    const user = userEvent.setup()
    const { onConfirmSpy } = renderConnected()
    await user.click(await screen.findByRole('radio', { name: 'Home, 8 km' }))
    await user.click(confirm())
    expect(onConfirmSpy).toHaveBeenCalledWith({ kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-home', radiusMeters: 8000 })
  })

  it('an error shows the alert and Reload saved places reads it again', async () => {
    const user = userEvent.setup()
    savedMode = 'fail'
    renderConnected()
    expect(await screen.findByText('Your saved places could not be loaded.')).toBeInTheDocument()
    savedMode = 'ok'
    await user.click(screen.getByRole('button', { name: 'Reload saved places' }))
    expect(await screen.findByRole('radio', { name: 'Home, 8 km' })).toBeInTheDocument()
  })
})

describe('ScoutLocationDialogConnected: another place', () => {
  it('search path: pickedPlace is empty while the address resolves, then confirms with the label of the preview', async () => {
    const user = userEvent.setup()
    const { onConfirmSpy } = renderConnected()
    await choosePlace(user)
    expect(screen.getByText('Search an address or pick a point on the map.')).toBeInTheDocument()
    fireEvent.change(address(), { target: { value: 'Exam' } })
    await user.click(await screen.findByRole('button', { name: 'Example Hall, Exampletown' }))
    await waitFor(() => expect(confirm()).toBeEnabled())
    await user.click(confirm())
    expect(onConfirmSpy).toHaveBeenCalledTimes(1)
    expect(onConfirmSpy).toHaveBeenCalledWith({
      kind: 'PICKED_PLACE',
      label: 'Example Hall, Exampletown, Exampleland',
      coordinates: { latitude: -6.25, longitude: 106.85 },
      radiusMeters: 5000,
    })
  })

  it('a failed suggestion preview gives no place, the failure text, and a disabled button', async () => {
    const user = userEvent.setup()
    previewMode = 'fail'
    const { onConfirmSpy } = renderConnected()
    await choosePlace(user)
    fireEvent.change(address(), { target: { value: 'Exam' } })
    await user.click(await screen.findByRole('button', { name: 'Example Hall, Exampletown' }))
    expect(await screen.findByText('That place could not be found. Try another, or pick it on the map.')).toBeInTheDocument()
    expect(confirm()).toBeDisabled()
    expect(onConfirmSpy).not.toHaveBeenCalled()
  })

  it('typing again drops the picked place', async () => {
    const user = userEvent.setup()
    renderConnected()
    await choosePlace(user)
    fireEvent.change(address(), { target: { value: 'Exam' } })
    await user.click(await screen.findByRole('button', { name: 'Example Hall, Exampletown' }))
    await waitFor(() => expect(confirm()).toBeEnabled())
    fireEvent.change(address(), { target: { value: 'Exampl' } })
    await waitFor(() => expect(confirm()).toBeDisabled())
  })

  it('map path: a confirmed point gives the label of the preview', async () => {
    const user = userEvent.setup()
    const { onConfirmSpy } = renderConnected()
    await choosePlace(user)
    await user.click(screen.getByRole('button', { name: 'Pick on map' }))
    await user.click(await screen.findByTestId('mock-map-click'))
    await user.click(screen.getByRole('button', { name: 'Confirm point' }))
    await waitFor(() => expect(confirm()).toBeEnabled())
    await user.click(confirm())
    expect(onConfirmSpy).toHaveBeenCalledWith({
      kind: 'PICKED_PLACE',
      label: 'Resolved Street at -6.3, 106.9',
      coordinates: { latitude: -6.3, longitude: 106.9 },
      radiusMeters: 5000,
    })
  })

  it('map path: when the preview fails the label is the coordinates', async () => {
    const user = userEvent.setup()
    previewMode = 'fail'
    const { onConfirmSpy } = renderConnected()
    await choosePlace(user)
    await user.click(screen.getByRole('button', { name: 'Pick on map' }))
    await user.click(await screen.findByTestId('mock-map-click'))
    await user.click(screen.getByRole('button', { name: 'Confirm point' }))
    await waitFor(() => expect(confirm()).toBeEnabled())
    await user.click(confirm())
    expect(onConfirmSpy).toHaveBeenCalledWith({
      kind: 'PICKED_PLACE',
      label: '-6.3000, 106.9000',
      coordinates: { latitude: -6.3, longitude: 106.9 },
      radiusMeters: 5000,
    })
  })

  it('opened on a picked place it shows its label and keeps it without a preview request', async () => {
    const user = userEvent.setup()
    const value: ScoutFilterLocation = { kind: 'PICKED_PLACE', label: 'Stored Hall', coordinates: { latitude: -6.4, longitude: 107 }, radiusMeters: 7000 }
    const { onConfirmSpy, queryClient } = renderConnected({ initial: value })
    expect(await screen.findByDisplayValue('Stored Hall')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /^Pick another place/ })).toBeChecked()
    expect(screen.getByRole('slider')).toHaveValue('7')
    // The seeded label is not a search: the real field opens no "No results found" list over it, and no autocomplete runs.
    expect(screen.queryByText('No results found')).toBeNull()
    expect(screen.queryByText('Searching...')).toBeNull()
    await user.click(confirm())
    expect(onConfirmSpy).toHaveBeenCalledWith(value)
    expect(fetchedQueries(queryClient, 'previewLocation')).toHaveLength(0)
    expect(fetchedQueries(queryClient, 'addressAutocomplete')).toHaveLength(0)
    expect(requests.filter((r) => r.operation === 'previewLocation' || r.operation === 'addressAutocomplete')).toEqual([])
  })

  it('offers no "use my current location" button anywhere, and sets no marker or centre from a held device position', async () => {
    const user = userEvent.setup()
    useViewerLocationStore.setState({ coordinate: { latitude: -7.5, longitude: 110.5 }, capturedAt: 1 })
    renderConnected()
    await choosePlace(user)
    expect(screen.queryByRole('button', { name: /current location/i })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Pick on map' }))
    const map = await screen.findByTestId('mock-map')
    expect(JSON.parse(map.getAttribute('data-marker') as string)).toBeNull()
    expect(JSON.parse(map.getAttribute('data-center') as string)).toEqual(DEFAULT_CENTER)
  })

  it('Escape in the map sheet closes only the sheet; the dialog and its draft stay and focus returns to "Pick on map"', async () => {
    const user = userEvent.setup()
    renderConnected()
    await choosePlace(user)
    fireEvent.change(address(), { target: { value: 'Exam' } })
    await user.click(await screen.findByRole('button', { name: 'Example Hall, Exampletown' }))
    await waitFor(() => expect(confirm()).toBeEnabled())
    const pickOnMap = screen.getByRole('button', { name: 'Pick on map' })
    await user.click(pickOnMap)
    expect(await screen.findByText('Select a place on the map')).toBeInTheDocument()
    // The opener is not disabled while the sheet is open: a disabled button loses focus in a browser and the sheet could not give it back.
    expect(pickOnMap).toBeEnabled()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByText('Select a place on the map')).toBeNull())
    expect(screen.getByRole('dialog', { name: 'Choose event location' })).toBeInTheDocument()
    expect(confirm()).toBeEnabled()
    await waitFor(() => expect(pickOnMap).toHaveFocus())
  })

  it('closing without confirming drops a half-picked place: the next opening starts from value', async () => {
    const user = userEvent.setup()
    const { onConfirmSpy } = renderConnected({ initialOpen: false })
    await user.click(screen.getByRole('button', { name: 'Location row' }))
    await choosePlace(user)
    fireEvent.change(address(), { target: { value: 'Exam' } })
    await user.click(await screen.findByRole('button', { name: 'Example Hall, Exampletown' }))
    await waitFor(() => expect(confirm()).toBeEnabled())
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('button', { name: 'Location row' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Location row' }))
    await screen.findByRole('dialog')
    expect(screen.getByRole('radio', { name: /^Everywhere/ })).toBeChecked()
    await choosePlace(user)
    expect(address().value).toBe('')
    expect(confirm()).toBeDisabled()
    expect(onConfirmSpy).not.toHaveBeenCalled()
  })

  it('saves nothing: no request other than a query is ever sent', async () => {
    const user = userEvent.setup()
    renderConnected()
    await choosePlace(user)
    fireEvent.change(address(), { target: { value: 'Exam' } })
    await user.click(await screen.findByRole('button', { name: 'Example Hall, Exampletown' }))
    await waitFor(() => expect(confirm()).toBeEnabled())
    await user.click(confirm())
    expect(requests.length).toBeGreaterThan(0)
    expect(requests.every((r) => r.type === 'query')).toBe(true)
    expect(requests.some((r) => r.operation === 'createUserLocation')).toBe(false)
  })
})

describe('ScoutLocationDialogConnected: device position', () => {
  it('asks the browser only when the row is chosen, once, and never at opening', async () => {
    const user = userEvent.setup()
    const { onConfirmSpy } = renderConnected({ initial: { kind: 'CURRENT_POSITION', radiusMeters: 3000 } })
    await screen.findByRole('dialog')
    expect(mockCapture).not.toHaveBeenCalled()
    await user.click(screen.getByRole('radio', { name: /^Everywhere/ }))
    await user.click(screen.getByRole('radio', { name: /^My location now/ }))
    expect(mockCapture).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(confirm()).toBeEnabled())
    await user.click(confirm())
    const result = onConfirmSpy.mock.calls[0][0]
    // back on the row the dialog opened on, with the slider untouched: the stored radius (owner, 2026-12-26)
    expect(result).toEqual({ kind: 'CURRENT_POSITION', radiusMeters: 3000 })
    expect(JSON.stringify(result)).not.toContain('-1')
  })

  it('an arrow key onto the row selects it without asking the browser; Space asks (owner, 2026-12-26)', async () => {
    const user = userEvent.setup()
    renderConnected()
    const everywhere = await screen.findByRole('radio', { name: /^Everywhere/ })
    await waitFor(() => expect(everywhere).toHaveFocus())
    await user.keyboard('{ArrowDown>}')
    await waitFor(() => expect(screen.getByRole('radio', { name: /^My location now/ })).toBeChecked())
    await user.keyboard('{/ArrowDown}')
    expect(mockCapture).not.toHaveBeenCalled()
    await user.keyboard(' ')
    expect(mockCapture).toHaveBeenCalledTimes(1)
  })

  it('shows capturing while it runs', async () => {
    const user = userEvent.setup()
    let resolve!: (c: { latitude: number; longitude: number }) => void
    mockCapture.mockReturnValue(new Promise((r) => { resolve = r }))
    renderConnected()
    await user.click(await screen.findByRole('radio', { name: /^My location now/ }))
    expect(screen.getAllByText('Finding your position...').length).toBeGreaterThan(0)
    expect(confirm()).toBeDisabled()
    resolve({ latitude: -1, longitude: 1 })
    await waitFor(() => expect(confirm()).toBeEnabled())
  })

  it('maps permission-denied to denied and any other error to unavailable; the row stays chosen', async () => {
    const user = userEvent.setup()
    mockCapture.mockRejectedValueOnce(new Error('permission-denied'))
    renderConnected()
    await user.click(await screen.findByRole('radio', { name: /^My location now/ }))
    expect(await screen.findByText(/Your position was refused/)).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /^My location now/ })).toBeChecked()
    expect(confirm()).toBeDisabled()
    mockCapture.mockRejectedValueOnce(new Error('timeout'))
    await user.click(screen.getByRole('button', { name: 'Try finding my position again' }))
    expect(await screen.findByText('Your device cannot give its position now.')).toBeInTheDocument()
    expect(mockCapture).toHaveBeenCalledTimes(2)
  })

  it('reports unavailable without asking when the device cannot give a position', async () => {
    const user = userEvent.setup()
    mockAvailable = false
    renderConnected()
    await user.click(await screen.findByRole('radio', { name: /^My location now/ }))
    expect(await screen.findByText('Your device cannot give its position now.')).toBeInTheDocument()
    expect(mockCapture).not.toHaveBeenCalled()
  })
})

describe('ScoutLocationDialogConnected: privacy and translations', () => {
  const sources = ['ScoutLocationDialogConnected.tsx', '../locations/use-place-picker.ts', '../locations/place-picker-map-sheet.tsx'].map((f) =>
    readFileSync(join(__dirname, f), 'utf8')
  )
  const dialogSource = readFileSync(join(__dirname, '../../../../../packages/ui/src/features/scout/ScoutLocationDialog.tsx'), 'utf8')

  const stripComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

  it('no file of the story imports analytics, a URL state, a router or a browser store (comments left out)', () => {
    for (const source of [...sources, dialogSource].map(stripComments)) {
      expect(source).not.toMatch(/@festgrid\/analytics|usePostHog|capturePostHogEvent|posthog/i)
      expect(source).not.toMatch(/from ["']nuqs["']|next\/navigation|useRouter/)
      expect(source).not.toMatch(/localStorage|sessionStorage/)
      expect(source).not.toMatch(/console\.(log|error|info|debug)/)
    }
  })

  it('a whole flow (search, map, device, confirm) sends no analytics, writes no storage, no URL and no console line', async () => {
    const user = userEvent.setup()
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    const push = vi.spyOn(window.history, 'pushState')
    const replace = vi.spyOn(window.history, 'replaceState')
    const consoleSpies = (['log', 'info', 'debug', 'error', 'warn'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}))
    const href = window.location.href
    const { onConfirmSpy } = renderConnected()
    await choosePlace(user)
    fireEvent.change(address(), { target: { value: 'Exam' } })
    await user.click(await screen.findByRole('button', { name: 'Example Hall, Exampletown' }))
    await waitFor(() => expect(confirm()).toBeEnabled())
    await user.click(screen.getByRole('button', { name: 'Pick on map' }))
    await user.click(await screen.findByTestId('mock-map-click'))
    await user.click(screen.getByRole('button', { name: 'Confirm point' }))
    await waitFor(() => expect(confirm()).toBeEnabled())
    await user.click(screen.getByRole('radio', { name: /^My location now/ }))
    await waitFor(() => expect(mockCapture).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(confirm()).toBeEnabled())
    await user.click(confirm())
    expect(onConfirmSpy).toHaveBeenCalledTimes(1)

    expect(analyticsSpy.capture).not.toHaveBeenCalled()
    expect(analyticsSpy.usePostHog).not.toHaveBeenCalled()
    expect(setItem).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
    expect(replace).not.toHaveBeenCalled()
    expect(window.location.href).toBe(href)
    for (const spy of consoleSpies) expect(spy.mock.calls.flat().join(' ')).not.toMatch(/Example|Resolved|-6\.|106\./)
    vi.restoreAllMocks()
  })

  it('the hook and the wrapper never put the device position anywhere but the hook of the app', () => {
    expect(sources[1]).not.toContain('useViewerLocation')
    expect(sources[0]).not.toMatch(/useViewerLocationStore|\.coordinate\b.*captureExplicit/)
  })

  it('ScoutLocation has the same keys in English and Indonesian, and every label the wrapper reads', () => {
    const en = Object.keys(enMessages.ScoutLocation).sort()
    const id = Object.keys((idMessages as typeof enMessages).ScoutLocation).sort()
    expect(id).toEqual(en)
    for (const key of sources[0].matchAll(/\bt\("(\w+)"/g)) expect(en).toContain(key[1])
  })

  it('renders in Indonesian with the numbers of the active locale', async () => {
    renderConnected({}, 'id')
    expect(await screen.findByRole('dialog', { name: 'Pilih lokasi acara' })).toBeInTheDocument()
    expect(within(screen.getByRole('dialog')).getByRole('radio', { name: /^Semua wilayah/ })).toBeInTheDocument()
    expect(await screen.findByRole('radio', { name: 'Home, 8 km' })).toBeInTheDocument()
  })
})
