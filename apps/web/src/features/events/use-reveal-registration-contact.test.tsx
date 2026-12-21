import React from "react";
import { renderHook, act, waitFor } from "@testing-library/react";
import { describe, it, expect, beforeAll, afterAll, afterEach, beforeEach, vi } from "vitest";
import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";
import { graphql, HttpResponse } from "msw";
import { setupServer } from "msw/node";

const capture = vi.hoisted(() => vi.fn());
vi.mock("@festgrid/analytics", () => ({ capturePostHogEvent: capture }));

import {
  REGISTRATION_CONTACT_REVEALED_EVENT,
  REVEAL_TIMEOUT_MS,
  captureRegistrationContactRevealed,
  mapRevealAnswer,
  toRetryAfterSeconds,
  useRevealRegistrationContact,
} from "./use-reveal-registration-contact";
import { RegistrationContactRevealOutcome } from "@/generated/graphql";

// Story 12.10 part B (B2, B4.2, B10, B14). The number is a fictional fixture.
const NUMBER = "+62800000001";
const OPTION_ID = "ro_00000000-0000-4000-8000-000000000001";
const api = graphql.link("*/api/graphql");
let calls: Record<string, unknown>[] = [];
let answer: () => Response | Promise<Response> = () => HttpResponse.json({ data: { revealRegistrationContact: { outcome: "REVEALED", phoneE164: NUMBER, retryAfterSeconds: null } } });
const server = setupServer(
  api.mutation("RevealRegistrationContact", ({ variables }) => {
    calls.push(variables);
    return answer();
  })
);

const client = () => new QueryClient();
function wrapper(c: QueryClient) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={c}>{children}</QueryClientProvider>;
  };
}

