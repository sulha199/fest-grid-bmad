/** Story 17.1a (AC 4, 6): the two codes `acceptConsent` refuses with (Story 17.1), read from a thrown graphql-request `ClientError`. */
export type ConsentErrorCode = 'LEGAL_VERSION_MISMATCH' | 'CONSENT_REQUIRED'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function consentCodeOf(graphqlError: unknown): ConsentErrorCode | null {
  const extensions = isRecord(graphqlError) ? graphqlError.extensions : undefined
  const code = isRecord(extensions) ? extensions.code : undefined
  return code === 'LEGAL_VERSION_MISMATCH' || code === 'CONSENT_REQUIRED' ? code : null
}

/**
 * The consent error code of a failed call, or null for anything else (a network error, another code). Same shape reading as `mapJobStartError`.
 * The first error that carries a consent code wins (a response can list another error first).
 */
export function readConsentErrorCode(error: unknown): ConsentErrorCode | null {
  if (!isRecord(error)) return null
  const response = error.response
  const errors = isRecord(response) && Array.isArray(response.errors) ? response.errors : []
  for (const graphqlError of errors) {
    const code = consentCodeOf(graphqlError)
    if (code) return code
  }
  return null
}
