import { clampRetryAfterSeconds } from "@/lib/clamp-retry-after"
import { useCallback } from "react";
import { useMutation } from "@tanstack/react-query";
import { capturePostHogEvent } from "@festgrid/analytics";
import { isE164Phone } from "@festgrid/domain/events";
import type { RegistrationContactOptionType, RevealResult } from "@festgrid/ui";
import { graphqlClient } from "@/lib/graphql-client";
import {
  RegistrationContactRevealOutcome,
  RevealRegistrationContactDocument,
  type RevealRegistrationContactMutation,
  type RevealRegistrationContactMutationVariables,
} from "@/generated/graphql";

/**
 * The one reveal call (Story 12.10 part B, B2, B4.2, B14). The variable is the option id only. The answer is consumed from `mutateAsync` and
 * the mutation is reset at once, so the number is not left in React Query's mutation cache (`gcTime: 0`, never read from `mutation.data`).
 * Nothing here logs, rethrows with the response or stores the number. No retry: one press, one slot.
 */
export const REGISTRATION_CONTACT_REVEALED_EVENT = "registration_contact_revealed";

/**
 * The longest a press waits for the answer (review round 2): after it the request is aborted and the press ends as `ERROR` ("Try again"), so the
 * button never stays busy for ever and `inFlight` never blocks every later press.
 */
export const REVEAL_TIMEOUT_MS = 15_000;

/** Clamped to 1 to 86 400 by the one shared helper (B7); only a non-number means unknown. */
export function toRetryAfterSeconds(value: number | null | undefined): number | null {
  return clampRetryAfterSeconds(value);
}

export function mapRevealAnswer(answer: RevealRegistrationContactMutation["revealRegistrationContact"]): RevealResult {
  if (answer.outcome === RegistrationContactRevealOutcome.Revealed) {
    return isE164Phone(answer.phoneE164) ? { outcome: "REVEALED", phoneE164: answer.phoneE164 } : { outcome: "ERROR" };
  }
  if (answer.outcome === RegistrationContactRevealOutcome.RateLimited) {
    return { outcome: "RATE_LIMITED", retryAfterSeconds: toRetryAfterSeconds(answer.retryAfterSeconds) };
  }
  if (answer.outcome === RegistrationContactRevealOutcome.Unavailable) return { outcome: "UNAVAILABLE" };
  return { outcome: "ERROR" };
}

/** Called once per REVEALED answer with the option TYPE only: never the number, the option id, the label or the message (AD-5, AD-55 Rule 4). */
export function captureRegistrationContactRevealed(optionType: RegistrationContactOptionType): void {
  capturePostHogEvent(REGISTRATION_CONTACT_REVEALED_EVENT, { optionType });
}

export function useRevealRegistrationContact() {
  const mutation = useMutation<RevealRegistrationContactMutation, Error, RevealRegistrationContactMutationVariables>({
    mutationFn: async (variables) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REVEAL_TIMEOUT_MS);
      try {
        return await graphqlClient.request<RevealRegistrationContactMutation>({
          document: RevealRegistrationContactDocument.toString(),
          variables,
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }
    },
    retry: false,
    gcTime: 0,
    // `online` (the default) PAUSES a mutation while the browser is offline and fires it by itself on reconnect: a stale press would then spend a
    // budget slot and reveal a number nobody waits for. `always` runs it now, so an offline press fails at once as ERROR.
    networkMode: "always",
  });
  const { mutateAsync, reset } = mutation;

  const reveal = useCallback(
    async (optionId: string): Promise<RevealResult> => {
      try {
        const data = await mutateAsync({ optionId });
        return mapRevealAnswer(data.revealRegistrationContact);
      } catch {
        return { outcome: "ERROR" };
      } finally {
        reset();
      }
    },
    [mutateAsync, reset]
  );

  return { reveal, onRevealed: captureRegistrationContactRevealed };
}
