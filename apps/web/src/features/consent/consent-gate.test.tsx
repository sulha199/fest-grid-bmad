import '@testing-library/jest-dom/vitest'
import React from 'react'
import { render, screen, waitFor, cleanup, act, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeAll, afterEach, afterAll, beforeEach } from 'vitest'
import { graphql, HttpResponse, delay } from 'msw'
import { setupServer } from 'msw/node'
import { NextIntlClientProvider } from 'next-intl'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import enMessages from '../../../locales/en.json'
import idMessages from '../../../locales/id.json'
import { ConsentGate } from './consent-gate'
import { CONSENT_STATUS_QUERY_KEY } from './use-consent-status'
import { useConsentGateStore, waitUntilConsentSettled } from '@/lib/state/consent-gate-store'
import { useDiscoveryListStore } from '@/lib/state/discovery-list-store'
import { DiscoveryList, DiscoverySource } from '@/generated/graphql'

// Story 17.1a (AC 1 to 9, 11): the gate and the consent screen, against a mocked API (msw), as the neighbouring settings tests do.
let mockSession: { user: { id: string } } | null = { user: { id: 'user-1' } }
let mockPathname = '/'
const signOut = vi.hoisted(() => vi.fn())
const resetControl = vi.hoisted(() => ({ throws: false }))
vi.mock('@/features/discovery/reset-discovery-client-state', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/discovery/reset-discovery-client-state')>()
  return {
    ...actual,
    resetDiscoveryClientState: (...args: Parameters<typeof actual.resetDiscoveryClientState>) => {
      if (resetControl.throws) throw new Error('reset failed')
      return actual.resetDiscoveryClientState(...args)
    },
  }
})
vi.mock('@/components/providers/auth-session-provider', () => ({
  useAuthSession: () => ({ session: mockSession, isLoading: false }),
}))
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => mockPathname,
  Link: ({ children, href, ...rest }: any) => <a href={href} {...rest}>{children}</a>,
}))
vi.mock('@/lib/supabase/client', () => ({ getSupabaseBrowserClient: () => ({ auth: { signOut } }) }))
vi.mock('@/lib/graphql-client', async () => {
  const { GraphQLClient } = await import('graphql-request')
  return { graphqlClient: new GraphQLClient('http://localhost:4000/graphql') }
})

const api = {
  status: { legalVersion: 7, termsAccepted: false, personalizationConsented: false } as { legalVersion: number; termsAccepted: boolean; personalizationConsented: boolean },
  statusFails: false,
  statusDelayMs: 0,
  available: true,
  acceptError: null as null | 'LEGAL_VERSION_MISMATCH' | 'CONSENT_REQUIRED' | 'OTHER',
  acceptDelayMs: 0,
  settingsDelayMs: 0,
  /** What the accept answer says: false answers `termsAccepted: false` (the version moved on again). */
  acceptAnswersAccepted: true,
}
const acceptInputs: any[] = []
const statusCalls: string[] = []
const settingsCalls: string[] = []

const server = setupServer(
  graphql.query('getMyConsentStatus', async () => {
    statusCalls.push('status')
    if (api.statusDelayMs) await delay(api.statusDelayMs)
    if (api.statusFails) return HttpResponse.json({ errors: [{ message: 'boom' }] })
    return HttpResponse.json({ data: { myConsentStatus: api.status } })
  }),
  graphql.query('getMySettings', async () => {
    settingsCalls.push('settings')
    if (api.settingsDelayMs) await delay(api.settingsDelayMs)
    return HttpResponse.json({
      data: {
        mySettings: {
          id: 's1', hidePastEventsAfterDays: 7, pushNotificationsEnabled: true, keepViewHistory: true,
          personalizationEnabled: false, personalizationAvailable: api.available, createdAt: '2026-08-01', updatedAt: '2026-08-01',
        },
      },
    })
  }),
  graphql.mutation('acceptConsent', async ({ variables }) => {
    acceptInputs.push(variables.input)
    if (api.acceptDelayMs) await delay(api.acceptDelayMs)
    if (api.acceptError === 'OTHER') return HttpResponse.json({ errors: [{ message: 'boom' }] })
    if (api.acceptError) return HttpResponse.json({ errors: [{ message: 'no', extensions: { code: api.acceptError } }] })
    if (!api.acceptAnswersAccepted) return HttpResponse.json({ data: { acceptConsent: { ...api.status, legalVersion: api.status.legalVersion + 1, termsAccepted: false } } })
    api.status = { ...api.status, termsAccepted: true, personalizationConsented: variables.input.personalization === true || api.status.personalizationConsented }
    return HttpResponse.json({ data: { acceptConsent: api.status } })
  }),
)

