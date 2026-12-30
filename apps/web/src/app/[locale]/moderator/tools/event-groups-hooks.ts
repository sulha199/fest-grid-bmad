'use client';

import {
  useModeratorEventGroupsQuery,
  useModeratorEventGroupQuery,
  useDetachEventFromGroupMutation as useGeneratedDetach,
  useRenameEventGroupMutation as useGeneratedRename,
  useChangeEventGroupKindMutation as useGeneratedChangeKind,
  useDissolveEventGroupMutation as useGeneratedDissolve,
  useMarkEventGroupReviewedMutation as useGeneratedMarkReviewed,
  EventGroupKind,
  EventGroupStatus,
} from '@/generated/graphql';
import { keepPreviousData, useQueryClient } from '@tanstack/react-query';
import { graphqlClient } from '@/lib/graphql-client';

/** All active groups, newest first (no `needsReview` filter: the mark on each row says which wait for review). */
export function useQueryEventGroups(first: number, after: string | undefined, enabled: boolean) {
  return useModeratorEventGroupsQuery(graphqlClient, { first, after }, { enabled, staleTime: 0, gcTime: 1000 * 60 * 5, placeholderData: keepPreviousData });
}

const detailKey = (id: string) => ['ModeratorEventGroup', { id }] as const;

export function useQueryEventGroup(id: string | null, enabled: boolean) {
  return useModeratorEventGroupQuery(graphqlClient, { id: id ?? '' }, { enabled: enabled && !!id, staleTime: 0, gcTime: 1000 * 60 * 5, queryKey: detailKey(id ?? '') });
}

/** Drops the cached detail of a group that was dissolved, so reopening it (link, browser Back) never shows the old ACTIVE detail first. */
export function useDropEventGroupDetail() {
  const queryClient = useQueryClient();
  return (id: string) => queryClient.removeQueries({ queryKey: detailKey(id) });
}

/**
 * Writes what a mutation answered (new name, new kind) into the cached detail, before the refetch, so a refetch that fails still leaves the
 * screen showing what the server saved.
 */
export function usePatchEventGroupDetail() {
  const queryClient = useQueryClient();
  return (id: string, patch: { name?: string; kind?: EventGroupKind }) =>
    queryClient.setQueryData<{ moderatorEventGroup?: Record<string, unknown> | null } | undefined>(detailKey(id), (old) =>
      old?.moderatorEventGroup ? { ...old, moderatorEventGroup: { ...old.moderatorEventGroup, ...patch } } : old,
    );
}

export function useDetachEventMutation() {
  const mutation = useGeneratedDetach(graphqlClient);
  return {
    mutateAsync: async (eventId: string) => (await mutation.mutateAsync({ eventId })).detachEventFromGroup,
    isPending: mutation.isPending,
  };
}

export function useRenameGroupMutation() {
  const mutation = useGeneratedRename(graphqlClient);
  return {
    mutateAsync: async (input: { id: string; name: string }) => (await mutation.mutateAsync(input)).renameEventGroup,
    isPending: mutation.isPending,
  };
}

export function useChangeGroupKindMutation() {
  const mutation = useGeneratedChangeKind(graphqlClient);
  return {
    mutateAsync: async (input: { id: string; kind: EventGroupKind }) => (await mutation.mutateAsync(input)).changeEventGroupKind,
    isPending: mutation.isPending,
  };
}

export function useDissolveGroupMutation() {
  const mutation = useGeneratedDissolve(graphqlClient);
  return {
    mutateAsync: async (id: string) => (await mutation.mutateAsync({ id })).dissolveEventGroup,
    isPending: mutation.isPending,
  };
}

export function useMarkGroupReviewedMutation() {
  const mutation = useGeneratedMarkReviewed(graphqlClient);
  return {
    mutateAsync: async (id: string) => (await mutation.mutateAsync({ id })).markEventGroupReviewed,
    isPending: mutation.isPending,
  };
}

export { EventGroupKind, EventGroupStatus };
