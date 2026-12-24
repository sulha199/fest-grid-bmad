import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { selectRegisterOptions, type RegisterSheetOption, type RegistrationOptionsRead } from "./registration-primary";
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
 * hydration, with its own 8 s timeout and one retry; an error means "no options" (the page still works). `FILE` and `CONTACT` options are left to
 * Story 12.6. No number is ever in this answer.
 *
 * Story 12.5a: the query holds the raw descriptors and every reader selects its own part from them, so the contact section and the Register
 * call to action of the bar share ONE request per event and locale (the key is the same). `selectContactOptions` is the contact section's
 * selector; `selectRegisterOptions` (the ordered `LINK` options; the first is the one the Register button leads to) is the bar and the sheet's.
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

function useRegistrationOptionsRead<T>(
  eventId: string | null | undefined,
  locale: string,
  select: (options: RegistrationOptionsRead) => T,
  keepAcrossEvents: boolean,
) {
  return useQuery<RegistrationOptionsRead, Error, T>({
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
        return data.registrationOptions;
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", forwardAbort);
      }
    },
    select,
    enabled: Boolean(eventId),
    retry: 1,
    retryDelay: 300,
    staleTime: 0,
    // A locale switch changes the key: keep the previous options on screen (a held number stays) until the new ones arrive. A reader that
    // outlives a change of event (the bar) keeps them only for the SAME event: another event's Register link must never show on this one.
    placeholderData: keepAcrossEvents
      ? keepPreviousData
      : (previous, previousQuery) => ((previousQuery?.queryKey[1] as { eventId?: string } | undefined)?.eventId === eventId ? previous : undefined),
    refetchOnWindowFocus: false,
    // An error is treated as "no options": the page works without the section.
    throwOnError: false,
  });
}

/** The contact section's reader: WHATSAPP and PHONE options. It is remounted per event (`key={eventId}`), so it may keep previous data. */
export function useRegistrationContactOptions(eventId: string | null | undefined, locale: string) {
  return useRegistrationOptionsRead<RegistrationContactOption[]>(eventId, locale, selectContactOptions, true);
}

/**
 * Story 12.6: the bar's and the sheet's reader: every `LINK` option, ordered, from the SAME request (same key). It never carries another event's
 * options across Next and Previous (`keepAcrossEvents` is false), so the sheet can never show a stale event's rows.
 */
export function useRegisterOptions(eventId: string | null | undefined, locale: string) {
  return useRegistrationOptionsRead<RegisterSheetOption[]>(eventId, locale, selectRegisterOptions, false);
}
