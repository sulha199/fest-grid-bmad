import { test, expect, type Page } from "@playwright/test"

/**
 * Story 12.10 part B (CI only, never run by the agent that wrote it): the contact section with the API mocked at the network layer
 * (fictional number), the layout check that nothing above the section moves when it appears (owner answer 19).
 * The `/go/` 429 answer is server-to-server, so it is covered by the route unit tests, not here. Browser proof comes from CI; nothing here is a manual check.
 */
const EVENT_PATH = "/en/events/ongoing-culture-fest-2026-2027-fixed"
const NUMBER = "+62800000001"
const MESSAGE = "Hello, I would like to register for this event. Could you share the details? Thank you."

async function mockApi(page: Page, opts: { reveal: "REVEALED" | "RATE_LIMITED"; delayMs?: number }) {
  await page.route("**/api/graphql", async (route) => {
    const body = route.request().postData() ?? ""
    if (/GetRegistrationContactOptions/.test(body)) {
      if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs))
      return route.fulfill({
        json: {
          data: {
            registrationOptions: [
              { __typename: "RegistrationOptionDescriptor", id: "ro_00000000-0000-4000-8000-000000000001", type: "WHATSAPP", label: "Register", maskedPhone: "+62 8** **** 01", whatsAppMessage: MESSAGE },
              { __typename: "RegistrationOptionDescriptor", id: "ro_00000000-0000-4000-8000-000000000002", type: "PHONE", label: "Contact", maskedPhone: "+62 8** **** 01", whatsAppMessage: null },
            ],
          },
        },
      })
    }
    if (/RevealRegistrationContact/.test(body)) {
      return route.fulfill({
        json: {
          data: {
            revealRegistrationContact:
              opts.reveal === "REVEALED"
                ? { __typename: "RegistrationContactReveal", outcome: "REVEALED", phoneE164: NUMBER, retryAfterSeconds: null }
                : { __typename: "RegistrationContactReveal", outcome: "RATE_LIMITED", phoneE164: null, retryAfterSeconds: 90 },
          },
        },
      })
    }
    return route.continue()
  })
}

test.describe("Registration contact (Story 12.10 part B)", () => {
  test("idle shows no number; reveal shows it; the preview anchor is a /go/ link", async ({ page }) => {
    await mockApi(page, { reveal: "REVEALED" })
    await page.goto(EVENT_PATH)
    const section = page.getByRole("region", { name: "Contact the organizer" })
    await expect(section).toBeVisible()
    await expect(page.locator("body")).not.toContainText(NUMBER)
    await section.getByRole("button", { name: "Show number" }).last().click()
    await expect(section.getByText(NUMBER)).toBeVisible()
    await section.getByRole("button", { name: "Message on WhatsApp" }).click()
    const dialog = page.getByRole("dialog")
    await expect(dialog).toContainText(MESSAGE)
    const open = dialog.getByRole("link", { name: /Open WhatsApp/ })
    await expect(open).toHaveAttribute("href", /^\/go\/ro_[0-9a-f-]+\?lang=en$/)
    await expect(open).toHaveAttribute("target", "_blank")
  })

  test("a rate-limited reveal shows a static wait line and no number", async ({ page }) => {
    await mockApi(page, { reveal: "RATE_LIMITED" })
    await page.goto(EVENT_PATH)
    const section = page.getByRole("region", { name: "Contact the organizer" })
    await section.getByRole("button", { name: "Show number" }).last().click()
    await expect(section.getByRole("status").filter({ hasText: /try again/i })).toBeVisible()
    await expect(page.locator("body")).not.toContainText(NUMBER)
  })

  test("nothing above the section moves when it appears (owner answer 19)", async ({ page }) => {
    await mockApi(page, { reveal: "REVEALED", delayMs: 800 })
    await page.goto(EVENT_PATH)
    const h1 = page.getByRole("heading", { level: 1 })
    await expect(h1).toBeVisible()
    const before = await h1.boundingBox()
    await expect(page.getByRole("region", { name: "Contact the organizer" })).toBeVisible()
    const after = await h1.boundingBox()
    expect(after?.y).toBe(before?.y)
  })
})
