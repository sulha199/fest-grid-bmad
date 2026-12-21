import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { graphqlClient } from "@/lib/graphql-client";
import {
  GetRegistrationContactOptionsDocument,
  RegistrationMessageLocale,
  RegistrationOptionType,
  type GetRegistrationContactOptionsQuery,
} from "@/generated/graphql";
import type { RegistrationContactOption } from "@festgrid/ui";

/**
 * The public contact read of an event (Story 12.10 part B, B1, B4.1): WHATSAPP and PHONE options only, as descriptors with a mask and, for
 * WhatsApp, the server-composed message in the UI language. Server State (React Query). It never runs in the cached event read: it starts after
 * hydration, with its own 8 s timeout and one retry; an error means "no options" (the page still works). `LINK`, `FILE` and `CONTACT` options are
 * left to Stories 12.5a and 12.6. No number is ever in this answer.
 */
export const REGISTRATION_CONTACT_OPTIONS_TIMEOUT_MS = 8000;

export function toMessageLocale(uiLocale: string): RegistrationMessageLocale {
  return uiLocale === "en" ? RegistrationMessageLocale.En : RegistrationMessageLocale.Id;
}

export function selectContactOptions(options: GetRegistrationContactOptionsQuery["registrationOptions"]): RegistrationContactOption[] {
  const result: RegistrationContactOption[] = [];
  for (const option of options) {
    if (!option.maskedPhone) continue;
    if (option.type === RegistrationOptionType.Whatsapp) {
      if (option.whatsAppMessage == null || option.whatsAppMessage.trim() === "") continue;
      result.push({ id: option.id, type: "WHATSAPP", label: option.label ?? null, maskedPhone: option.maskedPhone, whatsAppMessage: option.whatsAppMessage });
    } else if (option.type === RegistrationOptionType.Phone) {
      result.push({ id: option.id, type: "PHONE", label: option.label ?? null, maskedPhone: option.maskedPhone, whatsAppMessage: null });
    }
  }
  return result;
}

export function registrationContactOptionsKey(eventId: string, locale: string) {
  return ["registrationContactOptions", { eventId, locale }] as const;
}

export function useRegistrationContactOptions(eventId: string | null | undefined, locale: string) {
  return useQuery<RegistrationContactOption[]>({
    queryKey: registrationContactOptionsKey(eventId ?? "", locale),
    queryFn: async ({ signal }) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REGISTRATION_CONTACT_OPTIONS_TIMEOUT_MS);
      const forwardAbort = () => controller.abort();
      signal?.addEventListener("abort", forwardAbort);
      try {
        const data = await graphqlClient.request<GetRegistrationContactOptionsQuery>({
          document: GetRegistrationContactOptionsDocument.toString(),
          variables: { eventId, locale: toMessageLocale(locale) },
          signal: controller.signal,
        });
        return selectContactOptions(data.registrationOptions);
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", forwardAbort);
      }
    },
    enabled: Boolean(eventId),
    retry: 1,
    retryDelay: 300,
    staleTime: 0,
    // A locale switch changes the key: keep the previous options on screen (a held number stays) until the new ones arrive.
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
    // An error is treated as "no options": the page works without the section.
    throwOnError: false,
  });
}
