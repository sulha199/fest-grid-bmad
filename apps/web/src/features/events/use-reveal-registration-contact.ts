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

export function toRetryAfterSeconds(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 86_400 ? value : null;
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
    mutationFn: (variables) =>
      graphqlClient.request<RevealRegistrationContactMutation>({
        document: RevealRegistrationContactDocument.toString(),
        variables,
      }),
    retry: false,
    gcTime: 0,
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
