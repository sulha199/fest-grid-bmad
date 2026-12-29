import React from "react";
import { render, screen, fireEvent, waitFor, cleanup, configure, getConfig } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach, beforeAll, afterAll } from "vitest";
import { CorrectionDialog } from "./correction-dialog";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { graphql, HttpResponse } from "msw";
import { setupServer } from "msw/node";

// Mock routers and posthog
const mockPosthogCapture = vi.fn();
vi.mock("@festgrid/analytics", () => ({
  usePostHog: () => ({
    capture: mockPosthogCapture,
  }),
}));

const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();
const mockToastGeneric = vi.fn();
vi.mock("sonner", () => ({
  toast: Object.assign(
    (msg: string, opts?: any) => mockToastGeneric(msg, opts),
    {
      success: (msg: string) => mockToastSuccess(msg),
      error: (msg: string) => mockToastError(msg),
    }
  ),
}));

vi.mock("next-intl", () => {
  const useTranslations = (namespace: string) => {
    const t = (key: string) => `${namespace}.${key}`;
    t.rich = (key: string, values?: any) => {
      if (values && values.link) {
        return values.link(`${namespace}.${key}`);
      }
      return `${namespace}.${key}`;
    };
    return t;
  };
  return {
    useTranslations,
    useLocale: () => "en",
  };
});

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href, className }: any) => <a href={href} className={className}>{children}</a>,
}));

const mockEvent = {
  id: "evt_1",
  eventName: "Test Event",
  description: "Event description text",
  location: "Main Stage Location",
  organizerName: "Fest Co",
  contactInfo: "contact@fest.co",
  types: ["FESTIVAL"] as any[],
  categories: ["MUSIC"] as any[],
  schedules: [
    {
      id: "sched_1",
      isMainSchedule: true,
      eventStartDate: "2026-08-10",
      eventEndDate: "2026-08-12",
      eventStartTime: "10:00",
      eventEndTime: "22:00",
      title: "Main Stage",
      performers: ["Artist A"],
      location: "Main Stage Location",
      ticketPrice: "$50",
    },
    {
      id: "sched_2",
      isMainSchedule: false,
      eventStartDate: "2026-08-11",
      title: "Side Stage",
    },
  ],
};

let mockResponseStatus = "applied";
let mockResponseErrors: any = null;
let mockGuardianPermissionConfirmedResponse = false;
let capturedMutationVariables: any = null;

// Story 12.4 part B: the gated read of the stored links (raw label, full URL) that seeds the form.
type StoredLink = { url: string; label: string | null };
let linksReadAnswer: { kind: "ok"; links: StoredLink[] } | { kind: "error" } = { kind: "ok", links: [] };
let linksReadHold: Promise<void> | null = null;
let linksReadCalls = 0;

const api = graphql.link("*/api/graphql")

const handlers = [
  api.query("getEventLinksForCorrection", async () => {
    linksReadCalls += 1;
    if (linksReadHold) await linksReadHold;
    if (linksReadAnswer.kind === "error") {
      return HttpResponse.json({ errors: [{ message: "Links read failed" }] });
    }
    return HttpResponse.json({ data: { eventLinksForCorrection: linksReadAnswer.links } });
  }),
  api.mutation("submitCorrection", ({ variables }) => {
    capturedMutationVariables = variables;
    if (mockResponseStatus === "error") {
      return HttpResponse.json({ errors: [{ message: "Network Error" }] });
    }
    return HttpResponse.json({
      data: {
        submitCorrection: {
          id: "corr_123",
          status: mockResponseStatus,
          guardianPermissionConfirmed: mockGuardianPermissionConfirmedResponse,
          validationErrors: mockResponseErrors,
        },
      },
    });
  }),
];

const server = setupServer(...handlers);

