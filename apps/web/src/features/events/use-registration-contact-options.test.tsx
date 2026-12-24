import React from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { graphql, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { selectContactOptions, toMessageLocale, useRegisterOptions, useRegistrationContactOptions } from "./use-registration-contact-options";
import { RegistrationOptionType } from "@/generated/graphql";

// Story 12.10 part B (B1, B4.1): the public contact read. Fictional fixtures only.
const api = graphql.link("*/api/graphql");
let seenVariables: Record<string, unknown>[] = [];
let answer: () => Response | Promise<Response> = () => HttpResponse.json({ data: { registrationOptions: [] } });
const server = setupServer(
  api.query("GetRegistrationContactOptions", ({ variables }) => {
    seenVariables.push(variables);
    return answer();
  })
);

function wrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}
const row = (over: Record<string, unknown>) => ({ id: "ro_00000000-0000-4000-8000-000000000001", type: "PHONE", label: "Register", destinationHost: null, lowConfidence: false, maskedPhone: "+62 8** **** 01", whatsAppMessage: null, ...over });

describe("useRegistrationContactOptions", () => {
  beforeAll(() => server.listen({ onUnhandledRequest: "bypass" }));
  afterAll(() => server.close());
  afterEach(() => {
    seenVariables = [];
    answer = () => HttpResponse.json({ data: { registrationOptions: [] } });
  });

  it("keeps WHATSAPP and PHONE options with a mask and drops LINK, FILE, CONTACT and options without a mask or message", async () => {
    answer = () =>
      HttpResponse.json({
        data: {
          registrationOptions: [
            row({ id: "a", type: "PHONE" }),
            row({ id: "b", type: "WHATSAPP", whatsAppMessage: "Hello" }),
            row({ id: "c", type: "WHATSAPP", whatsAppMessage: null }),
            row({ id: "d", type: "LINK" }),
            row({ id: "e", type: "FILE" }),
            row({ id: "f", type: "CONTACT" }),
            row({ id: "g", type: "PHONE", maskedPhone: null }),
          ],
        },
      });
    const { result } = renderHook(() => useRegistrationContactOptions("event-1", "en"), { wrapper: wrapper(new QueryClient()) });
    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data?.map((o) => o.id)).toEqual(["a", "b"]);
  });

  it("passes the closed locale as a variable and does not run without an event id", async () => {
    const client = new QueryClient();
    const { result } = renderHook(() => useRegistrationContactOptions("event-1", "en"), { wrapper: wrapper(client) });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(seenVariables[0]).toEqual({ eventId: "event-1", locale: "EN" });
    const idle = renderHook(() => useRegistrationContactOptions(null, "id"), { wrapper: wrapper(new QueryClient()) });
    expect(idle.result.current.fetchStatus).toBe("idle");
  });

  it("an error means no options and does not refetch on window focus", async () => {
    answer = () => HttpResponse.json({ errors: [{ message: "boom" }] }, { status: 200 });
    const client = new QueryClient();
    const { result } = renderHook(() => useRegistrationContactOptions("event-1", "id"), { wrapper: wrapper(client) });
    await waitFor(() => expect(result.current.isError).toBe(true), { timeout: 4000 });
    expect(result.current.data).toBeUndefined();
    const before = seenVariables.length;
    window.dispatchEvent(new Event("focus"));
    await new Promise((r) => setTimeout(r, 50));
    expect(seenVariables.length).toBe(before);
    expect(client.getDefaultOptions().queries?.refetchOnWindowFocus).toBeUndefined();
  });
});

describe("pure helpers", () => {
  it("maps the UI locale to the closed enum, unknown to ID", () => {
    expect(toMessageLocale("en")).toBe("EN");
    expect(toMessageLocale("id")).toBe("ID");
    expect(toMessageLocale("fr")).toBe("ID");
  });
  it("selectContactOptions never carries a number field", () => {
    const out = selectContactOptions([{ id: "x", type: RegistrationOptionType.Phone, label: null, destinationHost: null, lowConfidence: false, maskedPhone: "+62 8** 01", whatsAppMessage: null }]);
    expect(Object.keys(out[0]).sort()).toEqual(["id", "label", "maskedPhone", "type", "whatsAppMessage"]);
  });
});

describe("review round 2", () => {
  it("selectContactOptions drops a WhatsApp option whose message is blank", () => {
    const out = selectContactOptions([{ id: "x", type: RegistrationOptionType.Whatsapp, label: null, destinationHost: null, lowConfidence: false, maskedPhone: "+62 8** 01", whatsAppMessage: "  " }]);
    expect(out).toEqual([]);
  });
});

