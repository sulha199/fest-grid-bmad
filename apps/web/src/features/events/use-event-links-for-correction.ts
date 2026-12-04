import { useQuery } from "@tanstack/react-query";
import { graphqlClient } from "@/lib/graphql-client";
import { GetEventLinksForCorrectionDocument, type GetEventLinksForCorrectionQuery } from "@/generated/graphql";

/**
 * The gated read of an event's stored links for the correction dialog (Story 12.4 part B, AC 10, owner answers Q6 and Q10): raw label and full
 * destination, signed-in users only. The public event page no longer selects `url`, so this is the only place the form can learn what is stored.
 * Server State (React Query), co-located with the dialog (Gate 2: no `packages/ui` hook). Raw URLs are not kept after the dialog closes
 * (`gcTime: 0`); the read always asks the server (`staleTime: 0`); it runs only while the dialog is open (`enabled`); it retries once and gives up
 * after 8 s (`graphql-request` takes a `signal`, the generated hook does not pass one, so the request is made here with its own timer).
 */

export const EVENT_LINKS_FOR_CORRECTION_TIMEOUT_MS = 8000;

export type StoredEventLink = GetEventLinksForCorrectionQuery["eventLinksForCorrection"][number];

export function useEventLinksForCorrection(eventId: string, enabled: boolean) {
  return useQuery<StoredEventLink[]>({
    queryKey: ["getEventLinksForCorrection", { eventId }],
    queryFn: async ({ signal }) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), EVENT_LINKS_FOR_CORRECTION_TIMEOUT_MS);
      const forwardAbort = () => controller.abort();
      signal?.addEventListener("abort", forwardAbort);
      try {
        const data = await graphqlClient.request<GetEventLinksForCorrectionQuery>({
          document: GetEventLinksForCorrectionDocument.toString(),
          variables: { eventId },
          signal: controller.signal,
        });
        return data.eventLinksForCorrection;
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", forwardAbort);
      }
    },
    enabled,
    retry: 1,
    retryDelay: 300,
    staleTime: 0,
    gcTime: 0,
    // A refetch on focus would only re-request raw URLs; the dialog also latches its first answer (see CorrectionDialog).
    refetchOnWindowFocus: false,
  });
}
