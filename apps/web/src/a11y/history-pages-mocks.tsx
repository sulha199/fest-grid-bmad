import React from 'react';

/**
 * Story 15.3 (review round 4): the `vi.mock` factories of the three History and Privacy accessibility suites. They live apart from
 * `history-pages-support.tsx` because that file imports the pages: a factory that imported it would wait on the module it is mocking.
 */
export const authMock = { useAuthSession: () => ({ session: { user: { id: 'user-1' } }, isLoading: false }) };
export const loginPromptMock = { useLoginPrompt: () => ({ requestLogin: () => new Promise<boolean>(() => undefined) }) };
export const timezoneMock = { useViewerTimezoneState: () => ({ timezone: 'UTC', settled: true }), useViewerTimezone: () => 'UTC' };
export const routerCalls = { push: [] as string[], back: 0 };
export const navigationMock = {
  useRouter: () => ({ push: (href: string) => routerCalls.push.push(href), replace: () => undefined, back: () => { routerCalls.back += 1; } }),
  Link: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => <a href={href} {...rest}>{children}</a>,
};
export async function graphqlClientMock() {
  const { GraphQLClient } = await import('graphql-request');
  return { graphqlClient: new GraphQLClient('http://localhost:4000/graphql') };
}