describe("useRegisterOptions (Story 12.5a, 12.6)", () => {
  beforeAll(() => server.listen({ onUnhandledRequest: "bypass" }));
  afterAll(() => server.close());
  afterEach(() => {
    seenVariables = [];
    answer = () => HttpResponse.json({ data: { registrationOptions: [] } });
  });
  const link = (over: Record<string, unknown>) => row({ type: "LINK", maskedPhone: null, destinationHost: "tickets.example", ...over });

  it("selects the primary LINK option from the one shared request (contacts and Register: one call)", async () => {
    answer = () => HttpResponse.json({ data: { registrationOptions: [link({ id: "ro_l" }), row({ id: "ro_p", type: "PHONE" })] } });
    const client = new QueryClient();
    const both = renderHook(() => ({ register: useRegisterOptions("event-1", "en"), contacts: useRegistrationContactOptions("event-1", "en") }), { wrapper: wrapper(client) });
    await waitFor(() => expect(both.result.current.register.data).toBeDefined());
    expect(both.result.current.register.data?.map((o) => o.optionId)).toEqual(["ro_l"]);
    expect(both.result.current.contacts.data?.map((o) => o.id)).toEqual(["ro_p"]);
    expect(seenVariables).toHaveLength(1);
  });

  it("no LINK option or an error: no options; an error is never thrown", async () => {
    answer = () => HttpResponse.json({ data: { registrationOptions: [row({ type: "PHONE" })] } });
    const none = renderHook(() => useRegisterOptions("event-1", "id"), { wrapper: wrapper(new QueryClient()) });
    await waitFor(() => expect(none.result.current.isSuccess).toBe(true));
    expect(none.result.current.data).toEqual([]);
    answer = () => HttpResponse.json({ errors: [{ message: "boom" }] });
    const failed = renderHook(() => useRegisterOptions("event-2", "id"), { wrapper: wrapper(new QueryClient()) });
    await waitFor(() => expect(failed.result.current.isError).toBe(true), { timeout: 4000 });
    expect(failed.result.current.data).toBeUndefined();
  });

  it("another event is pending with no data (never the previous event's option); a locale switch of the same event keeps it", async () => {
    answer = () => HttpResponse.json({ data: { registrationOptions: [link({ id: "ro_a" })] } });
    const client = new QueryClient();
    const { result, rerender } = renderHook(({ id, locale }) => useRegisterOptions(id, locale), { wrapper: wrapper(client), initialProps: { id: "event-a", locale: "en" } });
    await waitFor(() => expect(result.current.data?.[0]?.optionId).toBe("ro_a"));
    answer = async () => {
      await new Promise((r) => setTimeout(r, 100));
      return HttpResponse.json({ data: { registrationOptions: [link({ id: "ro_b" })] } });
    };
    rerender({ id: "event-b", locale: "en" });
    expect(result.current.data).toBeUndefined();
    expect(result.current.isPending).toBe(true);
    await waitFor(() => expect(result.current.data?.[0]?.optionId).toBe("ro_b"));
    rerender({ id: "event-b", locale: "id" });
    expect(result.current.data?.[0]?.optionId).toBe("ro_b");
    // Let the refetch of the new locale settle before the test ends, so no query notification fires after the environment is torn down.
    await waitFor(() => expect(result.current.isFetching).toBe(false));
  });
});

describe("useRegisterOptions: several options (Story 12.6)", () => {
  beforeAll(() => server.listen({ onUnhandledRequest: "bypass" }));
  afterAll(() => server.close());
  afterEach(() => {
    seenVariables = [];
    answer = () => HttpResponse.json({ data: { registrationOptions: [] } });
  });

  it("serves every LINK option, ordered, from ONE request shared with the contact section", async () => {
    const link = (over: Record<string, unknown>) => row({ type: "LINK", maskedPhone: null, destinationHost: "tickets.example", ...over });
    answer = () => HttpResponse.json({ data: { registrationOptions: [link({ id: "ro_z", label: null }), row({ id: "ro_p", type: "PHONE" }), link({ id: "ro_a", destinationHost: "a.example" })] } });
    const both = renderHook(() => ({ register: useRegisterOptions("event-1", "en"), contacts: useRegistrationContactOptions("event-1", "en") }), { wrapper: wrapper(new QueryClient()) });
    await waitFor(() => expect(both.result.current.register.data).toBeDefined());
    expect(both.result.current.register.data?.map((o) => o.optionId)).toEqual(["ro_a", "ro_z"]);
    expect(seenVariables).toHaveLength(1);
  });
});
