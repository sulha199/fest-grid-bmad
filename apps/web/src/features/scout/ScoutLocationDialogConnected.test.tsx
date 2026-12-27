import '@testing-library/jest-dom/vitest'
import React from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render, screen, waitFor, fireEvent, cleanup, within, act } from '@testing-library/react'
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
let mockAuthLoading = false
vi.mock('@/components/providers/auth-session-provider', () => ({
  useAuthSession: () => ({ session: mockSession, isLoading: mockAuthLoading }),
}))

// The map itself needs WebGL: a stand-in with the same props.
vi.mock('@festgrid/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@festgrid/ui')>()
  return {
    ...actual,
    LocationPickerMapPanel: (props: any) => {
      // The real map reports its view once it has loaded (a mount): the sheet must not take that for the user moving the map.
      React.useEffect(() => {
        props.onViewStateChange?.({ center: props.center, zoom: props.zoom })
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [])
      return (
      <div data-testid="mock-map" data-center={JSON.stringify(props.center)} data-zoom={props.zoom} data-marker={JSON.stringify(props.marker)}>
        <input aria-label="In-sheet search" value={props.searchValue} onChange={(e) => props.onSearchInputChange(e.target.value)} />
        <ul data-testid="mock-map-suggestions">
          {props.suggestions.map((x: { placeId: string; description: string }) => <li key={x.placeId}>{x.description}</li>)}
        </ul>
        <button type="button" data-testid="mock-map-pan" onClick={() => props.onViewStateChange({ center: { latitude: -7, longitude: 108 }, zoom: 11 })}>
          Pan
        </button>
        <button type="button" data-testid="mock-map-click" onClick={() => props.onMarkerChange({ latitude: -6.3, longitude: 106.9 })}>
          Click Map
        </button>
        <button type="button" data-testid="mock-map-click-b" onClick={() => props.onMarkerChange({ latitude: -6.4, longitude: 107 })}>
          Click Map B
        </button>
        <button type="button" data-testid="mock-map-click-bad" onClick={() => props.onMarkerChange({ latitude: 0, longitude: 190 })}>
          Click outside the world
        </button>
        <button type="button" data-testid="mock-map-select" onClick={() => props.onSelectSuggestion('place-1')}>
          Select in sheet
        </button>
        <button type="button" onClick={props.onCancel}>Cancel map</button>
        <button type="button" disabled={props.isConfirmDisabled} onClick={props.onConfirm}>Confirm point</button>
      </div>
      )
    },
  }
})

import { ScoutLocationDialogConnected } from './ScoutLocationDialogConnected'