beforeAll(() => server.listen())
beforeEach(() => {
  useConsentGateStore.getState().reset()
  useDiscoveryListStore.getState().clear()
})
afterEach(() => {
  server.resetHandlers()
  cleanup()
  acceptInputs.length = 0
  statusCalls.length = 0
  settingsCalls.length = 0
  mockSession = { user: { id: 'user-1' } }
  mockPathname = '/'
  signOut.mockReset()
  resetControl.throws = false
  Object.assign(api, {
    status: { legalVersion: 7, termsAccepted: false, personalizationConsented: false },
    statusFails: false, statusDelayMs: 0, available: true, acceptError: null, acceptDelayMs: 0, settingsDelayMs: 0, acceptAnswersAccepted: true,
  })
})
afterAll(() => server.close())

let queryClient: QueryClient
function tree(messages: any = enMessages, locale = 'en') {
  return (
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale={locale} messages={messages}>
        <main data-testid="page-main">page</main>
        <ConsentGate />
      </NextIntlClientProvider>
    </QueryClientProvider>
  )
}
function renderGate(messages: any = enMessages, locale = 'en') {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(tree(messages, locale))
}

const screenDialog = () => screen.findByRole('dialog', { name: 'Before you continue' })
const requiredBox = () => screen.getByRole('checkbox', { name: /I accept the Terms of Service/ })
const continueButton = () => screen.getByRole('button', { name: 'Continue' })
const QUESTION = 'How should Discover be ordered?'
const question = () => screen.queryByRole('radiogroup', { name: QUESTION })
const questionAsked = () => screen.findByRole('radiogroup', { name: QUESTION })
const personalOption = () => screen.getByRole('radio', { name: /By my interests/ })
const dateOption = () => screen.getByRole('radio', { name: /General order/ })
/** Ticks the required box and answers the order question when it is asked (server switch on, no consent yet). */
async function completeForm(user: ReturnType<typeof userEvent.setup>, answer: 'personal' | 'date' = 'date') {
  await user.click(requiredBox())
  if (!api.available || api.status.personalizationConsented) return
  await questionAsked()
  await user.click(answer === 'personal' ? personalOption() : dateOption())
}

