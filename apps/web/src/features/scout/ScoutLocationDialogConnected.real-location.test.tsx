// Story 16.7 (round 3): the wrapper against the REAL `useViewerLocation` (the main suite mocks it), with a stand-in for the browser's
// geolocation. It proves what the real hook does with the device position: nothing is asked while the user only arrows onto the row,
// the answer goes to the device-state store only after the user asked, and it never reaches the result of the dialog.
import '@testing-library/jest-dom/vitest'
import React from 'react'
import { render, screen, waitFor, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeAll, afterEach, afterAll, beforeEach } from 'vitest'
import { graphql, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import enMessages from '../../../locales/en.json'
import { useViewerLocationStore } from '@/lib/state/viewer-location-store'

vi.mock('@/lib/graphql-client', async () => {
  const { GraphQLClient } = await import('graphql-request')
  return { graphqlClient: new GraphQLClient('http://localhost:4000/graphql') }
})
vi.mock('@/components/providers/auth-session-provider', () => ({
  useAuthSession: () => ({ session: { user: { id: 'user-1' } }, isLoading: false }),
}))

import { ScoutLocationDialogConnected } from './ScoutLocationDialogConnected'

const server = setupServer(
  graphql.query('getMyLocations', () => HttpResponse.json({ data: { myLocations: [] } })),
  graphql.query('addressAutocomplete', () => HttpResponse.json({ data: { addressAutocomplete: [] } }))
)
const getCurrentPosition = vi.fn()

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
beforeEach(() => {
  useViewerLocationStore.setState({ coordinate: null, capturedAt: null })
  getCurrentPosition.mockImplementation((ok: (p: unknown) => void) => ok({ coords: { latitude: -7.5, longitude: 110.5 } }))
  Object.defineProperty(window.navigator, 'geolocation', { value: { getCurrentPosition }, configurable: true })
})
afterEach(() => {
  cleanup()
  getCurrentPosition.mockReset()
})
afterAll(() => server.close())

describe('ScoutLocationDialogConnected with the real useViewerLocation', () => {
  it('asks the browser only on activation, stores the answer as device state, and keeps it out of the result', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <NextIntlClientProvider locale="en" messages={enMessages}>
          <ScoutLocationDialogConnected open onOpenChange={() => {}} value={null} onConfirm={onConfirm} />
        </NextIntlClientProvider>
      </QueryClientProvider>
    )
    const everywhere = await screen.findByRole('radio', { name: /^Everywhere/ })
    await waitFor(() => expect(everywhere).toHaveFocus())
    await user.keyboard('{ArrowDown>}')
    await waitFor(() => expect(screen.getByRole('radio', { name: /^My location now/ })).toBeChecked())
    await user.keyboard('{/ArrowDown}')
    expect(getCurrentPosition).not.toHaveBeenCalled()
    expect(useViewerLocationStore.getState().coordinate).toBeNull()
    expect(screen.getByRole('button', { name: 'Use this place' })).toBeDisabled()

    await user.keyboard(' ')
    await waitFor(() => expect(getCurrentPosition).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Use this place' })).toBeEnabled())
    expect(useViewerLocationStore.getState().coordinate).toEqual({ latitude: -7.5, longitude: 110.5 })
    await user.click(screen.getByRole('button', { name: 'Use this place' }))
    const result = onConfirm.mock.calls[0][0]
    expect(Object.keys(result).sort()).toEqual(['kind', 'radiusMeters'])
    expect(JSON.stringify(result)).not.toMatch(/-7\.5|110\.5/)
  })
})