describe("useRevealRegistrationContact", () => {
  beforeAll(() => server.listen({ onUnhandledRequest: "bypass" }));
  afterAll(() => server.close());
  beforeEach(() => capture.mockClear());
  afterEach(() => {
    calls = [];
    answer = () => HttpResponse.json({ data: { revealRegistrationContact: { outcome: "REVEALED", phoneE164: NUMBER, retryAfterSeconds: null } } });
  });

  it("does not pause offline: the press runs at once (networkMode always) and a failure ends as ERROR, never a pending promise", async () => {
    onlineManager.setOnline(false);
    try {
      answer = () => HttpResponse.error();
      const { result } = renderHook(() => useRevealRegistrationContact(), { wrapper: wrapper(client()) });
      let out;
      await act(async () => {
        out = await result.current.reveal(OPTION_ID);
      });
      expect(out).toEqual({ outcome: "ERROR" });
      expect(calls).toHaveLength(1);
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it("aborts after the bounded time and maps a request that never answers to ERROR", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      answer = () => new Promise<Response>(() => undefined);
      const { result } = renderHook(() => useRevealRegistrationContact(), { wrapper: wrapper(client()) });
      let pending: Promise<unknown> | undefined;
      act(() => {
        pending = result.current.reveal(OPTION_ID);
      });
      await vi.advanceTimersByTimeAsync(REVEAL_TIMEOUT_MS + 10);
      await expect(pending).resolves.toEqual({ outcome: "ERROR" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("sends the option id only, one request per call, and maps REVEALED", async () => {
    const { result } = renderHook(() => useRevealRegistrationContact(), { wrapper: wrapper(client()) });
    let out;
    await act(async () => {
      out = await result.current.reveal(OPTION_ID);
    });
    expect(out).toEqual({ outcome: "REVEALED", phoneE164: NUMBER });
    expect(calls).toEqual([{ optionId: OPTION_ID }]);
  });

  it("maps RATE_LIMITED (with and without seconds), UNAVAILABLE and a transport or GraphQL error, with no retry", async () => {
    const { result } = renderHook(() => useRevealRegistrationContact(), { wrapper: wrapper(client()) });
    answer = () => HttpResponse.json({ data: { revealRegistrationContact: { outcome: "RATE_LIMITED", phoneE164: null, retryAfterSeconds: 90 } } });
    await act(async () => expect(await result.current.reveal(OPTION_ID)).toEqual({ outcome: "RATE_LIMITED", retryAfterSeconds: 90 }));
    answer = () => HttpResponse.json({ data: { revealRegistrationContact: { outcome: "RATE_LIMITED", phoneE164: null, retryAfterSeconds: null } } });
    await act(async () => expect(await result.current.reveal(OPTION_ID)).toEqual({ outcome: "RATE_LIMITED", retryAfterSeconds: null }));
    answer = () => HttpResponse.json({ data: { revealRegistrationContact: { outcome: "UNAVAILABLE", phoneE164: null, retryAfterSeconds: null } } });
    await act(async () => expect(await result.current.reveal(OPTION_ID)).toEqual({ outcome: "UNAVAILABLE" }));
    calls = [];
    answer = () => HttpResponse.json({ errors: [{ message: "x", extensions: { code: "SERVICE_UNAVAILABLE" } }], data: null });
    await act(async () => expect(await result.current.reveal(OPTION_ID)).toEqual({ outcome: "ERROR" }));
    expect(calls).toHaveLength(1);
  });

  it("leaves no number in the mutation or query caches", async () => {
    const c = client();
    const { result } = renderHook(() => useRevealRegistrationContact(), { wrapper: wrapper(c) });
    await act(async () => {
      await result.current.reveal(OPTION_ID);
    });
    await waitFor(() => expect(c.getMutationCache().getAll().length).toBe(0));
    const dump = JSON.stringify({ q: c.getQueryCache().getAll().map((q) => q.state), m: c.getMutationCache().getAll().map((m) => m.state) });
    expect(dump).not.toContain("62800000001");
  });

  it("captures exactly one analytics event with the option type only, on REVEALED", () => {
    captureRegistrationContactRevealed("WHATSAPP");
    captureRegistrationContactRevealed("PHONE");
    expect(capture.mock.calls).toEqual([
      [REGISTRATION_CONTACT_REVEALED_EVENT, { optionType: "WHATSAPP" }],
      [REGISTRATION_CONTACT_REVEALED_EVENT, { optionType: "PHONE" }],
    ]);
    expect(REGISTRATION_CONTACT_REVEALED_EVENT).toBe("registration_contact_revealed");
    expect(JSON.stringify(capture.mock.calls)).not.toContain("62800000001");
  });

  it("does not capture for RATE_LIMITED, UNAVAILABLE or errors (the hook never calls the helper itself)", async () => {
    const { result } = renderHook(() => useRevealRegistrationContact(), { wrapper: wrapper(client()) });
    answer = () => HttpResponse.json({ data: { revealRegistrationContact: { outcome: "UNAVAILABLE", phoneE164: null, retryAfterSeconds: null } } });
    await act(async () => {
      await result.current.reveal(OPTION_ID);
    });
    expect(capture).not.toHaveBeenCalled();
  });
});

describe("mapRevealAnswer / toRetryAfterSeconds", () => {
  it("REVEALED without a number is an error, never an empty reveal", () => {
    expect(mapRevealAnswer({ outcome: RegistrationContactRevealOutcome.Revealed, phoneE164: null })).toEqual({ outcome: "ERROR" });
  });
  it.each(["not a number", "62800000001", "+0800000001", "+62 800000001", "+62800000001;ext=1", "tel:+62800000001", "javascript:alert(1)"])(
    "REVEALED with a value that is not strict E.164 (%s) is an error, never shown or linked",
    (phoneE164) => {
      expect(mapRevealAnswer({ outcome: RegistrationContactRevealOutcome.Revealed, phoneE164 })).toEqual({ outcome: "ERROR" });
    }
  );
  it("REVEALED with a strict E.164 number passes it on", () => {
    expect(mapRevealAnswer({ outcome: RegistrationContactRevealOutcome.Revealed, phoneE164: "+62800000001" })).toEqual({ outcome: "REVEALED", phoneE164: "+62800000001" });
  });
  it.each([
    [0, 1],
    [-5, 1],
    [1.5, 2],
    [86_401, 86_400],
    [1, 1],
    [86_400, 86_400],
    [null, null],
    [undefined, null],
  ])("clamps to 1 to 86 400 (a fraction rounds up), only a non-number is unknown: %s -> %s", (input, expected) => {
    expect(toRetryAfterSeconds(input as number | null | undefined)).toBe(expected);
  });
});
