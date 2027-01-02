import React from "react"
import { render, screen, waitFor, cleanup, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest"
import { NextIntlClientProvider } from "next-intl"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { graphql, HttpResponse } from "msw"
import { setupServer } from "msw/node"
import enMessages from "../../../locales/en.json"
import idMessages from "../../../locales/id.json"
import { RegistrationContacts, pickWait } from "./RegistrationContacts"

// Story 12.10 part B (B4.3, B7.1): fictional fixtures only.
const NUMBER = "+62800000001"
const api = graphql.link("*/api/graphql")
let reveal: () => Response = () =>
  HttpResponse.json({ data: { revealRegistrationContact: { outcome: "REVEALED", phoneE164: NUMBER, retryAfterSeconds: null } } })
const option = { id: "ro_00000000-0000-4000-8000-000000000001", type: "PHONE", label: "Register", maskedPhone: "+62 8** **** 01", whatsAppMessage: null }
const server = setupServer(
  api.query("GetRegistrationContactOptions", () => HttpResponse.json({ data: { registrationOptions: [option] } })),
  api.mutation("RevealRegistrationContact", () => reveal())
)

function renderContacts(locale: "en" | "id", eventId: string) {
  const messages = locale === "en" ? enMessages : idMessages
  const client = new QueryClient()
  const tree = (id: string) => (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <QueryClientProvider client={client}>
        <RegistrationContacts key={id} eventId={id} />
      </QueryClientProvider>
    </NextIntlClientProvider>
  )
  const view = render(tree(eventId))
  return { ...view, rerenderFor: (id: string) => view.rerender(tree(id)) }
}

// The rows are in a sheet (Story 12.6 Part C): the "Contacts (N)" button opens it.
async function openSheet(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(await screen.findByRole("button", { name }))
}

describe("RegistrationContacts", () => {
  beforeAll(() => server.listen({ onUnhandledRequest: "bypass" }))
  afterAll(() => server.close())
  afterEach(() => {
    cleanup()
    reveal = () => HttpResponse.json({ data: { revealRegistrationContact: { outcome: "REVEALED", phoneE164: NUMBER, retryAfterSeconds: null } } })
  })

  it("reads the labels from the English file", async () => {
    const user = userEvent.setup()
    renderContacts("en", "event-1")
    expect(await screen.findByRole("heading", { level: 2, name: "Contact the organizer" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Show number" })).toBeNull()
    await openSheet(user, "Contacts (1)")
    const sheet = await screen.findByRole("dialog", { name: "Contact the organizer" })
    expect(within(sheet).getByRole("button", { name: "Show number" })).toBeInTheDocument()
    expect(within(sheet).getByText("Registration by phone")).toBeInTheDocument()
    expect(within(sheet).getByText("Main")).toBeInTheDocument()
    expect(within(sheet).getByText("1 contact available")).toBeInTheDocument()
    expect(within(sheet).getByText(/at most 30 days after the event/)).toBeInTheDocument()
  })

  it("reads the labels from the Indonesian file", async () => {
    const user = userEvent.setup()
    renderContacts("id", "event-1")
    expect(await screen.findByRole("heading", { level: 2, name: "Hubungi penyelenggara" })).toBeInTheDocument()
    await openSheet(user, "Kontak (1)")
    expect(await screen.findByRole("button", { name: "Tampilkan nomor" })).toBeInTheDocument()
    expect(screen.getByText("Pendaftaran via telepon")).toBeInTheDocument()
    expect(screen.getByText("Utama")).toBeInTheDocument()
    expect(screen.getByText("1 kontak tersedia")).toBeInTheDocument()
    expect(screen.getByText(/paling lambat 30 hari setelah acara/)).toBeInTheDocument()
  })

  it("does not carry a revealed number to another event (keyed by the event id)", async () => {
    const user = userEvent.setup()
    const { rerenderFor } = renderContacts("en", "event-1")
    await openSheet(user, "Contacts (1)")
    await user.click(await screen.findByRole("button", { name: "Show number" }))
    await screen.findByText(NUMBER)
    rerenderFor("event-2")
    // The new event starts with the sheet closed and no number anywhere (the sheet is a portal: look at the whole document).
    await waitFor(() => expect(document.body.innerHTML).not.toContain("62800000001"))
    expect(await screen.findByRole("button", { name: "Contacts (1)" })).toHaveAttribute("aria-expanded", "false")
  })

  it("shows a static wait in the unit of the seconds the API gave (RATE_LIMITED)", async () => {
    const user = userEvent.setup()
    reveal = () => HttpResponse.json({ data: { revealRegistrationContact: { outcome: "RATE_LIMITED", phoneE164: null, retryAfterSeconds: 300 } } })
    renderContacts("en", "event-1")
    await openSheet(user, "Contacts (1)")
    await user.click(await screen.findByRole("button", { name: "Show number" }))
    expect(await screen.findByText("Too many requests. Please try again in 5 minutes.")).toBeInTheDocument()
  })

  it("the Indonesian wait line uses detik, menit and jam", async () => {
    const user = userEvent.setup()
    reveal = () => HttpResponse.json({ data: { revealRegistrationContact: { outcome: "RATE_LIMITED", phoneE164: null, retryAfterSeconds: 30 } } })
    renderContacts("id", "event-1")
    await openSheet(user, "Kontak (1)")
    await user.click(await screen.findByRole("button", { name: "Tampilkan nomor" }))
    expect(await screen.findByText("Terlalu banyak permintaan. Coba lagi dalam 30 detik.")).toBeInTheDocument()
  })

  it("the Call anchor is a plain tel: link built from the answer (coarse pointer)", async () => {
    const user = userEvent.setup()
    const original = window.matchMedia
    window.matchMedia = ((q: string) => ({ matches: q === "(pointer: coarse)", media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
    try {
      renderContacts("en", "event-1")
      await openSheet(user, "Contacts (1)")
      await user.click(await screen.findByRole("button", { name: "Show number" }))
      expect(await screen.findByRole("link", { name: "Call" })).toHaveAttribute("href", `tel:${NUMBER}`)
    } finally {
      window.matchMedia = original
    }
  })
})

describe("pickWait", () => {
  it.each([
    [1, "Seconds", 1],
    [59, "Seconds", 59],
    [60, "Minutes", 1],
    [61, "Minutes", 2],
    [3599, "Minutes", 60],
    [3600, "Hours", 1],
    [86400, "Hours", 24],
  ])("%s s -> %s %s", (seconds, unit, count) => {
    expect(pickWait(seconds)).toEqual({ unit, count })
  })
})
