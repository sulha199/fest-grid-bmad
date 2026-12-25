import { useEffect } from 'react';
import { useRouter } from '@/i18n/navigation';
import { useAuthSession } from '@/components/providers/auth-session-provider';
import { useMeQuery } from '@/generated/graphql';
import { useRequireSession } from '@/features/auth/use-require-session';
import { graphqlClient } from '@/lib/graphql-client';

export type RequireModeratorStatus = 'loading' | 'unauthenticated' | 'unauthorized' | 'authorized';

export function useRequireModerator() {
  const router = useRouter();
  const { session, isLoading: isAuthLoading } = useAuthSession();

  const { data, status: meQueryStatus } = useMeQuery(
    graphqlClient,
    undefined,
    {
      enabled: !!session && !isAuthLoading,
    }
  );

  let status: RequireModeratorStatus = 'loading';

  if (isAuthLoading) {
    status = 'loading';
  } else if (!session) {
    status = 'unauthenticated';
  } else if (data?.me?.role === 'moderator') {
    // Before the error check: a failed refetch keeps the role already read, and must not throw a moderator off the page.
    status = 'authorized';
  } else if (meQueryStatus === 'pending') {
    status = 'loading';
  } else {
    status = 'unauthorized';
  }

  // Signed out: the shared sign-in popup; a signed-in non-moderator goes home.
  useRequireSession();

  useEffect(() => {
    if (status === 'unauthorized') {
      // replace, not push: with push, Back returns to the gated page, which sends the viewer home again.
      router.replace('/');
    }
  }, [status, router]);

  return { status };
}
