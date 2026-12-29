import { describe, it, expect } from 'vitest'
import { readConsentErrorCode } from './consent-error'

const failure = (...codes: Array<string | undefined>) => ({
  response: { errors: codes.map((code) => ({ message: 'x', extensions: code ? { code } : undefined })) },
})

describe('readConsentErrorCode (Story 17.1a)', () => {
  it('reads the code of a single error', () => {
    expect(readConsentErrorCode(failure('LEGAL_VERSION_MISMATCH'))).toBe('LEGAL_VERSION_MISMATCH')
    expect(readConsentErrorCode(failure('CONSENT_REQUIRED'))).toBe('CONSENT_REQUIRED')
  })

  it('uses the first error that carries a consent code, not only errors[0]', () => {
    expect(readConsentErrorCode(failure('INTERNAL_SERVER_ERROR', 'LEGAL_VERSION_MISMATCH'))).toBe('LEGAL_VERSION_MISMATCH')
    expect(readConsentErrorCode(failure(undefined, 'CONSENT_REQUIRED'))).toBe('CONSENT_REQUIRED')
  })

  it('returns null for other codes, a network error and non-errors', () => {
    expect(readConsentErrorCode(failure('UNAUTHENTICATED'))).toBeNull()
    expect(readConsentErrorCode(new Error('boom'))).toBeNull()
    expect(readConsentErrorCode(null)).toBeNull()
    expect(readConsentErrorCode({ response: { errors: 'nope' } })).toBeNull()
  })
})
