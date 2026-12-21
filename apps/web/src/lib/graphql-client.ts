import { GraphQLClient, ClientError } from 'graphql-request';
import { getSupabaseBrowserClient } from './supabase/client';
import { toast } from 'sonner';

// Story 12.10 (owner, 2026-12-20): this shared client deliberately sends NO visitor-IP or proxy-secret headers. Adding them for every server-side
// call would mean reading `headers()` from `next/headers` per request, which makes every server-rendered page that uses this client fully
// dynamic (no static or ISR caching), and this module is also imported by client components (`trusted-proxy-headers.ts` imports `node:net`,
// which must never enter a client bundle). A server-side caller that reaches a per-IP-budgeted field passes `buildTrustedProxyHeaders(...)`
// per call (as the `/go/` route does); no server-side caller of this client reaches such a field today. A test fails if this file imports either.
const isServer = typeof window === 'undefined';
const endpoint = isServer 
  ? (process.env.BACKEND_GRAPHQL_URL || 'http://localhost:4001/graphql') 
  : typeof window !== 'undefined' ? `${window.location.origin}/api/graphql` : '/api/graphql';

let isHandlingAuthLogout = false;

export const graphqlClient = new GraphQLClient(endpoint, {
  responseMiddleware: (response) => {
    if (
      response instanceof ClientError &&
      response.response.errors?.[0]?.extensions?.code === 'UNAUTHENTICATED'
    ) {
      if (!isServer && !isHandlingAuthLogout) {
        isHandlingAuthLogout = true;

        // Hardcoded English string used because this module has no React hook access (not a component), so it cannot use useTranslations() here.
        // Revisit if/when translation is needed, e.g. by refactoring to a component-level error handler or custom hook.
        toast.error('Session expired. Please log in again.');

        getSupabaseBrowserClient()
          .auth.signOut()
          .catch((err: unknown) => {
            console.error('Auto-logout failed:', err);
          })
          .finally(() => {
            isHandlingAuthLogout = false;
          });
      }
    }
  },
});
