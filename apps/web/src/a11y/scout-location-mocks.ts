/** The mock factories and the fake API state of the Scout location dialog suites (Story 16.7). No heavy imports: see `scout-location-support.tsx`. */
export const scoutApi = { saved: 'ok' as 'ok' | 'fail' | 'empty' | 'slow', deviceError: null as string | null };

export const scoutGraphqlClientMock = async () => {
  const { GraphQLClient } = await import('graphql-request');
  return { graphqlClient: new GraphQLClient('http://localhost:4000/graphql') };
};
export const scoutViewerLocationMock = () => ({
  useViewerLocation: () => ({
    isAvailable: true,
    isCapturing: false,
    captureExplicit: async () => {
      if (scoutApi.deviceError) throw new Error(scoutApi.deviceError);
      return { latitude: -1, longitude: 1 };
    },
  }),
});
export const scoutAuthMock = { useAuthSession: () => ({ session: { user: { id: 'user-1' } }, isLoading: false }) };

