import { describe, it, expect } from 'vitest'
import { isConsentExemptPath } from './is-consent-exempt-path'

const EXEMPT = ['/terms', '/privacy', '/login', '/widget/abc', '/go/abc', '/link-call', '/link-rate-limited', '/link-unavailable', '/link-warning/abc']

describe('isConsentExemptPath (Story 17.1a AC 2)', () => {
  it.each(EXEMPT)('%s is exempt, with and without the locale prefix', (route) => {
    expect(isConsentExemptPath(route)).toBe(true)
    expect(isConsentExemptPath(`/en${route}`)).toBe(true)
    expect(isConsentExemptPath(`/id${route}`)).toBe(true)
  })

  it.each(['/', '/en', '/id/favorites', '/events/x', '/en/events/x', '/settings/privacy', '/id/settings/privacy', '/termsx', '/privacy-policy', '/goal'])(
    '%s is not exempt',
    (route) => {
      expect(isConsentExemptPath(route)).toBe(false)
    },
  )

  it('is not exempt for a missing path', () => {
    expect(isConsentExemptPath(null)).toBe(false)
    expect(isConsentExemptPath(undefined)).toBe(false)
  })
})