describe("CorrectionDialog", () => {
  let queryClient: QueryClient;
  const handleClose = vi.fn();

  // FIND-261212-qg5: on a loaded 2-core CI runner one `findByRole`/`getByRole` poll in the open dialog costs hundreds of
  // milliseconds (about 15 ms unloaded; jsdom computes the accessible name and visibility of every element), so the default
  // 1000 ms wait ran out before the trigger button was found, always in the first test that looks it up ("Unable to find
  // role=button"). The dialog was rendered and the read had answered; only the waiting budget was too short. 4000 ms stays
  // under the 5000 ms test timeout, so a real failure still reports the missing element instead of a bare test timeout.
  const defaultAsyncUtilTimeout = getConfig().asyncUtilTimeout;

  beforeAll(() => {
    configure({ asyncUtilTimeout: 4000 });
    server.listen({ onUnhandledRequest: "bypass" });
  });

  afterAll(() => {
    server.close();
    configure({ asyncUtilTimeout: defaultAsyncUtilTimeout });
  });

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    mockResponseStatus = "applied";
    mockResponseErrors = null;
    mockGuardianPermissionConfirmedResponse = false;
    capturedMutationVariables = null;
    linksReadAnswer = { kind: "ok", links: [] };
    linksReadHold = null;
    linksReadCalls = 0;
    mockPosthogCapture.mockClear();
    mockToastSuccess.mockClear();
    mockToastError.mockClear();
    mockToastGeneric.mockClear();
    handleClose.mockClear();
  });

  afterEach(() => {
    cleanup();
    queryClient.clear();
    vi.clearAllMocks();
    document.body.innerHTML = "";
  });

  // The form is disabled until the gated read of the stored links answers (Story 12.4 part B), so a test that types or submits waits for it.
  const waitForFormReady = async () => {
    expect(await screen.findByRole("heading", { name: "EventCorrectionForm.dialogTitle" })).toBeInTheDocument();
    await waitFor(() => expect(document.getElementById("eventName")).toBeEnabled());
  };

  const renderComponent = (isOpen = true) => {
    return render(
      <QueryClientProvider client={queryClient}>
        <CorrectionDialog isOpen={isOpen} onClose={handleClose} event={mockEvent as any} />
      </QueryClientProvider>
    );
  };

  it("pre-fills from initial values (organizerName/contactInfo/main-schedule-only)", async () => {
    renderComponent();

    // Wait for portal to mount
    await waitForFormReady();

    expect(document.getElementById("eventName")).toHaveValue("Test Event");
    expect(document.getElementById("organizerName")).toHaveValue("Fest Co");
    expect(document.getElementById("contactInfo")).toHaveValue("contact@fest.co");
    expect(document.getElementById("description")).toHaveValue("Event description text");
    expect(document.getElementById("location")).toHaveValue("Main Stage Location");
    
    // Main schedule dates
    expect(document.getElementById("scheduleStartDate")).toHaveValue("2026-08-10");
    expect(document.getElementById("scheduleEndDate")).toHaveValue("2026-08-12");
    expect(document.getElementById("scheduleStartTime")).toHaveValue("10:00");
    expect(document.getElementById("scheduleEndTime")).toHaveValue("22:00");
    expect(document.getElementById("scheduleTitle")).toHaveValue("Main Stage");
    expect(document.getElementById("schedulePerformers")).toHaveValue("Artist A");
    expect(document.getElementById("scheduleTicketPrice")).toHaveValue("$50");

    // Side Stage is not main, so should NOT be in the form fields
    expect(screen.queryByDisplayValue("Side Stage")).not.toBeInTheDocument();
  });

  it("Zod failure blocks the mutation and shows inline errors", async () => {
    renderComponent();

    // Wait for portal to mount
    await waitForFormReady();

    // Trigger validation error by clearing event name
    const eventNameInput = document.getElementById("eventName") as HTMLInputElement;
    fireEvent.change(eventNameInput, { target: { value: "" } });

    const form = document.querySelector("form") as HTMLFormElement;
    fireEvent.submit(form);

    // Should find the Zod error message
    expect(await screen.findByText("Event name is required")).toBeInTheDocument();
    expect(handleClose).not.toHaveBeenCalled();
  });

  it("Zod date-time consistency failure blocks mutation", async () => {
    renderComponent();

    // Wait for portal to mount
    await waitForFormReady();

    // End date earlier than start date
    const endDateInput = document.getElementById("scheduleEndDate") as HTMLInputElement;
    fireEvent.change(endDateInput, { target: { value: "2026-08-09" } });

    const form = document.querySelector("form") as HTMLFormElement;
    fireEvent.submit(form);

    expect(await screen.findByText("Event end date must not be earlier than start date")).toBeInTheDocument();
    expect(handleClose).not.toHaveBeenCalled();
  });

  it("handles successful applied submission", async () => {
    renderComponent();

    // Wait for portal to mount
    await waitForFormReady();

    const form = document.querySelector("form") as HTMLFormElement;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(handleClose).toHaveBeenCalled();
      expect(mockPosthogCapture).toHaveBeenCalledWith("event_correction_submitted", {
        eventId: "evt_1",
        correctionId: "corr_123",
        source: "manual",
      });
    });
  });

  it("handles rejected submission with validationErrors", async () => {
    mockResponseStatus = "rejected";
    mockResponseErrors = [{ field: "eventName", message: "Rejected Event Name" }];

    renderComponent();

    // Wait for portal to mount
    await waitForFormReady();

    const form = document.querySelector("form") as HTMLFormElement;
    fireEvent.submit(form);

    // Should stay open and show rejected error inline
    expect(await screen.findByText("Rejected Event Name")).toBeInTheDocument();
    expect(handleClose).not.toHaveBeenCalled();
    expect(mockPosthogCapture).not.toHaveBeenCalled();
  });

  it("says the daily limit is reached when a submission is refused with RATE_LIMITED, and stays open", async () => {
    // `once`: this file does not reset handlers between tests.
    server.use(
      api.mutation("submitCorrection", () => HttpResponse.json({ errors: [{ message: "limit reached", extensions: { code: "RATE_LIMITED" } }] }), {
        once: true,
      })
    );
    renderComponent();
    await waitForFormReady();

    fireEvent.submit(document.querySelector("form") as HTMLFormElement);

    await waitFor(() => expect(mockToastError).toHaveBeenCalledWith("EventCorrectionForm.rateLimitedToast"));
    expect(mockToastError).toHaveBeenCalledTimes(1);
    expect(handleClose).not.toHaveBeenCalled();
  });

  it("handles successful AI extraction, overwrites fields except main schedule id, and submits with source: 'ai_assisted'", async () => {
    // Story 4.2b -- two-step contract: the mutation starts a job, extractionJob is polled.
    const mockExtractedData = {
      eventName: "Extracted Event Name",
      types: ["CONCERT"],
      categories: ["MUSIC"],
      location: "Extracted Location",
      organizerName: "Extracted Org",
      contactInfo: "extracted@org.com",
      description: "Extracted Desc",
      schedules: [
        {
          isMainSchedule: true,
          eventStartDate: "2026-11-20",
          eventEndDate: "2026-11-22",
          eventStartTime: "12:00",
          eventEndTime: "21:00",
          title: "Extracted Stage",
          performers: ["Extracted Artist"],
          location: "Extracted Sched Loc",
          ticketPrice: "$99",
        },
      ],
    };

    server.use(
      api.mutation("extractEventDataFromUrl", () => {
        return HttpResponse.json({
          data: { extractEventDataFromUrl: { jobId: "job-dialog-1", data: null, errorCode: null, errorMessage: null } },
        });
      }),
      api.query("extractionJob", () => {
        return HttpResponse.json({
          data: { extractionJob: { status: "SUCCEEDED", data: mockExtractedData, errorCode: null, errorMessage: null } },
        });
      })
    );

    renderComponent();

    // Find trigger button and click it
    const triggerBtn = await screen.findByRole("button", { name: "AiAssistedCorrection.triggerButtonLabel" });
    fireEvent.click(triggerBtn);

    // Paste URL and extract
    const input = await screen.findByLabelText("AiAssistedCorrection.urlInputLabel");
    fireEvent.change(input, { target: { value: "https://instagram.com/p/123" } });

    const extractBtn = screen.getByRole("button", { name: "AiAssistedCorrection.extractButtonLabel" });
    fireEvent.click(extractBtn);

    // Wait for form fields to be updated
    await waitFor(() => {
      expect(document.getElementById("eventName")).toHaveValue("Extracted Event Name");
      expect(document.getElementById("location")).toHaveValue("Extracted Location");
    });

    // Now submit the form
    const form = document.querySelector("form") as HTMLFormElement;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(handleClose).toHaveBeenCalled();
      expect(mockPosthogCapture).toHaveBeenCalledWith("event_correction_ai_extraction_succeeded", {
        eventId: "evt_1",
      });
      expect(mockPosthogCapture).toHaveBeenCalledWith("event_correction_submitted", {
        eventId: "evt_1",
        correctionId: "corr_123",
        source: "ai_assisted",
      });
    });
  });

  // Only a moderator can add an API key, so nobody else is told about "your key".
  it.each([
    ["NO_API_KEY", true, "AiAssistedCorrection.errorNoApiKey", "/settings/account?tab=api-keys"],
    ["NO_API_KEY", false, "AiAssistedCorrection.errorNewPostUnavailable", null],
    ["QUOTA_EXHAUSTED", true, "AiAssistedCorrection.errorQuotaExhausted", null],
    ["QUOTA_EXHAUSTED", false, "AiAssistedCorrection.errorAiUnavailable", null],
    ["RATE_LIMITED", false, "AiAssistedCorrection.errorRateLimited", null],
  ])("a %s refusal with isModerator=%s shows its own message", async (errorCode, isModerator, message, href) => {
    server.use(
      api.mutation("extractEventDataFromUrl", () =>
        HttpResponse.json({
          data: { extractEventDataFromUrl: { jobId: null, data: null, errorCode, errorMessage: "refused" } },
        })
      )
    );

    render(
      <QueryClientProvider client={queryClient}>
        <CorrectionDialog isOpen={true} isModerator={isModerator} onClose={handleClose} event={mockEvent as any} />
      </QueryClientProvider>
    );
    await waitForFormReady();

    fireEvent.click(await screen.findByRole("button", { name: "AiAssistedCorrection.triggerButtonLabel" }));
    fireEvent.change(await screen.findByLabelText("AiAssistedCorrection.urlInputLabel"), { target: { value: "https://instagram.com/p/123" } });
    fireEvent.click(screen.getByRole("button", { name: "AiAssistedCorrection.extractButtonLabel" }));

    const shown = await screen.findByText(message);
    expect(shown.closest("a")?.getAttribute("href") ?? null).toBe(href);
  });

  it("hides the AI-assisted trigger for CURATOR_GUIDE accounts (AC2 / Task 6)", async () => {
    const curatorEvent = {
      ...mockEvent,
      sourceSocialMediaAccountProfile: {
        accountType: 'CURATOR_GUIDE',
      },
    };

    render(
      <QueryClientProvider client={queryClient}>
        <CorrectionDialog isOpen={true} onClose={handleClose} event={curatorEvent as any} />
      </QueryClientProvider>
    );

    await waitForFormReady();

    expect(screen.queryByRole("button", { name: "AiAssistedCorrection.triggerButtonLabel" })).not.toBeInTheDocument();
  });

  describe("awaiting_verification branch (Story 3.6k)", () => {
    it("includes guardianPermissionConfirmed in the mutation variables", async () => {
      renderComponent();

      await waitForFormReady();

      const checkbox = screen.getByLabelText("EventCorrectionForm.guardianPermissionCheckboxLabel");
      fireEvent.click(checkbox);

      const form = document.querySelector("form") as HTMLFormElement;
      fireEvent.submit(form);

      await waitFor(() => {
        expect(capturedMutationVariables?.guardianPermissionConfirmed).toBe(true);
      });
    });

    it("patches the cache with performers: null (not the submitted value) and shows the distinct awaiting-verification notice, not the generic success toast", async () => {
      mockResponseStatus = "awaiting_verification";
      mockGuardianPermissionConfirmedResponse = true;

      const queryKey = ["getEventBySlug", { slug: "test-event" }];
      queryClient.setQueryData(queryKey, {
        eventBySlug: {
          eventName: mockEvent.eventName,
          types: mockEvent.types,
          categories: mockEvent.categories,
          location: mockEvent.location,
          organizerName: mockEvent.organizerName,
          contactInfo: mockEvent.contactInfo,
          description: mockEvent.description,
          schedules: mockEvent.schedules,
        },
      });

      renderComponent();

      await waitForFormReady();

      const performersInput = document.getElementById("schedulePerformers") as HTMLInputElement;
      fireEvent.change(performersInput, { target: { value: "Aisyah, Budi" } });

      const form = document.querySelector("form") as HTMLFormElement;
      fireEvent.submit(form);

      await waitFor(() => {
        expect(handleClose).toHaveBeenCalled();
      });

      // Distinct notice shown, not the generic success toast.
      expect(mockToastGeneric).toHaveBeenCalledWith(
        "EventCorrectionForm.awaitingVerificationToast",
        expect.objectContaining({
          className: expect.stringContaining("amber"),
        })
      );
      expect(mockToastSuccess).not.toHaveBeenCalled();

      // Cache patch reflects what was actually persisted (null), never the submitted value.
      const patched = queryClient.getQueryData<any>(queryKey);
      const mainSchedule = patched.eventBySlug.schedules.find((s: any) => s.isMainSchedule);
      expect(mainSchedule.performers).toBeNull();
    });
  });

  describe("links (Story 4.10, seeded from the gated read since Story 12.4 part B)", () => {
    it("round-trips the stored links through the seed and handleSubmit's proposedData, and refetches the event instead of patching links into the cache", async () => {
      linksReadAnswer = { kind: "ok", links: [{ url: "https://existing.example.com", label: "Existing" }] };

      const queryKey = ["getEventBySlug", { slug: "test-event" }];
      const descriptors = [{ id: "el_existing", label: "Existing", host: "existing.example.com" }];
      queryClient.setQueryData(queryKey, {
        eventBySlug: {
          eventName: mockEvent.eventName,
          types: mockEvent.types,
          categories: mockEvent.categories,
          location: mockEvent.location,
          organizerName: mockEvent.organizerName,
          contactInfo: mockEvent.contactInfo,
          description: mockEvent.description,
          schedules: mockEvent.schedules,
          links: descriptors,
        },
      });
      const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

      renderComponent();
      await waitForFormReady();

      // Seeded from the gated read (AC 12), not from the public event.
      await waitFor(() => expect(document.getElementById("links-url-0")).toHaveValue("https://existing.example.com"));
      expect(document.getElementById("links-label-0")).toHaveValue("Existing");

      fireEvent.submit(document.querySelector("form") as HTMLFormElement);
      await waitFor(() => expect(handleClose).toHaveBeenCalled());

      expect(capturedMutationVariables?.proposedData?.links).toEqual([{ url: "https://existing.example.com", label: "Existing" }]);

      // The cache patch no longer writes `{url,label}` into the public event: the descriptors stay as the API gave them and a refetch is asked for.
      const patched = queryClient.getQueryData<any>(queryKey);
      expect(patched.eventBySlug.links).toEqual(descriptors);
      expect(patched.eventBySlug.eventName).toBe(mockEvent.eventName);
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["getEventBySlug"] });
    });

    it("does not ask for an event refetch when the submit carries no links", async () => {
      const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
      renderComponent();
      await waitForFormReady();
      fireEvent.submit(document.querySelector("form") as HTMLFormElement);
      await waitFor(() => expect(handleClose).toHaveBeenCalled());
      expect(capturedMutationVariables?.proposedData?.links).toBeUndefined();
      expect(invalidateSpy).not.toHaveBeenCalledWith({ queryKey: ["getEventBySlug"] });
    });
  });

  describe("gated read of the stored links (Story 12.4 part B, B-AC5)", () => {
    const submitForm = () => fireEvent.submit(document.querySelector("form") as HTMLFormElement);

    const holdRead = () => {
      let release!: () => void;
      linksReadHold = new Promise<void>((resolve) => {
        release = resolve;
      });
      return release;
    };

    it("while the read is pending the whole form is disabled with a status hint, closing stays possible, and a submit does nothing", async () => {
      const release = holdRead();
      renderComponent();
      expect(await screen.findByRole("heading", { name: "EventCorrectionForm.dialogTitle" })).toBeInTheDocument();

      expect(document.getElementById("eventName")).toBeDisabled();
      expect(document.getElementById("scheduleStartDate")).toBeDisabled();
      expect(screen.getByRole("button", { name: "EventCorrectionForm.submitButtonLabel" })).toBeDisabled();
      expect(screen.getByRole("group", { name: "EventCorrectionForm.linksLabel" })).toBeDisabled();
      expect(screen.getByRole("status")).toHaveTextContent("EventCorrectionForm.linksLoadingHint");
      // The AI-assisted trigger would remount the form; it is not offered until the read has answered.
      expect(screen.queryByRole("button", { name: "AiAssistedCorrection.triggerButtonLabel" })).not.toBeInTheDocument();

      submitForm();
      expect(capturedMutationVariables).toBeNull();

      const cancel = screen.getByRole("button", { name: "EventCorrectionForm.cancelButtonLabel" });
      expect(cancel).toBeEnabled();
      fireEvent.click(cancel);
      expect(handleClose).toHaveBeenCalledTimes(1);

      release();
    });

    it("test (b): data that arrives after the form mounted remounts the form with the real seed; a label that looks like a number is seeded intact", async () => {
      const release = holdRead();
      linksReadAnswer = {
        kind: "ok",
        links: [
          { url: "https://tickets.example.test/a", label: "+6280012345678" },
          { url: "https://tickets.example.test/b", label: "https://label-as-url.example.test" },
        ],
      };
      renderComponent();
      expect(await screen.findByRole("heading", { name: "EventCorrectionForm.dialogTitle" })).toBeInTheDocument();
      expect(document.getElementById("links-url-0")).toBeNull();

      release();
      await waitFor(() => expect(document.getElementById("links-url-1")).not.toBeNull());
      expect(document.getElementById("links-url-0")).toHaveValue("https://tickets.example.test/a");
      expect(document.getElementById("links-label-0")).toHaveValue("+6280012345678");
      expect(document.getElementById("links-label-1")).toHaveValue("https://label-as-url.example.test");
      expect(document.getElementById("eventName")).toBeEnabled();
      expect(screen.getByRole("group", { name: "EventCorrectionForm.linksLabel" })).toBeEnabled();
      expect(screen.queryByRole("status")).not.toBeInTheDocument();

      submitForm();
      await waitFor(() => expect(handleClose).toHaveBeenCalled());
      expect(capturedMutationVariables.proposedData.links).toEqual([
        { url: "https://tickets.example.test/a", label: "+6280012345678" },
        { url: "https://tickets.example.test/b", label: "https://label-as-url.example.test" },
      ]);
    });

    it("test (b): sends no `links: []` unless the user removed every seeded link; an event with no stored links sends none at all", async () => {
      renderComponent();
      await waitForFormReady();
      submitForm();
      await waitFor(() => expect(handleClose).toHaveBeenCalled());
      expect(capturedMutationVariables.proposedData.links).toBeUndefined();

      cleanup();
      handleClose.mockClear();
      capturedMutationVariables = null;
      linksReadAnswer = { kind: "ok", links: [{ url: "https://only.example.test/x", label: null }] };
      renderComponent();
      await waitForFormReady();
      await waitFor(() => expect(document.getElementById("links-url-0")).not.toBeNull());
      fireEvent.click(screen.getByRole("button", { name: "EventCorrectionForm.removeLinkLabel" }));
      submitForm();
      await waitFor(() => expect(handleClose).toHaveBeenCalled());
      expect(capturedMutationVariables.proposedData.links).toEqual([]);
    });

    it("test (a): when the read fails the links field stays disabled with a hint, the other fields are enabled, and a submit omits `links`", async () => {
      linksReadAnswer = { kind: "error" };
      renderComponent();
      await waitForFormReady();

      const group = screen.getByRole("group", { name: "EventCorrectionForm.linksLabel" });
      await waitFor(() => expect(group).toBeDisabled());
      expect(screen.getByRole("status")).toHaveTextContent("EventCorrectionForm.linksUnavailableHint");
      expect(group).toHaveAttribute("aria-describedby", screen.getByRole("status").id);
      expect(screen.getByRole("button", { name: "EventCorrectionForm.submitButtonLabel" })).toBeEnabled();

      fireEvent.change(document.getElementById("eventName") as HTMLInputElement, { target: { value: "Renamed Event" } });
      submitForm();
      await waitFor(() => expect(handleClose).toHaveBeenCalled());
      expect(capturedMutationVariables.proposedData.eventName).toBe("Renamed Event");
      expect(capturedMutationVariables.proposedData.links).toBeUndefined();
    });

    it("test (a): after a failed read an AI extraction that carries links does not make the submit send `links`", async () => {
      linksReadAnswer = { kind: "error" };
      server.use(
        api.mutation("extractEventDataFromUrl", () =>
          HttpResponse.json({ data: { extractEventDataFromUrl: { jobId: "job-links-1", data: null, errorCode: null, errorMessage: null } } })
        ),
        api.query("extractionJob", () =>
          HttpResponse.json({
            data: {
              extractionJob: {
                status: "SUCCEEDED",
                errorCode: null,
                errorMessage: null,
                data: {
                  eventName: "Extracted Event Name",
                  types: ["CONCERT"],
                  categories: ["MUSIC"],
                  location: "Extracted Location",
                  schedules: [{ isMainSchedule: true, eventStartDate: "2026-11-20" }],
                  links: [{ url: "https://extracted.example.test/x", label: "Extracted" }],
                },
              },
            },
          })
        )
      );
      renderComponent();
      await waitForFormReady();
      await waitFor(() => expect(screen.getByRole("group", { name: "EventCorrectionForm.linksLabel" })).toBeDisabled());

      fireEvent.click(await screen.findByRole("button", { name: "AiAssistedCorrection.triggerButtonLabel" }));
      fireEvent.change(await screen.findByLabelText("AiAssistedCorrection.urlInputLabel"), { target: { value: "https://instagram.com/p/123" } });
      fireEvent.click(screen.getByRole("button", { name: "AiAssistedCorrection.extractButtonLabel" }));
      await waitFor(() => expect(document.getElementById("eventName")).toHaveValue("Extracted Event Name"));

      submitForm();
      await waitFor(() => expect(handleClose).toHaveBeenCalled());
      expect(capturedMutationVariables.proposedData.eventName).toBe("Extracted Event Name");
      expect(capturedMutationVariables.proposedData.links).toBeUndefined();
    });

    it("review patch: with the links read, an AI extraction that carries no links keeps the seeded stored links in the form and the submit", async () => {
      linksReadAnswer = {
        kind: "ok",
        links: [
          { url: "https://seed.example.test/a", label: "A" },
          { url: "https://seed.example.test/b", label: "B" },
        ],
      };
      server.use(
        api.mutation("extractEventDataFromUrl", () =>
          HttpResponse.json({ data: { extractEventDataFromUrl: { jobId: "job-links-2", data: null, errorCode: null, errorMessage: null } } })
        ),
        api.query("extractionJob", () =>
          HttpResponse.json({
            data: {
              extractionJob: {
                status: "SUCCEEDED",
                errorCode: null,
                errorMessage: null,
                data: {
                  eventName: "Extracted Event Name",
                  types: ["CONCERT"],
                  categories: ["MUSIC"],
                  location: "Extracted Location",
                  schedules: [{ isMainSchedule: true, eventStartDate: "2026-11-20" }],
                },
              },
            },
          })
        )
      );
      renderComponent();
      await waitForFormReady();
      await waitFor(() => expect(document.getElementById("links-url-1")).not.toBeNull());

      fireEvent.click(await screen.findByRole("button", { name: "AiAssistedCorrection.triggerButtonLabel" }));
      fireEvent.change(await screen.findByLabelText("AiAssistedCorrection.urlInputLabel"), { target: { value: "https://instagram.com/p/123" } });
      fireEvent.click(screen.getByRole("button", { name: "AiAssistedCorrection.extractButtonLabel" }));
      await waitFor(() => expect(document.getElementById("eventName")).toHaveValue("Extracted Event Name"));

      expect(document.getElementById("links-url-0")).toHaveValue("https://seed.example.test/a");
      expect(document.getElementById("links-url-1")).toHaveValue("https://seed.example.test/b");
      submitForm();
      await waitFor(() => expect(handleClose).toHaveBeenCalled());
      expect(capturedMutationVariables.proposedData.links).toHaveLength(2);
    });

    describe("seed once per dialog opening (gate condition 3)", () => {
      const seedTwoLinks = () => {
        linksReadAnswer = {
          kind: "ok",
          links: [
            { url: "https://seed.example.test/a", label: "A" },
            { url: "https://seed.example.test/b", label: "B" },
          ],
        };
      };

      it("a refetch that succeeds with other data does not remount the form, overwrite typed edits or change the links", async () => {
        seedTwoLinks();
        renderComponent();
        await waitForFormReady();
        await waitFor(() => expect(document.getElementById("links-url-1")).not.toBeNull());

        fireEvent.change(document.getElementById("eventName") as HTMLInputElement, { target: { value: "Typed name" } });
        fireEvent.change(document.getElementById("links-url-0") as HTMLInputElement, { target: { value: "https://typed.example.test/a" } });

        linksReadAnswer = { kind: "ok", links: [{ url: "https://server-changed.example.test/z", label: "Z" }] };
        const callsBefore = linksReadCalls;
        await queryClient.refetchQueries({ queryKey: ["getEventLinksForCorrection"] });
        expect(linksReadCalls).toBeGreaterThan(callsBefore);

        expect(document.getElementById("eventName")).toHaveValue("Typed name");
        expect(document.getElementById("links-url-0")).toHaveValue("https://typed.example.test/a");
        expect(document.getElementById("links-url-1")).toHaveValue("https://seed.example.test/b");
        expect(document.getElementById("links-url-2")).toBeNull();
        expect(screen.getByRole("group", { name: "EventCorrectionForm.linksLabel" })).toBeEnabled();

        submitForm();
        await waitFor(() => expect(handleClose).toHaveBeenCalled());
        expect(capturedMutationVariables.proposedData.links).toEqual([
          { url: "https://typed.example.test/a", label: "A" },
          { url: "https://seed.example.test/b", label: "B" },
        ]);
      });

      it("a refetch that fails does not disable the links field, drop the edits or make the submit omit `links`", async () => {
        seedTwoLinks();
        renderComponent();
        await waitForFormReady();
        await waitFor(() => expect(document.getElementById("links-url-1")).not.toBeNull());

        fireEvent.change(document.getElementById("eventName") as HTMLInputElement, { target: { value: "Typed name" } });
        linksReadAnswer = { kind: "error" };
        await queryClient.refetchQueries({ queryKey: ["getEventLinksForCorrection"] });

        expect(document.getElementById("eventName")).toHaveValue("Typed name");
        expect(screen.getByRole("group", { name: "EventCorrectionForm.linksLabel" })).toBeEnabled();
        expect(screen.queryByRole("status")).not.toBeInTheDocument();

        submitForm();
        await waitFor(() => expect(handleClose).toHaveBeenCalled());
        expect(capturedMutationVariables.proposedData.links).toEqual([
          { url: "https://seed.example.test/a", label: "A" },
          { url: "https://seed.example.test/b", label: "B" },
        ]);
      });

      it("an event refetch while the dialog is open (a new event object) does not reset the form or wipe the seed", async () => {
        seedTwoLinks();
        const view = renderComponent();
        await waitForFormReady();
        await waitFor(() => expect(document.getElementById("links-url-1")).not.toBeNull());
        fireEvent.change(document.getElementById("eventName") as HTMLInputElement, { target: { value: "Typed name" } });

        view.rerender(
          <QueryClientProvider client={queryClient}>
            <CorrectionDialog isOpen={true} onClose={handleClose} event={{ ...mockEvent, eventName: "Server renamed it" } as any} />
          </QueryClientProvider>
        );

        expect(document.getElementById("eventName")).toHaveValue("Typed name");
        expect(document.getElementById("links-url-1")).toHaveValue("https://seed.example.test/b");
        expect(screen.getByRole("group", { name: "EventCorrectionForm.linksLabel" })).toBeEnabled();

        submitForm();
        await waitFor(() => expect(handleClose).toHaveBeenCalled());
        expect(capturedMutationVariables.proposedData.links).toHaveLength(2);
      });

      it("review patch: a different event (new id) while the dialog stays open starts a new opening and is seeded from its own read", async () => {
        seedTwoLinks();
        const view = renderComponent();
        await waitForFormReady();
        await waitFor(() => expect(document.getElementById("links-url-1")).not.toBeNull());
        fireEvent.change(document.getElementById("eventName") as HTMLInputElement, { target: { value: "Typed name" } });

        linksReadAnswer = { kind: "ok", links: [{ url: "https://other.example.test/z", label: "Z" }] };
        view.rerender(
          <QueryClientProvider client={queryClient}>
            <CorrectionDialog isOpen={true} onClose={handleClose} event={{ ...mockEvent, id: "evt_2", eventName: "Other event" } as any} />
          </QueryClientProvider>
        );

        await waitFor(() => expect(document.getElementById("eventName")).toHaveValue("Other event"));
        await waitFor(() => expect(document.getElementById("links-url-0")).toHaveValue("https://other.example.test/z"));
        expect(document.getElementById("links-url-1")).toBeNull();
      });

      it("a read that failed stays failed: a later successful refetch does not unlock the links or remount the form", async () => {
        linksReadAnswer = { kind: "error" };
        renderComponent();
        await waitForFormReady();
        await waitFor(() => expect(screen.getByRole("group", { name: "EventCorrectionForm.linksLabel" })).toBeDisabled());
        fireEvent.change(document.getElementById("eventName") as HTMLInputElement, { target: { value: "Typed name" } });

        seedTwoLinks();
        await queryClient.refetchQueries({ queryKey: ["getEventLinksForCorrection"] });

        expect(document.getElementById("eventName")).toHaveValue("Typed name");
        expect(screen.getByRole("group", { name: "EventCorrectionForm.linksLabel" })).toBeDisabled();
        submitForm();
        await waitFor(() => expect(handleClose).toHaveBeenCalled());
        expect(capturedMutationVariables.proposedData.links).toBeUndefined();
      });

      it("closing and reopening starts a new opening: pending again, seeded from a new read", async () => {
        seedTwoLinks();
        const view = renderComponent();
        await waitForFormReady();
        await waitFor(() => expect(document.getElementById("links-url-1")).not.toBeNull());

        const tree = (isOpen: boolean) => (
          <QueryClientProvider client={queryClient}>
            <CorrectionDialog isOpen={isOpen} onClose={handleClose} event={mockEvent as any} />
          </QueryClientProvider>
        );
        view.rerender(tree(false));
        await waitFor(() => expect(screen.queryByRole("heading", { name: "EventCorrectionForm.dialogTitle" })).not.toBeInTheDocument());

        linksReadAnswer = { kind: "ok", links: [{ url: "https://second.example.test/only", label: "Second" }] };
        const release = (() => {
          let r!: () => void;
          linksReadHold = new Promise<void>((resolve) => {
            r = resolve;
          });
          return r;
        })();
        view.rerender(tree(true));
        expect(await screen.findByRole("heading", { name: "EventCorrectionForm.dialogTitle" })).toBeInTheDocument();
        expect(document.getElementById("eventName")).toBeDisabled();
        expect(document.getElementById("links-url-0")).toBeNull();

        release();
        await waitFor(() => expect(document.getElementById("links-url-0")).toHaveValue("https://second.example.test/only"));
        expect(document.getElementById("links-url-1")).toBeNull();
      });
    });
  });
});
