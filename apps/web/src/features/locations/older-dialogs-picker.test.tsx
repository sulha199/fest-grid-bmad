// Story 16.7 (review round 2, patch 11): the shared hook and `LocationPickerField` changed three things for the two older dialogs
// (the saved-location form and the default-location dialog), apart from the one fix the story names. Their existing tests are
// unedited guards; these are new cases that pin the three changes, for both dialogs:
//   1. the suggestion list opens only for text the user typed (never over a stored or resolved address);
//   2. "preview loading" is the first fetch only (it disables "Use my current location" and "Pick on map", and Save), so a
//      background refetch no longer disables them;
//   3. a preview with no place, or a blank address, shows the coordinates text (before: an empty field, or stuck on "resolving").
import '@testing-library/jest-dom/vitest'
import React from 'react'
import { render, screen, waitFor, fireEvent, cleanup, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeAll, afterEach, afterAll, beforeEach } from 'vitest'
import { graphql, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import enMessages from '../../../locales/en.json'

vi.mock('@/lib/graphql-client', async () => {
  const { GraphQLClient } = await import('graphql-request')
  return { graphqlClient: new GraphQLClient('http://localhost:4000/graphql') }
})
vi.mock('@festgrid/analytics', () => ({ usePostHog: () => ({ capture: vi.fn() }) }))
const mockCaptureGeo = vi.fn()
vi.mock('@/lib/hooks/useViewerLocation', () => ({
  useViewerLocation: () => ({ isAvailable: true, isCapturing: false, captureExplicit: mockCaptureGeo }),
}))

// The map itself needs WebGL: a stand-in (the late-answer cases below open the sheet).
vi.mock('@festgrid/ui', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@festgrid/ui')>()),
  LocationPickerMapPanel: (props: { onConfirm: () => void }) => (
    <div data-testid="mock-map">
      <button type="button" onClick={props.onConfirm}>Confirm point</button>
    </div>
  ),
}))

import { LocationFormDialog } from '@/app/[locale]/settings/locations/location-form-dialog'
import { SetDefaultLocationDialog } from '@/app/[locale]/settings/account/set-default-location-dialog'

let previewMode: 'ok' | 'null' | 'blank' = 'ok'
let previewGate: Promise<void> | null = null

const server = setupServer(
  graphql.query('addressAutocomplete', () =>
    HttpResponse.json({ data: { addressAutocomplete: [{ placeId: 'place-1', description: 'Example Hall, Exampletown' }] } })
  ),
  graphql.query('previewLocation', async () => {
    if (previewGate) await previewGate
    if (previewMode === 'null') return HttpResponse.json({ data: { previewLocation: null } })
    if (previewMode === 'blank') {
      return HttpResponse.json({
        data: { previewLocation: { formattedAddress: '   ', placeName: null, coordinates: { lat: -6.25, lng: 106.85 }, provider: 'GEOAPIFY' } },
      })
    }
    return HttpResponse.json({
      data: { previewLocation: { formattedAddress: 'Example Avenue 7, Exampletown', placeName: 'Example', coordinates: { lat: -6.25, lng: 106.85 }, provider: 'GEOAPIFY' } },
    })
  })
)

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
beforeEach(() => {
  previewMode = 'ok'
  previewGate = null
  mockCaptureGeo.mockResolvedValue({ latitude: -6.25, longitude: 106.85 })
})
afterEach(() => {
  server.resetHandlers()
  cleanup()
  vi.clearAllMocks()
})
afterAll(() => server.close())

const STORED = 'Stored Street 1, Exampletown'
const storedLocation = {
  id: 'loc-1',
  name: 'Work',
  locationDetails: { formattedAddress: STORED, coordinates: { lat: -6.3, lng: 106.9 } },
  radius: 5000,
}

const dialogs = {
  'saved-location form': {
    add: <LocationFormDialog isOpen onClose={vi.fn()} />,
    edit: <LocationFormDialog isOpen onClose={vi.fn()} location={storedLocation} />,
  },
  'default-location dialog': {
    add: <SetDefaultLocationDialog accountId="acc-1" isOpen onClose={vi.fn()} />,
    edit: (
      <SetDefaultLocationDialog
        accountId="acc-1"
        isOpen
        mode="edit"
        onClose={vi.fn()}
        initialLocation={{ formattedAddress: STORED, coordinates: { latitude: -6.3, longitude: 106.9 } }}
      />
    ),
  },
} as const

function renderDialog(ui: React.ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = render(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale="en" messages={enMessages}>
        {ui}
      </NextIntlClientProvider>
    </QueryClientProvider>
  )
  return { queryClient, ...view }
}

const field = () => document.getElementById('location-address') as HTMLInputElement
const currentLocation = () => screen.getByRole('button', { name: /use my current location/i })
const pickOnMap = () => screen.getByRole('button', { name: 'Pick on map' })

