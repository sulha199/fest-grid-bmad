import React from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { graphql, HttpResponse, delay } from "msw";
import { setupServer } from "msw/node";
import { useEventLinksForCorrection } from "./use-event-links-for-correction";

// Story 12.4 part B (B-AC5): the gated read of the stored links, raw label and full destination, for the correction dialog only.
const api = graphql.link("*/api/graphql");
let calls = 0;
let answer: () => Response | Promise<Response> = () => HttpResponse.json({ data: { eventLinksForCorrection: [] } });
const server = setupServer(
  api.query("getEventLinksForCorrection", () => {
    calls += 1;
    return answer();
  })
);

function wrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

describe("useEventLinksForCorrection", () => {
  beforeAll(() => server.listen({ onUnhandledRequest: "bypass" }));
  afterAll(() => server.close());
  afterEach(() => {
    calls = 0;
    answer = () => HttpResponse.json({ data: { eventLinksForCorrection: [] } });
    vi.useRealTimers();
  });

  it("returns the raw links, a label that holds a number included", async () => {
    answer = () =>
      HttpResponse.json({
        data: { eventLinksForCorrection: [{ url: "https://stored.example.test/a", label: "+6280012345678" }, { url: "https://stored.example.test/b", label: null }] },
      });
    const client = new QueryClient();
    const { result } = renderHook(() => useEventLinksForCorrection("evt_1", true), { wrapper: wrapper(client) });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([
      { url: "https://stored.example.test/a", label: "+6280012345678" },
      { url: "https://stored.example.test/b", label: null },
    ]);
  });

  it("does not run while disabled (dialog closed)", async () => {
    const client = new QueryClient();
    const { result } = renderHook(() => useEventLinksForCorrection("evt_1", false), { wrapper: wrapper(client) });
    await new Promise((r) => setTimeout(r, 30));
    expect(calls).toBe(0);
    expect(result.current.fetchStatus).toBe("idle");
  });

  it("keeps nothing in the cache after the dialog is gone (gcTime 0), so raw URLs are not kept", async () => {
    const client = new QueryClient();
    const { result, unmount } = renderHook(() => useEventLinksForCorrection("evt_1", true), { wrapper: wrapper(client) });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    unmount();
    await waitFor(() => expect(client.getQueryCache().findAll({ queryKey: ["getEventLinksForCorrection"] })).toHaveLength(0));
  });

  it("retries once, then fails (GraphQL error)", async () => {
    answer = () => HttpResponse.json({ errors: [{ message: "boom" }] });
    const client = new QueryClient();
    const { result } = renderHook(() => useEventLinksForCorrection("evt_1", true), { wrapper: wrapper(client) });
    await waitFor(() => expect(result.current.isError).toBe(true), { timeout: 4000 });
    expect(calls).toBe(2);
  });

  it("each attempt gives up after the client timeout of 8 s; after the one retry the read fails", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    answer = async () => {
      await delay("infinite");
      return HttpResponse.json({});
    };
    const client = new QueryClient();
    const { result } = renderHook(() => useEventLinksForCorrection("evt_1", true), { wrapper: wrapper(client) });
    await vi.advanceTimersByTimeAsync(7900);
    expect(result.current.isError).toBe(false);
    await vi.advanceTimersByTimeAsync(200); // first attempt aborted at 8 s
    await vi.advanceTimersByTimeAsync(400); // retry delay
    expect(result.current.isError).toBe(false);
    await vi.advanceTimersByTimeAsync(8100); // second attempt aborted
    expect(result.current.isError).toBe(true);
    expect(calls).toBe(2);
  });
});