describe('when the screen does not show', () => {
  it('draws nothing for a signed-out visitor and never asks for the status', async () => {
    mockSession = null
    renderGate()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(statusCalls).toEqual([])
    expect(useConsentGateStore.getState().phase).toBe('idle')
  })

  it.each(['/terms', '/en/privacy', '/id/login', '/widget/abc', '/go/abc', '/link-call'])('draws nothing on %s and does not ask', async (path) => {
    mockPathname = path
    renderGate()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(statusCalls).toEqual([])
    expect(useConsentGateStore.getState().phase).toBe('idle')
  })

  it('draws nothing for an account that accepted, and the gate is answered', async () => {
    api.status.termsAccepted = true
    renderGate()
    await waitFor(() => expect(useConsentGateStore.getState().phase).toBe('answered'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('draws nothing while the status loads (phase loading), then the screen', async () => {
    api.statusDelayMs = 60
    renderGate()
    expect(useConsentGateStore.getState().phase).toBe('loading')
    expect(screen.queryByRole('dialog')).toBeNull()
    await screenDialog()
    expect(useConsentGateStore.getState().phase).toBe('pending')
  })

  it('does not block the app when the status cannot be loaded (failed-open), and asks only once', async () => {
    api.statusFails = true
    renderGate()
    await waitFor(() => expect(useConsentGateStore.getState().phase).toBe('failed-open'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.focus(window)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(statusCalls).toHaveLength(1)
  })

  it('a sign-out returns the gate to idle and removes the screen', async () => {
    const view = renderGate()
    await screenDialog()
    mockSession = null
    view.rerender(tree())
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(useConsentGateStore.getState().phase).toBe('idle')
  })
})

describe('the screen (AC 1, 3, 12)', () => {
  it('is a modal dialog with no close button; "Continue" waits for the tick of the required box and for the answer to the order question', async () => {
    const user = userEvent.setup()
    renderGate()
    const dialog = await screenDialog()
    expect(dialog).toHaveAttribute('aria-describedby')
    expect(dialog.className).toContain('ph-no-capture')
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull()
    expect(requiredBox()).not.toBeChecked()
    expect(continueButton()).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeEnabled()
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Before you continue' })).toHaveFocus())
    await questionAsked()
    await user.click(requiredBox())
    expect(continueButton()).toBeDisabled()
    await user.click(dateOption())
    expect(continueButton()).toBeEnabled()
  })

  it('links both documents in a new tab with the screen-reader cue; clicking a link does not tick the box', async () => {
    renderGate()
    await screenDialog()
    const terms = screen.getByRole('link', { name: /Terms of Service/ })
    const privacy = screen.getByRole('link', { name: /Privacy Policy/ })
    expect(terms).toHaveAttribute('href', '/terms')
    expect(privacy).toHaveAttribute('href', '/privacy')
    for (const link of [terms, privacy]) {
      expect(link).toHaveAttribute('target', '_blank')
      expect(link.getAttribute('rel')).toContain('noopener')
      expect(link).toHaveTextContent('(opens in a new tab)')
    }
    // Clicking a link inside the label opens the document and must not toggle the box. `fireEvent.click` runs the browser's own default
    // action (jsdom skips the label activation for interactive content); user-event's pointer click toggles the box of any label it hits.
    for (const link of [terms, privacy]) {
      fireEvent.click(link)
      expect(requiredBox()).not.toBeChecked()
    }
  })

  it('Escape and an outside click do not close it', async () => {
    const user = userEvent.setup()
    renderGate()
    await screenDialog()
    await user.keyboard('{Escape}')
    expect(screen.getByRole('dialog', { name: 'Before you continue' })).toBeInTheDocument()
    const overlay = document.querySelector('[data-state="open"].fixed.inset-0') as HTMLElement
    fireEvent.pointerDown(overlay)
    fireEvent.click(overlay)
    expect(screen.getByRole('dialog', { name: 'Before you continue' })).toBeInTheDocument()
  })

  it('draws the Indonesian text', async () => {
    renderGate(idMessages, 'id')
    expect(await screen.findByRole('dialog', { name: 'Sebelum melanjutkan' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Lanjutkan' })).toBeDisabled()
  })
})

describe('the order question (AC 3, 20; owner decision 2026-12-29)', () => {
  it('is asked when the server switch is on and the account has not consented: two options, none preselected', async () => {
    renderGate()
    await screenDialog()
    const group = await questionAsked()
    expect(group).toBeRequired()
    expect(group).toHaveAccessibleDescription('You can change this later in Settings.')
    expect(screen.getAllByRole('radio')).toHaveLength(2)
    expect(personalOption()).not.toBeChecked()
    expect(dateOption()).not.toBeChecked()
    expect(personalOption()).toHaveAccessibleName(/I am 18 or older.*health events too/)
    expect(continueButton()).toBeDisabled()
  })

  it('the answer alone does not enable "Continue": the required box is still needed', async () => {
    const user = userEvent.setup()
    renderGate()
    await screenDialog()
    await questionAsked()
    await user.click(dateOption())
    expect(continueButton()).toBeDisabled()
  })

  it('is not asked when the server switch is off', async () => {
    api.available = false
    renderGate()
    await screenDialog()
    await waitFor(() => expect(settingsCalls.length).toBeGreaterThan(0))
    await userEvent.setup().click(requiredBox())
    await waitFor(() => expect(continueButton()).toBeEnabled())
    expect(question()).toBeNull()
    expect(screen.queryByRole('radio')).toBeNull()
    // The space held while the answer was pending stays held, so the buttons do not move when "Continue" becomes enabled.
    expect(screen.getByTestId('consent-optional-placeholder').className).toContain('invisible')
  })

  it('is not asked of an account that already consented: accepting a new version sends personalization null', async () => {
    api.status.personalizationConsented = true
    const user = userEvent.setup()
    renderGate()
    await screenDialog()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(question()).toBeNull()
    await user.click(requiredBox())
    await user.click(continueButton())
    await waitFor(() => expect(acceptInputs).toEqual([{ legalVersion: 7, personalization: null, adultConfirmed: null }]))
  })

  it('holds its space while the settings answer is pending, so "Continue" does not move later', async () => {
    renderGate()
    await screenDialog()
    expect(screen.getByTestId('consent-optional-placeholder')).toBeInTheDocument()
    await questionAsked()
    expect(screen.queryByTestId('consent-optional-placeholder')).toBeNull()
  })

  it('tab order is the required box, its links, the chosen option (one stop for both), "Continue", "Sign out"', async () => {
    const user = userEvent.setup()
    renderGate()
    await screenDialog()
    await completeForm(user, 'personal')
    await user.click(screen.getByRole('heading', { name: 'Before you continue' }))
    const order: string[] = []
    for (let i = 0; i < 6; i++) {
      await user.tab()
      const el = document.activeElement as HTMLElement
      if (i === 3) expect(el).toBe(personalOption())
      order.push(el.getAttribute('role') ?? (el.tagName === 'INPUT' ? `checkbox:${el.closest('label')?.textContent?.slice(0, 8)}` : el.tagName === 'A' ? `link:${el.textContent?.slice(0, 5)}` : (el.textContent ?? '')))
    }
    expect(order[0]).toMatch(/^checkbox:I accept/)
    expect(order[1]).toMatch(/^link:Terms/)
    expect(order[2]).toMatch(/^link:Priva/)
    expect(order[3]).toBe('radio')
    expect(order[4]).toBe('Continue')
    expect(order[5]).toBe('Sign out')
  })
})

describe('accepting (AC 4, 5, 6, 11)', () => {
  it('"General order" sends personalization false with the status\' legalVersion; the screen then hides, the Discovery state is reset and settings are read again; focus goes to main', async () => {
    const user = userEvent.setup()
    renderGate()
    await screenDialog()
    await questionAsked()
    useDiscoveryListStore.getState().pin(DiscoveryList.Anytime, { ids: ['a'], source: DiscoverySource.Own, generatedAt: null }, { viewer: 'user-1', day: 'd' })
    queryClient.setQueryData(['discovery', { viewer: 'user-1' }], { pages: [] })
    queryClient.setQueryData(['events', {}], { pages: [] })
    const settingsBefore = settingsCalls.length
    await completeForm(user)
    await user.click(continueButton())
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(acceptInputs).toEqual([{ legalVersion: 7, personalization: false, adultConfirmed: null }])
    expect(useConsentGateStore.getState().phase).toBe('answered')
    expect(useDiscoveryListStore.getState()).toMatchObject({ viewer: null, lists: {} })
    expect(queryClient.getQueryData(['discovery', { viewer: 'user-1' }])).toBeUndefined()
    expect(queryClient.getQueryData(['events', {}])).toEqual({ pages: [] })
    await waitFor(() => expect(settingsCalls.length).toBeGreaterThan(settingsBefore))
    await waitFor(() => expect(screen.getByTestId('page-main')).toHaveFocus())
  })

  it('"By my interests" sends personalization true with adultConfirmed true', async () => {
    const user = userEvent.setup()
    renderGate()
    await screenDialog()
    await completeForm(user, 'personal')
    await user.click(continueButton())
    await waitFor(() => expect(acceptInputs).toEqual([{ legalVersion: 7, personalization: true, adultConfirmed: true }]))
  })

  it('without the question personalization stays null', async () => {
    api.available = false
    const user = userEvent.setup()
    renderGate()
    await screenDialog()
    await completeForm(user)
    await waitFor(() => expect(continueButton()).toBeEnabled())
    await user.click(continueButton())
    await waitFor(() => expect(acceptInputs).toHaveLength(1))
    expect(acceptInputs[0].personalization).toBeNull()
  })

  it('while the call runs the controls are disabled and a "Saving..." status shows', async () => {
    api.acceptDelayMs = 100
    const user = userEvent.setup()
    renderGate()
    await screenDialog()
    await completeForm(user)
    await user.click(continueButton())
    expect(await screen.findByText('Saving...')).toBeInTheDocument()
    expect(requiredBox()).toBeDisabled()
    expect(dateOption()).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeDisabled()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('a failed accept shows the inline alert, keeps the tick and the answer and lets the user retry (unhappy path)', async () => {
    api.acceptError = 'OTHER'
    const user = userEvent.setup()
    renderGate()
    await screenDialog()
    await completeForm(user, 'personal')
    await user.click(continueButton())
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save. Try again.')
    expect(requiredBox()).toBeChecked()
    expect(personalOption()).toBeChecked()
    expect(continueButton()).toBeEnabled()
    api.acceptError = null
    await user.click(continueButton())
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(acceptInputs).toHaveLength(2)
  })

  it('CONSENT_REQUIRED is the same inline message', async () => {
    api.acceptError = 'CONSENT_REQUIRED'
    const user = userEvent.setup()
    renderGate()
    await screenDialog()
    await completeForm(user)
    await user.click(continueButton())
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save. Try again.')
  })

  it('LEGAL_VERSION_MISMATCH refetches the status, shows the notice (and nothing else as an error) and echoes the new version next time', async () => {
    api.acceptError = 'LEGAL_VERSION_MISMATCH'
    const user = userEvent.setup()
    renderGate()
    await screenDialog()
    await completeForm(user, 'personal')
    api.status = { ...api.status, legalVersion: 8 }
    await user.click(continueButton())
    expect(await screen.findByText('The terms were updated. Please read and accept them again.')).toBeInTheDocument()
    expect(screen.queryByText('Could not save. Try again.')).toBeNull()
    expect(statusCalls.length).toBe(2)
    // The new text is not accepted unread: the box and the answer start empty again and "Continue" waits for both.
    await waitFor(() => expect(requiredBox()).not.toBeChecked())
    expect(personalOption()).not.toBeChecked()
    expect(dateOption()).not.toBeChecked()
    expect(continueButton()).toBeDisabled()
    await waitFor(() => expect(requiredBox()).toHaveFocus())
    api.acceptError = null
    await completeForm(user)
    await user.click(continueButton())
    await waitFor(() => expect(acceptInputs.at(-1)).toMatchObject({ legalVersion: 8 }))
  })

  it('LEGAL_VERSION_MISMATCH whose status read answers the same version still clears the box and the answer (no stale version sent by one more click)', async () => {
    api.acceptError = 'LEGAL_VERSION_MISMATCH'
    const user = userEvent.setup()
    renderGate()
    await screenDialog()
    await completeForm(user, 'personal')
    await user.click(continueButton())
    expect(await screen.findByText('The terms were updated. Please read and accept them again.')).toBeInTheDocument()
    await waitFor(() => expect(requiredBox()).not.toBeChecked())
    expect(personalOption()).not.toBeChecked()
    expect(continueButton()).toBeDisabled()
  })

  it('LEGAL_VERSION_MISMATCH whose status read fails still clears the box and the answer', async () => {
    api.acceptError = 'LEGAL_VERSION_MISMATCH'
    const user = userEvent.setup()
    renderGate()
    await screenDialog()
    await completeForm(user, 'personal')
    api.statusFails = true
    await user.click(continueButton())
    expect(await screen.findByText('The terms were updated. Please read and accept them again.')).toBeInTheDocument()
    await waitFor(() => expect(requiredBox()).not.toBeChecked())
    expect(personalOption()).not.toBeChecked()
    expect(continueButton()).toBeDisabled()
  })

  it('a fresh status with termsAccepted false after an accept (a raised version) shows the screen again', async () => {
    const user = userEvent.setup()
    renderGate()
    await screenDialog()
    await completeForm(user)
    await user.click(continueButton())
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    act(() => {
      queryClient.setQueryData(CONSENT_STATUS_QUERY_KEY, { myConsentStatus: { legalVersion: 8, termsAccepted: false, personalizationConsented: false } })
    })
    expect(await screenDialog()).toBeInTheDocument()
    expect(requiredBox()).not.toBeChecked()
  })
})

describe('another account taking over the tab (AC 10)', () => {
  it('a reset while the gate is answered puts it back to loading until the status of the current session arrives', async () => {
    api.status = { legalVersion: 7, termsAccepted: true, personalizationConsented: false }
    renderGate()
    await waitFor(() => expect(useConsentGateStore.getState().phase).toBe('answered'))
    // `forgetOtherAccount` -> `discardCache` -> `reset()`; the query still holds the first account's answer until `resetQueries` runs.
    act(() => useConsentGateStore.getState().reset())
    await waitFor(() => expect(useConsentGateStore.getState().phase).toBe('loading'))
    expect(useConsentGateStore.getState().sessionSeen).toBe(true)
    // The reset of the cache (the second half of the discard) reads the new account's status.
    api.status = { legalVersion: 7, termsAccepted: false, personalizationConsented: false }
    await act(async () => {
      await queryClient.resetQueries({ queryKey: CONSENT_STATUS_QUERY_KEY })
    })
    await waitFor(() => expect(useConsentGateStore.getState().phase).toBe('pending'))
    expect(await screenDialog()).toBeInTheDocument()
  })
})

describe('sign out (AC 7)', () => {
  it('calls the existing sign-out, also while the status settings are still loading', async () => {
    const user = userEvent.setup()
    renderGate()
    await screenDialog()
    await user.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(signOut).toHaveBeenCalledTimes(1)
  })
})

describe('review patches of round 2', () => {
  it('a failed save puts focus back on "Continue"', async () => {
    api.acceptError = 'OTHER'
    const user = userEvent.setup()
    renderGate()
    await screenDialog()
    await completeForm(user)
    await waitFor(() => expect(continueButton()).toBeEnabled())
    await user.click(continueButton())
    await screen.findByRole('alert')
    await waitFor(() => expect(continueButton()).toHaveFocus())
  })

  it('an accept that succeeded still hides the screen when the client steps throw (no "Could not save")', async () => {
    resetControl.throws = true
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const user = userEvent.setup()
    renderGate()
    await screenDialog()
    await completeForm(user)
    await waitFor(() => expect(continueButton()).toBeEnabled())
    await user.click(continueButton())
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByText('Could not save. Try again.')).toBeNull()
    expect(useConsentGateStore.getState().phase).toBe('answered')
    warn.mockRestore()
  })

  it('an accept answer with termsAccepted false shows the version notice, reads the status again and keeps the screen', async () => {
    api.acceptAnswersAccepted = false
    const user = userEvent.setup()
    renderGate()
    await screenDialog()
    await completeForm(user)
    await waitFor(() => expect(continueButton()).toBeEnabled())
    await user.click(continueButton())
    expect(await screen.findByText('The terms were updated. Please read and accept them again.')).toBeInTheDocument()
    expect(statusCalls.length).toBe(2)
    expect(screen.getByRole('dialog', { name: 'Before you continue' })).toBeInTheDocument()
  })

  it('"Continue" cannot move under the finger: it waits (disabled) while the settings answer is pending, and the question holds its real height', async () => {
    api.settingsDelayMs = 150
    const user = userEvent.setup()
    renderGate()
    await screenDialog()
    await user.click(requiredBox())
    const placeholder = screen.getByTestId('consent-optional-placeholder')
    expect(placeholder.className).toContain('invisible')
    expect(placeholder).toHaveAttribute('aria-hidden', 'true')
    expect(placeholder).toHaveTextContent(QUESTION)
    expect(continueButton()).toBeDisabled()
    await questionAsked()
    await user.click(dateOption())
    expect(continueButton()).toBeEnabled()
  })

  it('a failed settings read does not keep "Continue" disabled', async () => {
    server.use(graphql.query('getMySettings', () => HttpResponse.json({ errors: [{ message: 'boom' }] })))
    const user = userEvent.setup()
    renderGate()
    await screenDialog()
    await user.click(requiredBox())
    await waitFor(() => expect(continueButton()).toBeEnabled())
    expect(question()).toBeNull()
  })

  it('a failed status read is not tried again when the user goes from an exempt page back to a normal one', async () => {
    api.statusFails = true
    const view = renderGate()
    await waitFor(() => expect(useConsentGateStore.getState().phase).toBe('failed-open'))
    mockPathname = '/terms'
    view.rerender(tree())
    await waitFor(() => expect(useConsentGateStore.getState().phase).toBe('idle'))
    mockPathname = '/'
    view.rerender(tree())
    await new Promise((resolve) => setTimeout(resolve, 80))
    expect(statusCalls).toHaveLength(1)
  })

  it('going to an exempt page while the status loads releases a waiter with true (it is not a sign-out)', async () => {
    api.statusDelayMs = 100
    const view = renderGate()
    expect(useConsentGateStore.getState().phase).toBe('loading')
    const waiter = waitUntilConsentSettled()
    mockPathname = '/terms'
    view.rerender(tree())
    await expect(waiter).resolves.toBe(true)
  })

  it('a real sign-out while the screen is up releases a waiter with false', async () => {
    const view = renderGate()
    await screenDialog()
    const waiter = waitUntilConsentSettled()
    mockSession = null
    view.rerender(tree())
    await expect(waiter).resolves.toBe(false)
  })

  it('the overlay and the dialog box do not animate under prefers-reduced-motion (AC 19)', async () => {
    renderGate()
    const dialog = await screenDialog()
    expect(dialog.className).toContain('motion-reduce:!animate-none')
    const overlay = document.querySelector('[data-state="open"].fixed.inset-0') as HTMLElement
    expect(overlay.className).toContain('motion-reduce:!animate-none')
  })

  it('"main" does not stay a tab stop after focus went there', async () => {
    const user = userEvent.setup()
    renderGate()
    await screenDialog()
    await completeForm(user)
    await waitFor(() => expect(continueButton()).toBeEnabled())
    await user.click(continueButton())
    const main = screen.getByTestId('page-main')
    await waitFor(() => expect(main).toHaveFocus())
    expect(main).toHaveAttribute('tabindex', '-1')
    await user.tab()
    expect(main).not.toHaveAttribute('tabindex')
  })

  it('a sign-out that fails does not throw and re-enables the button', async () => {
    signOut.mockRejectedValueOnce(new Error('network'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const user = userEvent.setup()
    renderGate()
    await screenDialog()
    await user.click(screen.getByRole('button', { name: 'Sign out' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign out' })).toBeEnabled())
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })
})

describe('owner fixes after the third review', () => {
  it.each([
    ['a sign-out or another account (reset) while the call runs', null],
    ['the same, when the call then fails', 'OTHER' as const],
  ])('drops a late accept answer: %s', async (_name, acceptError) => {
    api.acceptDelayMs = 100
    api.acceptError = acceptError
    const user = userEvent.setup()
    renderGate()
    await screenDialog()
    await completeForm(user)
    await waitFor(() => expect(continueButton()).toBeEnabled())
    await user.click(continueButton())
    await waitFor(() => expect(acceptInputs).toHaveLength(1))
    act(() => useConsentGateStore.getState().reset())
    await new Promise((resolve) => setTimeout(resolve, 250))
    expect(queryClient.getQueryData<any>(CONSENT_STATUS_QUERY_KEY).myConsentStatus.termsAccepted).toBe(false)
    expect(useConsentGateStore.getState().phase).not.toBe('answered')
    expect(screen.queryByText('Could not save. Try again.')).toBeNull()
  })

  it('the required box is exposed as required', async () => {
    renderGate()
    await screenDialog()
    expect(requiredBox()).toBeRequired()
    expect(await questionAsked()).toBeRequired()
  })

  it('"Sign out" on the screen puts focus on main, not body', async () => {
    const user = userEvent.setup()
    const view = renderGate()
    await screenDialog()
    signOut.mockImplementation(async () => {
      // What the `SIGNED_OUT` branch of the session provider does: discard (the gate resets), then drop the session.
      act(() => useConsentGateStore.getState().reset())
      mockSession = null
      view.rerender(tree())
    })
    await user.click(screen.getByRole('button', { name: 'Sign out' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(screen.getByTestId('page-main')).toHaveFocus())
  })
})
