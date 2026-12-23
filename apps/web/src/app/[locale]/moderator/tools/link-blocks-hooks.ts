'use client';

import {
  useOutboundLinkBlocksQuery,
  useAddOutboundLinkBlockMutation as useGeneratedAddMutation,
  useDeleteOutboundLinkBlockMutation as useGeneratedDeleteMutation,
  OutboundLinkBlockKind,
  SoftDeleteAction,
} from '@/generated/graphql';
import { graphqlClient } from '@/lib/graphql-client';

/** The active entries only: the page never asks for removed ones. */
export function useQueryOutboundLinkBlocks(enabled: boolean) {
  return useOutboundLinkBlocksQuery(graphqlClient, { includeDeleted: false }, { enabled, staleTime: 0, gcTime: 1000 * 60 * 5 });
}

export function useAddOutboundLinkBlockMutation() {
  const mutation = useGeneratedAddMutation(graphqlClient);
  return {
    mutateAsync: async (input: { kind: OutboundLinkBlockKind; host?: string; targetId?: string; reason: string }) => {
      const result = await mutation.mutateAsync({ input });
      return result.addOutboundLinkBlock;
    },
    isPending: mutation.isPending,
  };
}

/** Sends `DELETE` only: there is no Restore control (adding the same destination again restores it). */
export function useRemoveOutboundLinkBlockMutation() {
  const mutation = useGeneratedDeleteMutation(graphqlClient);
  return {
    mutateAsync: async (id: string) => {
      const result = await mutation.mutateAsync({ id, action: SoftDeleteAction.Delete });
      return result.deleteOutboundLinkBlock;
    },
    isPending: mutation.isPending,
  };
}
