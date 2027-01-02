"use client";

import React, { useState, useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BlockingLoader, CorrectionForm, type CorrectionFormLabels, type ValidationErrorItem } from "@festgrid/ui";
import { graphqlClient } from "@/lib/graphql-client";
import { useSubmitCorrectionMutation, EventCategory, EventType, CorrectionSource } from "@/generated/graphql";
import { toast } from "sonner";
import { ClientError } from "graphql-request";
import { useQueryClient } from "@tanstack/react-query";
import { usePostHog } from "@festgrid/analytics";
import { withoutHeldInputValues } from "@festgrid/shared-types";
import { validateProposedEventCorrection } from "@/lib/validation/proposed-event-correction.schema";
import { Link } from "@/i18n/navigation";
import { AiAssistedCorrectionTrigger } from "./ai-assisted-correction-trigger";
import { useEventLinksForCorrection } from "./use-event-links-for-correction";

interface CorrectionDialogProps {
  isOpen: boolean;
  onClose: () => void;
  /** Only a moderator can hold an API key, so only a moderator is pointed to the key settings. */
  isModerator?: boolean;
  event: {
    id: string;
    eventName: string;
    description?: string | null;
    location?: string | null;
    imageUrl?: string | null;
    sourcePostUrl?: string | null;
    originalPostUrl?: string | null;
    organizerName?: string | null;
    contactInfo?: string | null;
    types?: EventType[] | null;
    categories?: EventCategory[] | null;
    sourceSocialMediaAccountProfile?: {
      accountType?: string | null;
    } | null;
    schedules: Array<{
      id: string;
      isMainSchedule: boolean;
      eventStartDate: string;
      eventEndDate?: string | null;
      eventStartTime?: string | null;
      eventEndTime?: string | null;
      title?: string | null;
      performers?: string[] | null;
      location?: string | null;
      ticketPrice?: string | null;
    }>;
  };
}

