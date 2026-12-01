/**
 * Values the test run needs that a fresh cloud checkout does not have. `scripts/cloud-db-setup.sh`
 * copies `.env.example`, which leaves GEOAPIFY_API_KEY empty; 21 backend tests (geolocation and
 * user-location resolvers) then fail with "GEOAPIFY_API_KEY is not configured" on a clean `master`
 * (found 2026-12-01). The unit tests set the same dummy value themselves (geoapify-client.test.ts):
 * the HTTP calls are mocked, so no real key is involved. A value that is already set is never replaced.
 */

export const TEST_ENV_DEFAULTS: Record<string, string> = {
  GEOAPIFY_API_KEY: "test-api-key",
};

export function withTestEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const out = { ...env };
  for (const [k, v] of Object.entries(TEST_ENV_DEFAULTS)) if (!out[k]) out[k] = v;
  return out;
}