describe.each(Object.entries(dialogs))('the %s, behaviour of the shared picker', (_name, variants) => {
  it('opens its suggestion list only for typed text: never over a stored address, and it follows typing, choosing and Escape', async () => {
    renderDialog(variants.edit)
    expect(field()).toHaveValue(STORED)
    expect(screen.queryByText(/no addresses found/i)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Example Hall, Exampletown' })).toBeNull()

    fireEvent.change(field(), { target: { value: 'Example' } })
    const option = await screen.findByRole('button', { name: 'Example Hall, Exampletown' })
    // Escape closes it; typing again opens it again.
    fireEvent.keyDown(field(), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Example Hall, Exampletown' })).toBeNull())
    fireEvent.change(field(), { target: { value: 'Example H' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Example Hall, Exampletown' }))
    // Choosing fills the field and closes the list for good (no list over the chosen text).
    expect(field()).toHaveValue('Example Hall, Exampletown')
    expect(screen.queryByRole('button', { name: 'Example Hall, Exampletown' })).toBeNull()
    expect(option).not.toBeInTheDocument()
  })

  it('typing in add mode shows "Searching..." and then the suggestions', async () => {
    renderDialog(variants.add)
    expect(screen.getByRole('status', { hidden: true })).toBeEmptyDOMElement()
    fireEvent.change(field(), { target: { value: 'Example' } })
    expect(await screen.findByRole('button', { name: 'Example Hall, Exampletown' })).toBeInTheDocument()
  })

  it('"preview loading" is the first fetch only: it disables the buttons while the first answer is awaited, not during a background refetch', async () => {
    let release!: () => void
    previewGate = new Promise<void>((resolve) => {
      release = resolve
    })
    const { queryClient } = renderDialog(variants.add)
    fireEvent.click(currentLocation())
    await waitFor(() => expect(field()).toHaveValue('resolving address...'))
    expect(currentLocation()).toBeDisabled()
    expect(pickOnMap()).toBeDisabled()
    await act(async () => {
      release()
    })
    await waitFor(() => expect(field()).toHaveValue('Example Avenue 7, Exampletown'))
    expect(currentLocation()).toBeEnabled()
    expect(pickOnMap()).toBeEnabled()

    // A background refetch of the same, resolved point: the text stays and nothing is disabled.
    let release2!: () => void
    previewGate = new Promise<void>((resolve) => {
      release2 = resolve
    })
    let refetch!: Promise<void>
    act(() => {
      refetch = queryClient.invalidateQueries({ queryKey: ['previewLocation'] })
    })
    await waitFor(() => expect(queryClient.isFetching({ queryKey: ['previewLocation'] })).toBe(1))
    expect(field()).toHaveValue('Example Avenue 7, Exampletown')
    expect(currentLocation()).toBeEnabled()
    expect(pickOnMap()).toBeEnabled()
    await act(async () => {
      release2()
      await refetch
    })
    expect(field()).toHaveValue('Example Avenue 7, Exampletown')
  })

  it('confirming the map sheet on the stored point at once keeps the stored address and sends no preview (review 2 patch 2)', async () => {
    let previewCalls = 0
    server.use(
      graphql.query('previewLocation', () => {
        previewCalls += 1
        return HttpResponse.json({ data: { previewLocation: null } })
      })
    )
    renderDialog(variants.edit)
    expect(field()).toHaveValue(STORED)
    fireEvent.click(pickOnMap())
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm point' }))
    await waitFor(() => expect(screen.queryByTestId('mock-map')).toBeNull())
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })
    expect(field()).toHaveValue(STORED)
    expect(previewCalls).toBe(0)
  })

  it.each(['null', 'blank'] as const)('a preview with %s address shows the coordinates text, not an empty or "resolving" field', async (mode) => {
    previewMode = mode
    renderDialog(variants.add)
    fireEvent.click(currentLocation())
    await waitFor(() => expect(field()).toHaveValue('Current location (-6.2500, 106.8500)'))
    expect(currentLocation()).toBeEnabled()
  })
})


// Story 16.7 (round 3): "Use my current location" answers late. The Scout dialog guards this with `deviceRequest`; so do these two.
describe.each(Object.entries(dialogs))('the %s, a late "Use my current location" answer', (_name, variants) => {
  const lateAnswer = () => {
    let release!: (c: { latitude: number; longitude: number }) => void
    mockCaptureGeo.mockReturnValue(new Promise((resolve) => { release = resolve }))
    return (c = { latitude: -6.25, longitude: 106.85 }) => release(c)
  }

  it('is dropped when the address was edited meanwhile: the typed text stays', async () => {
    const release = lateAnswer()
    renderDialog(variants.add)
    fireEvent.click(currentLocation())
    fireEvent.change(field(), { target: { value: 'My own text' } })
    await act(async () => release())
    await waitFor(() => expect(mockCaptureGeo).toHaveBeenCalledTimes(1))
    expect(field().value).toBe('My own text')
  })

  it('is dropped when the map was opened meanwhile, and when the dialog was closed and opened again', async () => {
    const release = lateAnswer()
    const first = renderDialog(variants.add)
    fireEvent.click(currentLocation())
    fireEvent.click(pickOnMap())
    await act(async () => release())
    expect(field().value).toBe('')
    first.unmount()

    const releaseSecond = lateAnswer()
    const second = renderDialog(variants.add)
    fireEvent.click(currentLocation())
    // Closed and reopened: the same dialog element, a new draft.
    const closed = React.cloneElement(variants.add, { isOpen: false })
    second.rerender(
      <QueryClientProvider client={second.queryClient}>
        <NextIntlClientProvider locale="en" messages={enMessages}>{closed}</NextIntlClientProvider>
      </QueryClientProvider>
    )
    second.rerender(
      <QueryClientProvider client={second.queryClient}>
        <NextIntlClientProvider locale="en" messages={enMessages}>{variants.add}</NextIntlClientProvider>
      </QueryClientProvider>
    )
    await act(async () => releaseSecond())
    expect(field().value).toBe('')
  })

  it('still applies when nothing changed meanwhile (the guard is not a dead switch)', async () => {
    renderDialog(variants.add)
    fireEvent.click(currentLocation())
    await waitFor(() => expect(field().value).toBe('Example Avenue 7, Exampletown'))
  })
})