let requests: Array<{ operation: string; type: 'query' | 'mutation'; variables: Record<string, unknown> }> = []
let previewMode: 'ok' | 'fail' = 'ok'
let savedMode: 'ok' | 'fail' = 'ok'
// A held answer for a suggestion's point (a test releases it; no sleeping).
let placeGate: Promise<void> | null = null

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
  graphql.query('previewLocation', async ({ variables }) => {
    requests.push({ operation: 'previewLocation', type: 'query', variables })
    if (variables.placeId && placeGate) await placeGate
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
  placeGate = null
  mockAvailable = true
  mockSession = { user: { id: 'user-1' } }
  mockAuthLoading = false
  mockCapture.mockResolvedValue({ latitude: -1, longitude: 1 })
  useViewerLocationStore.setState({ coordinate: null, capturedAt: null })
})
afterEach(() => {
  server.resetHandlers()
  cleanup()
  vi.clearAllMocks()
  // Spies a test made (storage, history, console) are always given back, also when one of its assertions failed.
  vi.restoreAllMocks()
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

  it('a visitor with no session sends no request at all, even when typing in the open dialog or searching in the map sheet', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      mockSession = null
      const { queryClient } = renderConnected()
      fireEvent.click(await screen.findByRole('radio', { name: /^Pick another place/ }))
      fireEvent.change(address(), { target: { value: 'Example' } })
      fireEvent.click(screen.getByRole('button', { name: 'Pick on map' }))
      fireEvent.click(await screen.findByTestId('mock-map-select'))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1000)
      })
      expect(requests).toEqual([])
      expect(fetchedQueries(queryClient, 'addressAutocomplete')).toHaveLength(0)
      expect(fetchedQueries(queryClient, 'previewLocation')).toHaveLength(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('while the auth session hydrates the saved list is "loading" (no alert, no unverifiable stored place) and a search is "Searching..."', async () => {
    mockSession = null
    mockAuthLoading = true
    const { queryClient } = renderConnected({ initial: { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-home', radiusMeters: 8000 } })
    expect(await screen.findByText('Loading saved places...')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Reload saved places' })).toBeNull()
    expect(fetchedQueries(queryClient, 'getMyLocations')).toHaveLength(0)
    expect(confirm()).toBeDisabled()
    cleanup()

    // The picker keeps its "searching" state while it waits for the session, instead of a false "No results".
    renderConnected()
    fireEvent.click(await screen.findByRole('radio', { name: /^Pick another place/ }))
    fireEvent.change(address(), { target: { value: 'Example' } })
    const region = screen.getByTestId('location-suggestions').querySelector('[role="status"]') as HTMLElement
    expect(region).toHaveTextContent(/^Searching\.\.\.$/)
    await new Promise((r) => setTimeout(r, 450))
    expect(region).toHaveTextContent(/^Searching\.\.\.$/)
    expect(requests).toEqual([])
  })

  it('a stored saved place is "not verifiable", never "deleted", for a visitor with no session; no useless retry', async () => {
    mockSession = null
    const { onConfirmSpy } = renderConnected({ initial: { kind: 'SAVED_LOCATION', locationPreferenceId: 'loc-home', radiusMeters: 8000 } })
    expect(await screen.findByRole('alert')).toHaveTextContent('Your saved places could not be loaded.')
    expect(screen.queryByText('The saved place of this filter was deleted. Choose another place.')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Reload saved places' })).toBeNull()
    expect(confirm()).toBeDisabled()
    expect(screen.getByText('Your saved places must load first.')).toBeInTheDocument()
    expect(onConfirmSpy).not.toHaveBeenCalled()
  })

  it('a failed reload keeps a list that was read before; a retry shows the loading text, not the old error', async () => {
    const user = userEvent.setup()
    const { queryClient } = renderConnected()
    await screen.findByRole('radio', { name: 'Home, 8 km' })
    savedMode = 'fail'
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ['getMyLocations'] }).catch(() => {})
    })
    expect(screen.getByRole('radio', { name: 'Home, 8 km' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
    cleanup()

    // Retry with no data yet: while it runs the status is loading (text, busy button), not the stale error.
    savedMode = 'fail'
    renderConnected()
    await screen.findByText('Your saved places could not be loaded.')
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    server.use(
      graphql.query('getMyLocations', async () => {
        await gate
        return HttpResponse.json({ errors: [{ message: 'still nope' }] })
      })
    )
    await user.click(screen.getByRole('button', { name: 'Reload saved places' }))
    expect(await screen.findByText('Loading saved places...')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('button', { name: 'Reload saved places' })).toHaveAttribute('aria-busy', 'true')
    release()
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reload saved places' })).toHaveFocus()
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

  it('with no session a confirmed map point shows and confirms the coordinates label, never "resolving address..."', async () => {
    const user = userEvent.setup()
    mockSession = null
    const { onConfirmSpy } = renderConnected()
    await choosePlace(user)
    await user.click(screen.getByRole('button', { name: 'Pick on map' }))
    await user.click(await screen.findByTestId('mock-map-click'))
    await user.click(screen.getByRole('button', { name: 'Confirm point' }))
    await waitFor(() => expect(address().value).toBe('-6.3000, 106.9000'))
    expect(screen.queryByDisplayValue('resolving address...')).toBeNull()
    expect(confirm()).toBeEnabled()
    await user.click(confirm())
    expect(onConfirmSpy).toHaveBeenCalledWith({
      kind: 'PICKED_PLACE',
      label: '-6.3000, 106.9000',
      coordinates: { latitude: -6.3, longitude: 106.9 },
      radiusMeters: 5000,
    })
    expect(requests).toEqual([])
  })

  it('the address list says "Searching..." while a search is pending and "No results" only once it settled with none; with no session, neither', async () => {
    const user = userEvent.setup()
    renderConnected()
    await choosePlace(user)
    const region = () => screen.getByTestId('location-suggestions').querySelector('[role="status"]') as HTMLElement
    fireEvent.change(address(), { target: { value: 'Exam' } })
    expect(region()).toHaveTextContent(/^Searching\.\.\.$/)
    await screen.findByRole('button', { name: 'Example Hall, Exampletown' })
    expect(region()).toBeEmptyDOMElement()
    cleanup()

    mockSession = null
    renderConnected()
    await choosePlace(user)
    fireEvent.change(address(), { target: { value: 'Exam' } })
    await new Promise((r) => setTimeout(r, 450))
    expect(region()).toBeEmptyDOMElement()
    expect(screen.queryByText('No results found')).toBeNull()
  })

  it('map path: a point the validator refuses is no place: confirm stays disabled and the reason is the "nothing picked" text (review 2 patch 3)', async () => {
    const user = userEvent.setup()
    const { onConfirmSpy } = renderConnected()
    await choosePlace(user)
    await user.click(screen.getByRole('button', { name: 'Pick on map' }))
    await user.click(await screen.findByTestId('mock-map-click-bad'))
    await user.click(screen.getByRole('button', { name: 'Confirm point' }))
    await waitFor(() => expect(screen.queryByTestId('mock-map')).toBeNull())
    // The preview resolves (it is not a failed preview), yet there is no place to confirm.
    await waitFor(() => expect(address().value).toBe('Resolved Street at 0, 190'))
    expect(confirm()).toBeDisabled()
    expect(screen.getByText('Search an address or pick a point on the map.')).toBeInTheDocument()
    await user.click(confirm())
    expect(onConfirmSpy).not.toHaveBeenCalled()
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

  it('the picker wrapper and the map sheet carry ph-no-capture', async () => {
    const user = userEvent.setup()
    renderConnected()
    await choosePlace(user)
    expect(address().closest('.ph-no-capture')).not.toBeNull()
    await user.click(screen.getByRole('button', { name: 'Pick on map' }))
    const sheet = (await screen.findByText('Select a place on the map')).closest('[role="dialog"]')
    expect(sheet).toHaveClass('ph-no-capture')
    expect(screen.getByTestId('mock-map').closest('.ph-no-capture')).not.toBeNull()
  })

  it('a reopened map sheet starts with an empty in-sheet search; choosing a suggestion there leaves no stale list under the cleared input', async () => {
    const user = userEvent.setup()
    renderConnected()
    await choosePlace(user)
    await user.click(screen.getByRole('button', { name: 'Pick on map' }))
    const search = await screen.findByLabelText('In-sheet search')
    fireEvent.change(search, { target: { value: 'Exam' } })
    await waitFor(() => expect(screen.getByTestId('mock-map-suggestions')).toHaveTextContent('Example Hall, Exampletown'))
    // Choosing clears the input; the old list must go at once, not after the 300 ms debounce.
    await user.click(screen.getByTestId('mock-map-select'))
    expect(search).toHaveValue('')
    expect(screen.getByTestId('mock-map-suggestions')).toBeEmptyDOMElement()
    fireEvent.change(search, { target: { value: 'Exa' } })
    await user.click(screen.getByRole('button', { name: 'Cancel map' }))
    await waitFor(() => expect(screen.queryByTestId('mock-map')).toBeNull())
    await user.click(screen.getByRole('button', { name: 'Pick on map' }))
    expect(await screen.findByLabelText('In-sheet search')).toHaveValue('')
    expect(screen.getByTestId('mock-map-suggestions')).toBeEmptyDOMElement()
  })

  it('the map reporting its own view on mount does not stop the sheet following a suggestion that resolves after it opened', async () => {
    const user = userEvent.setup()
    let release!: () => void
    placeGate = new Promise<void>((r) => { release = r })
    renderConnected()
    await choosePlace(user)
    fireEvent.change(address(), { target: { value: 'Exam' } })
    await user.click(await screen.findByRole('button', { name: 'Example Hall, Exampletown' }))
    await user.click(screen.getByRole('button', { name: 'Pick on map' }))
    const map = await screen.findByTestId('mock-map')
    expect(JSON.parse(map.getAttribute('data-marker') as string)).toBeNull()
    release()
    await waitFor(() => expect(JSON.parse(screen.getByTestId('mock-map').getAttribute('data-marker') as string)).toEqual({ latitude: -6.25, longitude: 106.85 }))
    expect(JSON.parse(screen.getByTestId('mock-map').getAttribute('data-center') as string)).toEqual({ latitude: -6.25, longitude: 106.85 })
  })

  it('on Confirm the view the user panned to is kept, not overwritten by the marker (only the point is committed)', async () => {
    const user = userEvent.setup()
    renderConnected()
    await choosePlace(user)
    await user.click(screen.getByRole('button', { name: 'Pick on map' }))
    await user.click(await screen.findByTestId('mock-map-click'))
    await user.click(screen.getByTestId('mock-map-pan'))
    await user.click(screen.getByRole('button', { name: 'Confirm point' }))
    await waitFor(() => expect(screen.queryByTestId('mock-map')).toBeNull())
    await user.click(screen.getByRole('button', { name: 'Pick on map' }))
    const map = await screen.findByTestId('mock-map')
    expect(JSON.parse(map.getAttribute('data-marker') as string)).toEqual({ latitude: -6.3, longitude: 106.9 })
    expect(JSON.parse(map.getAttribute('data-center') as string)).toEqual({ latitude: -7, longitude: 108 })
    expect(map.getAttribute('data-zoom')).toBe('11')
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

  it('a cancelled map sheet keeps nothing of its draft: the picked place and the next opening stay on the confirmed point', async () => {
    const user = userEvent.setup()
    const { onConfirmSpy } = renderConnected()
    await choosePlace(user)
    await user.click(screen.getByRole('button', { name: 'Pick on map' }))
    await user.click(await screen.findByTestId('mock-map-click'))
    await user.click(screen.getByRole('button', { name: 'Confirm point' }))
    await waitFor(() => expect(confirm()).toBeEnabled())
    // Move the marker and cancel: nothing is committed.
    await user.click(screen.getByRole('button', { name: 'Pick on map' }))
    expect(JSON.parse((await screen.findByTestId('mock-map')).getAttribute('data-marker') as string)).toEqual({ latitude: -6.3, longitude: 106.9 })
    await user.click(screen.getByTestId('mock-map-click-b'))
    expect(JSON.parse(screen.getByTestId('mock-map').getAttribute('data-marker') as string)).toEqual({ latitude: -6.4, longitude: 107 })
    await user.click(screen.getByRole('button', { name: 'Cancel map' }))
    await waitFor(() => expect(screen.queryByTestId('mock-map')).toBeNull())
    await user.click(screen.getByRole('button', { name: 'Pick on map' }))
    expect(JSON.parse((await screen.findByTestId('mock-map')).getAttribute('data-marker') as string)).toEqual({ latitude: -6.3, longitude: 106.9 })
    // Escape drops a draft too.
    await user.click(screen.getByTestId('mock-map-click-b'))
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByTestId('mock-map')).toBeNull())
    await user.click(confirm())
    expect(onConfirmSpy).toHaveBeenCalledWith(expect.objectContaining({ kind: 'PICKED_PLACE', coordinates: { latitude: -6.3, longitude: 106.9 } }))
  })

  it('a map sheet with no confirmed point never opens on a cancelled marker', async () => {
    const user = userEvent.setup()
    renderConnected()
    await choosePlace(user)
    await user.click(screen.getByRole('button', { name: 'Pick on map' }))
    await user.click(await screen.findByTestId('mock-map-click'))
    await user.click(screen.getByRole('button', { name: 'Cancel map' }))
    await waitFor(() => expect(screen.queryByTestId('mock-map')).toBeNull())
    await user.click(screen.getByRole('button', { name: 'Pick on map' }))
    expect(JSON.parse((await screen.findByTestId('mock-map')).getAttribute('data-marker') as string)).toBeNull()
  })

  it('choosing the same in-sheet suggestion again after a failed preview asks again', async () => {
    const user = userEvent.setup()
    previewMode = 'fail'
    renderConnected()
    await choosePlace(user)
    await user.click(screen.getByRole('button', { name: 'Pick on map' }))
    const placeRequests = () => requests.filter((r) => r.operation === 'previewLocation' && r.variables.placeId === 'place-1')
    await user.click(await screen.findByTestId('mock-map-select'))
    await waitFor(() => expect(placeRequests()).toHaveLength(1))
    await user.click(screen.getByTestId('mock-map-select'))
    await waitFor(() => expect(placeRequests()).toHaveLength(2))
    // and it works once the service answers
    previewMode = 'ok'
    await user.click(screen.getByTestId('mock-map-select'))
    await waitFor(() => expect(JSON.parse(screen.getByTestId('mock-map').getAttribute('data-marker') as string)).toEqual({ latitude: -6.25, longitude: 106.85 }))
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
    expect(Object.keys(result).sort()).toEqual(['kind', 'radiusMeters'])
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
    // Not asked yet: "Use this place" waits, with its reason (owner, 2026-12-26, second review).
    expect(confirm()).toBeDisabled()
    expect(screen.getByText('Press the row, or Enter, to find your position.')).toBeInTheDocument()
    await user.keyboard(' ')
    expect(mockCapture).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(confirm()).toBeEnabled())
  })

  it('a held device position reaches neither the result nor the map: the result has only kind and radius, and the sheet opens on no marker and the default centre', async () => {
    const user = userEvent.setup()
    useViewerLocationStore.setState({ coordinate: { latitude: -7.5, longitude: 110.5 }, capturedAt: 1 })
    const { onConfirmSpy } = renderConnected()
    await user.click(await screen.findByRole('radio', { name: /^My location now/ }))
    await waitFor(() => expect(confirm()).toBeEnabled())
    await user.click(confirm())
    const result = onConfirmSpy.mock.calls[0][0]
    expect(Object.keys(result).sort()).toEqual(['kind', 'radiusMeters'])
    expect(JSON.stringify(result)).not.toMatch(/-7\.5|110\.5|-1\b/)
    await user.click(screen.getByRole('button', { name: 'Location row' }))
    await choosePlace(user)
    await user.click(screen.getByRole('button', { name: 'Pick on map' }))
    const map = await screen.findByTestId('mock-map')
    expect(JSON.parse(map.getAttribute('data-marker') as string)).toBeNull()
    expect(JSON.parse(map.getAttribute('data-center') as string)).toEqual(DEFAULT_CENTER)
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

  it('a refusal belongs to the device row: leaving it clears the status, and arrowing back shows "not asked", not the old refusal', async () => {
    const user = userEvent.setup()
    mockCapture.mockRejectedValueOnce(new Error('permission-denied'))
    renderConnected()
    await user.click(await screen.findByRole('radio', { name: /^My location now/ }))
    expect(await screen.findByText(/Your position was refused/)).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: /^Everywhere/ }))
    await waitFor(() => expect(screen.getByRole('radio', { name: /^Everywhere/ })).toHaveFocus())
    await user.keyboard('{ArrowDown>}')
    await waitFor(() => expect(screen.getByRole('radio', { name: /^My location now/ })).toBeChecked())
    await user.keyboard('{/ArrowDown}')
    expect(screen.queryByText(/Your position was refused/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Try finding my position again' })).toBeNull()
    expect(screen.getByText('Press the row, or Enter, to find your position.')).toBeInTheDocument()
    expect(mockCapture).toHaveBeenCalledTimes(1)
  })

  it('a late answer of a request is dropped once the user left the device row', async () => {
    const user = userEvent.setup()
    let reject!: (e: Error) => void
    mockCapture.mockReturnValue(new Promise((_, r) => { reject = r }))
    renderConnected()
    await user.click(await screen.findByRole('radio', { name: /^My location now/ }))
    await user.click(screen.getByRole('radio', { name: /^Everywhere/ }))
    await act(async () => reject(new Error('permission-denied')))
    // Back on the device row by an arrow key (not asked again): the dropped answer shows nowhere.
    await user.click(screen.getByRole('radio', { name: /^Everywhere/ }))
    await waitFor(() => expect(screen.getByRole('radio', { name: /^Everywhere/ })).toHaveFocus())
    await user.keyboard('{ArrowDown>}')
    await waitFor(() => expect(screen.getByRole('radio', { name: /^My location now/ })).toBeChecked())
    await user.keyboard('{/ArrowDown}')
    expect(screen.queryByText(/Your position was refused/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Try finding my position again' })).toBeNull()
  })

  it('a retry on a device that cannot answer shows its busy state first, then the answer (feedback for a screen reader)', async () => {
    const user = userEvent.setup()
    mockAvailable = false
    renderConnected()
    await user.click(await screen.findByRole('radio', { name: /^My location now/ }))
    const retry = await screen.findByRole('button', { name: 'Try finding my position again' })
    const seen: string[] = []
    const region = document.querySelector('[role="status"]') as HTMLElement
    const observer = new MutationObserver(() => seen.push(region.textContent ?? ''))
    observer.observe(region, { childList: true, subtree: true, characterData: true })
    await user.click(retry)
    await waitFor(() => expect(seen.some((t) => t.includes('Finding your position...'))).toBe(true))
    await waitFor(() => expect(region).toHaveTextContent('Your device cannot give its position now.'))
    observer.disconnect()
    expect(mockCapture).not.toHaveBeenCalled()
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
  // The privacy claim is proved by the behaviour below (spies on analytics, storage, history and console), not by scanning sources.
  const wrapperSource = readFileSync(join(__dirname, 'ScoutLocationDialogConnected.tsx'), 'utf8')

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
  })

  it('ScoutLocation has the same keys in English and Indonesian, and every label the wrapper reads', () => {
    const en = Object.keys(enMessages.ScoutLocation).sort()
    const id = Object.keys((idMessages as typeof enMessages).ScoutLocation).sort()
    expect(id).toEqual(en)
    for (const key of wrapperSource.matchAll(/\bt\("(\w+)"/g)) expect(en).toContain(key[1])
  })

  it('renders in Indonesian with the numbers of the active locale', async () => {
    renderConnected({}, 'id')
    expect(await screen.findByRole('dialog', { name: 'Pilih lokasi acara' })).toBeInTheDocument()
    expect(within(screen.getByRole('dialog')).getByRole('radio', { name: /^Semua wilayah/ })).toBeInTheDocument()
    expect(await screen.findByRole('radio', { name: 'Home, 8 km' })).toBeInTheDocument()
  })
})