export function CorrectionDialog({ isOpen, onClose, isModerator = false, event }: CorrectionDialogProps) {
  const t = useTranslations("EventCorrectionForm");
  const tAi = useTranslations("AiAssistedCorrection");
  const tType = useTranslations("EventType");
  const tCategory = useTranslations("EventCategory");
  const queryClient = useQueryClient();
  const posthog = usePostHog();

  const [validationErrors, setValidationErrors] = useState<ValidationErrorItem[]>([]);

  const { mutateAsync: submitCorrection, isPending } = useSubmitCorrectionMutation(graphqlClient);

  // Map option list. Story 11.28: HELD_INPUT_ENUM_VALUES is empty, so nothing is held and every enum value is offered; the second
  // argument (a value the event already carries) is a no-op while nothing is held, kept so a held value could come back (AC 1).
  const typeOptions = withoutHeldInputValues(Object.values(EventType), event.types ?? []).map((val) => ({
    value: val,
    label: tType(val) || val,
  }));

  const categoryOptions = withoutHeldInputValues(Object.values(EventCategory), event.categories ?? []).map((val) => ({
    value: val,
    label: tCategory(val) || val,
  }));

  // Build initial values from event
  const mainSchedule = event.schedules.find((s) => s.isMainSchedule);
  const eventInitialValues = {
    eventName: event.eventName,
    types: (event.types || []) as any,
    categories: (event.categories || []) as any,
    location: event.location || "",
    organizerName: event.organizerName || "",
    contactInfo: event.contactInfo || "",
    description: event.description || "",
    schedules: mainSchedule
      ? [
          {
            id: mainSchedule.id,
            isMainSchedule: true,
            eventStartDate: mainSchedule.eventStartDate,
            eventEndDate: mainSchedule.eventEndDate || undefined,
            eventStartTime: mainSchedule.eventStartTime || undefined,
            eventEndTime: mainSchedule.eventEndTime || undefined,
            title: mainSchedule.title || undefined,
            performers: mainSchedule.performers || undefined,
            location: mainSchedule.location || undefined,
            ticketPrice: mainSchedule.ticketPrice || undefined,
          },
        ]
      : [],
    // Story 12.4 part B: the public event no longer carries the stored URLs; the links are seeded from the gated read (see `linksPhase`).
    links: [] as { url: string; label?: string }[],
  };

  const [formKey, setFormKey] = useState(0);
  const [formValues, setFormValues] = useState(eventInitialValues);
  const [hasExtracted, setHasExtracted] = useState(false);

  // Story 12.4 part B (AC 12, owner answers Q6 and Q10, gate conditions): the form is seeded with the stored links from the gated read
  // `eventLinksForCorrection` (raw label), never from the public event. The phase LATCHES at the first answer of a dialog opening:
  //  - pending: the whole form is disabled (only closing stays possible); nothing can be typed before the remount, so no edit is lost;
  //  - ready:   the first successful read seeded the links and the form remounted once (formKey + 1); from then on a refetch (success or
  //             failure) or an event refetch never remounts the form, overwrites typed edits, locks the links field or drops `links`;
  //  - failed:  the links field stays locked and a submit never carries `links` (links stay unchanged); the other fields are enabled.
  const [linksPhase, setLinksPhase] = useState<"pending" | "ready" | "failed">("pending");
  const linksRead = useEventLinksForCorrection(event.id, isOpen);

  // The latest event for the open effect below, without making an event refetch re-run it (that reset wiped typed edits and the seed).
  const eventInitialValuesRef = useRef(eventInitialValues);
  eventInitialValuesRef.current = eventInitialValues;

  useEffect(() => {
    if (isOpen) {
      setFormValues(eventInitialValuesRef.current);
      setHasExtracted(false);
      setLinksPhase("pending");
      setFormKey((k) => k + 1);
    } else {
      // Raw URLs are not kept after the dialog closes, and the next opening must not start from the last opening's answer.
      queryClient.removeQueries({ queryKey: ["getEventLinksForCorrection"] });
    }
    // `event.id` (not `event`): a different event re-seeds, a refetch of the same event never resets typed edits or the seed.
  }, [isOpen, event.id, queryClient]);

  useEffect(() => {
    // Only a settled read counts: right after a remount the cache can still hold the previous mount's answer while a fresh read is in flight.
    if (!isOpen || linksPhase !== "pending" || linksRead.isFetching) return;
    if (linksRead.isSuccess) {
      const seed = linksRead.data.map((l) => ({ url: l.url, label: l.label ?? undefined }));
      setFormValues((prev) => ({ ...prev, links: seed }));
      setFormKey((k) => k + 1);
      setLinksPhase("ready");
    } else if (linksRead.isError) {
      setLinksPhase("failed");
    }
  }, [isOpen, linksPhase, linksRead.isFetching, linksRead.isSuccess, linksRead.isError, linksRead.data]);

  const handleExtracted = (data: any) => {
    setFormValues((prev) => ({
      ...data,
      // An extraction may carry links; they replace the stored ones only when the stored links were read (otherwise the form does not know
      // what it would replace, and `links` is never sent anyway).
      // An extraction without links keeps the seeded stored links (otherwise the form shows none and a link added later replaces all of them).
      links: linksPhase === "ready" ? (data.links ?? prev.links) : undefined,
      schedules: [
        {
          ...data.schedules[0],
          id: prev.schedules[0]?.id,
        },
      ],
    }));
    setHasExtracted(true);
    setFormKey((k) => k + 1);
    posthog.capture("event_correction_ai_extraction_succeeded", { eventId: event.id });
  };

  const aiAssistedLabels = {
    triggerButtonLabel: tAi("triggerButtonLabel") || "AI-Assisted Correction",
    urlInputLabel: tAi("urlInputLabel") || "Social media post URL",
    urlInputPlaceholder: tAi("urlInputPlaceholder") || "Paste link here...",
    extractButtonLabel: tAi("extractButtonLabel") || "Extract",
    extractingAnnouncement: tAi("extractingAnnouncement") || "Extracting...",
    stillProcessing: tAi("stillProcessing") || "Still working on it...",
    errorNotFound: tAi("errorNotFound") || "Not found",
    errorUnsupportedPlatform: tAi("errorUnsupportedPlatform") || "Unsupported platform",
    // Reading a new post link runs on the viewer's own key; everyone else is told it is not available to them.
    errorNoApiKey: isModerator
      ? tAi.rich("errorNoApiKey", {
          link: (chunks) => <Link href="/settings/account?tab=api-keys" className="underline font-semibold">{chunks}</Link>
        })
      : tAi("errorNewPostUnavailable"),
    errorScrapeFailed: tAi("errorScrapeFailed") || "Scrape failed",
    errorExtractionFailed: tAi("errorExtractionFailed") || "Extraction failed",
    // A viewer who is not a moderator has no key of their own, so "your quota" would be wrong for them.
    errorQuotaExhausted: tAi(isModerator ? "errorQuotaExhausted" : "errorAiUnavailable"),
    errorAccountNotScrapable: tAi("errorAccountNotScrapable") || "This post cannot be fetched",
    errorScrapeInProgress: tAi("errorScrapeInProgress") || "This post is being fetched right now. Try again in a moment.",
    // Story 17.3: the per-user daily cap on reading new post links.
    errorRateLimited: tAi("errorRateLimited"),
  };

  const labels: CorrectionFormLabels = {
    eventNameLabel: t("eventNameLabel") || "Event Name",
    typesLabel: t("typesLabel") || "Types",
    categoriesLabel: t("categoriesLabel") || "Categories",
    locationLabel: t("locationLabel") || "Location",
    organizerNameLabel: t("organizerNameLabel") || "Organizer Name",
    contactInfoLabel: t("contactInfoLabel") || "Contact Info",
    descriptionLabel: t("descriptionLabel") || "Description",
    scheduleStartDateLabel: t("scheduleStartDateLabel") || "Start Date",
    scheduleEndDateLabel: t("scheduleEndDateLabel") || "End Date",
    scheduleStartTimeLabel: t("scheduleStartTimeLabel") || "Start Time",
    scheduleEndTimeLabel: t("scheduleEndTimeLabel") || "End Time",
    scheduleTitleLabel: t("scheduleTitleLabel") || "Schedule Title",
    schedulePerformersLabel: t("schedulePerformersLabel") || "Performers",
    scheduleLocationLabel: t("scheduleLocationLabel") || "Schedule Location",
    scheduleTicketPriceLabel: t("scheduleTicketPriceLabel") || "Ticket Price",
    submitButtonLabel: t("submitButtonLabel") || "Submit Correction",
    cancelButtonLabel: t("cancelButtonLabel") || "Cancel",
    unmatchedErrorFallbackLabel: t("unmatchedErrorFallbackLabel") || "Validation error",
    guardianPermissionCheckboxLabel:
      t("guardianPermissionCheckboxLabel") ||
      "I confirm I have parent/guardian permission if this includes a minor",
    linksLabel: t("linksLabel") || "Links",
    addLinkButtonLabel: t("addLinkButtonLabel") || "Add link",
    maxLinksReachedLabel: t("maxLinksReachedLabel") || "Maximum of 10 links reached",
    linkUrlLabel: (n: number) => t("linkUrlLabel", { number: n }) || `Link ${n} URL`,
    linkLabelLabel: (n: number) => t("linkLabelLabel", { number: n }) || `Link ${n} label (optional)`,
    removeLinkLabel: (n: number) => t("removeLinkLabel", { number: n }) || `Remove link ${n}`,
  };

  const linksDisabledHint =
    linksPhase === "pending"
      ? t("linksLoadingHint") || "Loading current links…"
      : linksPhase === "failed"
        ? t("linksUnavailableHint") || "Current links couldn't be loaded. Your other changes will still be saved; links stay unchanged."
        : undefined;

  const handleSubmit = async (data: any, guardianPermissionConfirmed: boolean) => {
    // The form is disabled while the stored links are being read; a submit that still arrives (an Enter key) is ignored.
    if (linksPhase === "pending") return;
    setValidationErrors([]);

    // Client-side Zod check
    const clientErrors = validateProposedEventCorrection(data);
    if (clientErrors && clientErrors.length > 0) {
      setValidationErrors(clientErrors);
      return;
    }

    try {
      // Build proposedData variables conforming to schema input
      const proposedData = {
        eventName: data.eventName,
        types: data.types,
        categories: data.categories,
        location: data.location,
        organizerName: data.organizerName || undefined,
        contactInfo: data.contactInfo || undefined,
        description: data.description || undefined,
        schedules: data.schedules.map((s: any) => ({
          id: s.id || undefined,
          isMainSchedule: s.isMainSchedule,
          eventStartDate: s.eventStartDate,
          eventEndDate: s.eventEndDate || undefined,
          eventStartTime: s.eventStartTime || undefined,
          eventEndTime: s.eventEndTime || undefined,
          title: s.title || undefined,
          performers: s.performers || undefined,
          location: s.location || undefined,
          ticketPrice: s.ticketPrice || undefined,
        })),
        // Only a form seeded with the stored links may send `links` (Story 4.10 three-state rule); after a failed read they stay unchanged.
        links: linksPhase === "ready" ? data.links : undefined,
      };

      const response = await submitCorrection({
        eventId: event.id,
        proposedData,
        source: hasExtracted ? CorrectionSource.AiAssisted : CorrectionSource.Manual,
        guardianPermissionConfirmed,
      });

      if (response.submitCorrection.status === "applied") {
        // Patch query cache for getEventBySlug
        queryClient.setQueriesData<any>(
          { queryKey: ["getEventBySlug"] },
          (oldData: any) => {
            if (!oldData || !oldData.eventBySlug) return oldData;
            
            // Rebuild the schedules in old data
            const updatedSchedules = oldData.eventBySlug.schedules.map((s: any) => {
              if (s.isMainSchedule && proposedData.schedules[0]) {
                const propMain = proposedData.schedules[0];
                return {
                  ...s,
                  eventStartDate: propMain.eventStartDate,
                  eventEndDate: propMain.eventEndDate || null,
                  eventStartTime: propMain.eventStartTime || null,
                  eventEndTime: propMain.eventEndTime || null,
                  title: propMain.title || null,
                  performers: propMain.performers || null,
                  location: propMain.location || null,
                  ticketPrice: propMain.ticketPrice || null,
                };
              }
              return s;
            });

            return {
              ...oldData,
              eventBySlug: {
                ...oldData.eventBySlug,
                eventName: proposedData.eventName,
                types: proposedData.types,
                categories: proposedData.categories,
                location: proposedData.location,
                organizerName: proposedData.organizerName || null,
                contactInfo: proposedData.contactInfo || null,
                description: proposedData.description || null,
                schedules: updatedSchedules,
              },
            };
          }
        );

        // Story 12.4 part B: the public event carries opaque link descriptors (id, safe label, host), never the submitted URLs, so a changed
        // list is refetched instead of being written into the cache.
        if (proposedData.links !== undefined) {
          queryClient.invalidateQueries({ queryKey: ["getEventBySlug"] });
        }

        posthog.capture("event_correction_submitted", {
          eventId: event.id,
          correctionId: response.submitCorrection.id,
          source: hasExtracted ? "ai_assisted" : "manual",
        });

        toast.success(t("successToast") || "Correction submitted successfully");
        onClose();
      } else if (response.submitCorrection.status === "awaiting_verification") {
        // Story 3.6k (AC2, AC3, AC5): non-performer data was still applied immediately,
        // but performer names were suppressed pending guardian verification -- patch the
        // cache the same way as "applied", except the main schedule's performers must
        // reflect what was actually persisted (null), never what the user typed.
        queryClient.setQueriesData<any>(
          { queryKey: ["getEventBySlug"] },
          (oldData: any) => {
            if (!oldData || !oldData.eventBySlug) return oldData;

            const updatedSchedules = oldData.eventBySlug.schedules.map((s: any) => {
              if (s.isMainSchedule && proposedData.schedules[0]) {
                const propMain = proposedData.schedules[0];
                return {
                  ...s,
                  eventStartDate: propMain.eventStartDate,
                  eventEndDate: propMain.eventEndDate || null,
                  eventStartTime: propMain.eventStartTime || null,
                  eventEndTime: propMain.eventEndTime || null,
                  title: propMain.title || null,
                  performers: null,
                  location: propMain.location || null,
                  ticketPrice: propMain.ticketPrice || null,
                };
              }
              return s;
            });

            return {
              ...oldData,
              eventBySlug: {
                ...oldData.eventBySlug,
                eventName: proposedData.eventName,
                types: proposedData.types,
                categories: proposedData.categories,
                location: proposedData.location,
                organizerName: proposedData.organizerName || null,
                contactInfo: proposedData.contactInfo || null,
                description: proposedData.description || null,
                schedules: updatedSchedules,
              },
            };
          }
        );

        // Story 12.4 part B: the public event carries opaque link descriptors (id, safe label, host), never the submitted URLs, so a changed
        // list is refetched instead of being written into the cache.
        if (proposedData.links !== undefined) {
          queryClient.invalidateQueries({ queryKey: ["getEventBySlug"] });
        }

        posthog.capture("event_correction_submitted", {
          eventId: event.id,
          correctionId: response.submitCorrection.id,
          source: hasExtracted ? "ai_assisted" : "manual",
        });

        // Distinct, specific notice -- not the generic success toast -- reusing the
        // amber `pendingReview` styling (packages/ui/src/core/status-badge.tsx).
        toast(
          t("awaitingVerificationToast") ||
            "Correction saved, but performer names were withheld pending guardian verification.",
          {
            className:
              "bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-200",
          }
        );
        onClose();
      } else {
        // status: rejected
        if (response.submitCorrection.validationErrors) {
          setValidationErrors(response.submitCorrection.validationErrors as ValidationErrorItem[]);
        } else {
          toast.error(t("errorToast") || "An unexpected error occurred. Please try again.");
        }
      }
    } catch (err) {
      // Story 17.3: over the per-user daily cap. The dialog stays open, so what was typed is not lost.
      if (err instanceof ClientError && err.response?.errors?.[0]?.extensions?.code === "RATE_LIMITED") {
        toast.error(t("rateLimitedToast"));
        return;
      }
      toast.error(t("errorToast") || "An unexpected error occurred. Please try again.");
    }
  };

  return (
    <>
      <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader className="mb-4">
            <DialogTitle className="text-xl font-semibold">
              {t("dialogTitle") || "Correct Event Data"}
            </DialogTitle>
          </DialogHeader>
          <CorrectionForm
            key={formKey}
            initialValues={formValues}
            typeOptions={typeOptions}
            categoryOptions={categoryOptions}
            validationErrors={validationErrors}
            onSubmit={handleSubmit}
            onCancel={onClose}
            isSubmitting={isPending}
            isFormDisabled={linksPhase === "pending"}
            linksDisabled={linksPhase !== "ready"}
            linksDisabledHint={linksDisabledHint}
            labels={labels}
            headerActions={
              // Not offered while the stored links are being read: an extraction would remount the form and the seed would then replace it.
              linksPhase !== "pending" && event.sourceSocialMediaAccountProfile?.accountType !== 'CURATOR_GUIDE' ? (
                <AiAssistedCorrectionTrigger
                  labels={aiAssistedLabels}
                  onExtracted={handleExtracted}
                />
              ) : undefined
            }
          />
        </DialogContent>
      </Dialog>
      <BlockingLoader active={isPending} label={t("submittingAnnouncement") || "Submitting correction..."} />
    </>
  );
}
