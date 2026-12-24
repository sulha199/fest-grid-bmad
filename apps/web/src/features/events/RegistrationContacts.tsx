"use client"

import { useCallback, useMemo } from "react"
import { useLocale, useTranslations } from "next-intl"
import { useQueryClient } from "@tanstack/react-query"
import { RegistrationContactSection, useCoarsePointer, type RegistrationContactSectionLabels } from "@festgrid/ui"
import { registrationContactOptionsKey, useRegistrationContactOptions } from "./use-registration-contact-options"
import { useRevealRegistrationContact } from "./use-reveal-registration-contact"

/** The unit of the static wait line: seconds below a minute, minutes below an hour, else hours (rounded up). */
export function pickWait(seconds: number): { unit: "Seconds" | "Minutes" | "Hours"; count: number } {
  if (seconds < 60) return { unit: "Seconds", count: seconds }
  if (seconds < 3600) return { unit: "Minutes", count: Math.ceil(seconds / 60) }
  return { unit: "Hours", count: Math.ceil(seconds / 3600) }
}

/**
 * "Contact the organizer" (Story 12.10 part B, B4.3): reads the WhatsApp and phone options after hydration and renders the props-only section
 * from `packages/ui`. Keyed by the event id by the caller, so Next and Previous never carry a revealed number to another event. The labels come
 * from the `RegistrationContact` namespace; the descriptor's own `label` and `whatsAppMessage` are data, not keys.
 */
export function RegistrationContacts({ eventId }: { eventId: string }) {
  const t = useTranslations("RegistrationContact")
  const locale = useLocale()
  const uiLocale = locale === "en" ? "en" : "id"
  const queryClient = useQueryClient()
  const isCoarsePointer = useCoarsePointer()
  const { data } = useRegistrationContactOptions(eventId, uiLocale)
  const { reveal, onRevealed } = useRevealRegistrationContact()

  const onUnavailable = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: registrationContactOptionsKey(eventId, uiLocale) })
  }, [queryClient, eventId, uiLocale])

  const labels = useMemo<RegistrationContactSectionLabels>(
    () => ({
      sectionHeading: t("sectionHeading"),
      contactsButton: (count: number) => t("contactsButton", { count }),
      sheetSubtitle: (count: number) => t("sheetSubtitle", { count }),
      sheetDescription: t("sheetDescription"),
      sheetClose: t("sheetClose"),
      closeDialog: t("sheetClose"),
      primaryMark: t("primaryMark"),
      primaryWhatsApp: t("primaryWhatsApp"),
      primaryPhone: t("primaryPhone"),
      numbered: (n: number) => t("numbered", { n }),
      trustLine: t("trustLine"),
      typeWhatsApp: t("typeWhatsApp"),
      typePhone: t("typePhone"),
      numberHidden: t("numberHidden"),
      whatsAppAction: t("whatsAppAction"),
      showNumber: t("showNumber"),
      revealing: t("revealing"),
      retry: t("retry"),
      rateLimited: t("rateLimited"),
      rateLimitedIn: (seconds: number) => {
        const { unit, count } = pickWait(seconds)
        return t(`rateLimited${unit}`, { count })
      },
      unavailable: t("unavailable"),
      revealError: t("revealError"),
      invalidNumber: t("revealError"),
      phoneNumberLabel: t("phoneNumberLabel"),
      copyNumber: t("copyNumber"),
      copied: t("copied"),
      copyFailed: t("copyFailed"),
      callAction: t("callAction"),
      hideNumber: t("hideNumber"),
      previewTitle: t("previewTitle"),
      previewDescription: t("previewDescription"),
      previewMessageLabel: t("previewMessageLabel"),
      openWhatsApp: t("openWhatsApp"),
      opensInNewTab: t("opensInNewTab"),
      cancel: t("cancel"),
    }),
    [t]
  )

  // An empty list reaches the section too: it renders nothing for it, except after UNAVAILABLE removed the last tile (heading and status line stay).
  if (!data) return null
  return (
    <RegistrationContactSection
      options={data}
      labels={labels}
      reveal={reveal}
      onRevealed={onRevealed}
      // The same closed `?lang=en|id` as the previewed message (owner answer 6); no text, no number, no wa.me.
      goHref={(optionId) => `/go/${optionId}?lang=${uiLocale}`}
      isCoarsePointer={isCoarsePointer}
      onUnavailable={onUnavailable}
      messageLang={uiLocale}
    />
  )
}
