/** Story 17.1a (AC 4, 6): the two codes `acceptConsent` refuses with (Story 17.1), read from a thrown graphql-request `ClientError`. */
export type ConsentErrorCode = 'LEGAL_VERSION_MISMATCH' | 'CONSENT_REQUIRED'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** The consent error code of a failed call, or null for anything else (a network error, another code). Same shape reading as `mapJobStartError`. */
export function readConsentErrorCode(error: unknown): ConsentErrorCode | null {
  if (!isRecord(error)) return null
  const response = error.response
  const first = isRecord(response) && Array.isArray(response.errors) ? response.errors[0] : undefined
  const extensions = isRecord(first) ? first.extensions : undefined
  const code = isRecord(extensions) ? extensions.code : undefined
  return code === 'LEGAL_VERSION_MISMATCH' || code === 'CONSENT_REQUIRED' ? code : null
}
