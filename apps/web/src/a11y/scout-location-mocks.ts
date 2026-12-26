/** The mock factories and the fake API state of the Scout location dialog suites (Story 16.7). No heavy imports: see `scout-location-support.tsx`. */
export const scoutApi = {
  saved: 'ok' as 'ok' | 'fail' | 'empty' | 'slow',
  /** `saved: 'slow'` holds the answer until the test calls `releaseSaved()` (no fixed sleep). */
  savedGate: null as Promise<void> | null,
  releaseSaved: (() => {}) as () => void,
  deviceError: null as string | null,
  /** The device position request never answers (the "capturing" state). */
  devicePending: false,
};

export function holdSavedLocations() {
  scoutApi.saved = 'slow';
  scoutApi.savedGate = new Promise<void>((resolve) => {
    scoutApi.releaseSaved = resolve;
  });
}

export function resetScoutApi() {
  scoutApi.releaseSaved();
  scoutApi.saved = 'ok';
  scoutApi.savedGate = null;
  scoutApi.releaseSaved = () => {};
  scoutApi.deviceError = null;
  scoutApi.devicePending = false;
}

export const scoutGraphqlClientMock = async () => {
  const { GraphQLClient } = await import('graphql-request');
  return { graphqlClient: new GraphQLClient('http://localhost:4000/graphql') };
};
export const scoutViewerLocationMock = () => ({
  useViewerLocation: () => ({
    isAvailable: true,
    isCapturing: false,
    captureExplicit: async () => {
      if (scoutApi.devicePending) return new Promise<never>(() => {});
      if (scoutApi.deviceError) throw new Error(scoutApi.deviceError);
      return { latitude: -1, longitude: 1 };
    },
  }),
});
export const scoutAuthMock = { useAuthSession: () => ({ session: { user: { id: 'user-1' } }, isLoading: false }) };

