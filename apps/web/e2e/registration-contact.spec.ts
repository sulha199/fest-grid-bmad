import { test, expect } from "@playwright/test"
import { CONTACT_EVENT_PATH, CONTACT_MESSAGE, CONTACT_NUMBER, mockContactApi } from "./registration-contact-mock"

/**
 * Story 12.10 part B (CI only, never run by the agent that wrote it): the contact section with the API mocked at the network layer
 * (fictional number), the layout check that nothing above the section moves when it appears (owner answer 19).
 * The `/go/` route calls the API server to server, so the network layer cannot mock its 429; the countdown case below serves the real
 * rate-limited page at a `/go/{id}` address through `page.route`. The `Retry-After` header itself is pinned by the route unit tests
 * (`route.test.ts`, `go-response.test.ts`): a real 429 needs a seeded number option and an exhausted budget on the real API.
 * Browser proof comes from CI; nothing here is a manual check.
 */
const EVENT_PATH = CONTACT_EVENT_PATH
const NUMBER = CONTACT_NUMBER
const MESSAGE = CONTACT_MESSAGE
const mockApi = mockContactApi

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

  test("the preview dialog of a WhatsApp tile opens, shows the mocked message and closes on Escape", async ({ page }) => {
    await mockApi(page, { reveal: "REVEALED" })
    await page.goto(EVENT_PATH)
    const section = page.getByRole("region", { name: "Contact the organizer" })
    const trigger = section.getByRole("button", { name: "Message on WhatsApp" })
    await trigger.click()
    await expect(page.getByRole("dialog")).toContainText(MESSAGE)
    await page.keyboard.press("Escape")
    await expect(page.getByRole("dialog")).toHaveCount(0)
    await expect(trigger).toBeFocused()
  })

  // Story 12.10 B2.8 / B7.7: the countdown must hydrate and tick at the `/go/{id}` address (the component reads no pathname). The route
  // serves the real `/en/link-rate-limited` page (with the internal header the /go/ route would set) at that address.
  test("the rate-limited page ticks down and reaches zero at the /go/{id} address", async ({ page, request, baseURL }) => {
    const goPath = "/go/ro_00000000-0000-4000-8000-000000000001"
    await page.route(`**${goPath}`, async (route) => {
      const upstream = await request.get(`${baseURL}/en/link-rate-limited`, { headers: { "x-festgrid-go-retry-after": "3" } })
      await route.fulfill({ status: 429, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }, body: await upstream.text() })
    })
    await page.goto(goPath)
    expect(new URL(page.url()).pathname).toBe(goPath)
    const timer = page.getByRole("timer")
    await expect(timer).toBeVisible()
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible({ timeout: 15000 })
    await expect(page.locator("main")).not.toContainText(/error|failed|blocked/i)
  })
})
