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
    await section.getByRole("button", { name: /^Contacts \(\d+\)$/ }).click()
    const sheet = page.getByRole("dialog", { name: "Contact the organizer" })
    await sheet.getByRole("button", { name: "Show number" }).last().click()
    await expect(sheet.getByText(NUMBER)).toBeVisible()
    await sheet.getByRole("button", { name: "Message on WhatsApp" }).click()
    const dialog = page.getByRole("dialog", { name: "Preview your message" })
    await expect(dialog).toContainText(MESSAGE)
    const open = dialog.getByRole("link", { name: /Open WhatsApp/ })
    await expect(open).toHaveAttribute("href", /^\/go\/ro_[0-9a-f-]+\?lang=en$/)
    await expect(open).toHaveAttribute("target", "_blank")
  })

  test("a rate-limited reveal shows a static wait line and no number", async ({ page }) => {
    await mockApi(page, { reveal: "RATE_LIMITED" })
    await page.goto(EVENT_PATH)
    const section = page.getByRole("region", { name: "Contact the organizer" })
    await section.getByRole("button", { name: /^Contacts \(\d+\)$/ }).click()
    const sheet = page.getByRole("dialog", { name: "Contact the organizer" })
    await sheet.getByRole("button", { name: "Show number" }).last().click()
    await expect(sheet.getByRole("status").filter({ hasText: /try again/i })).toBeVisible()
    await expect(page.locator("body")).not.toContainText(NUMBER)
  })

  test("nothing above the section moves when it appears (owner answer 19)", async ({ page }) => {
    await mockApi(page, { reveal: "REVEALED", delayMs: 800 })
    await page.goto(EVENT_PATH)
    const h1 = page.getByRole("heading", { level: 1 })
    await expect(h1).toBeVisible()
    // Every visible heading, button and link of the page body, with its top edge, before the section exists (review round 2: not the h1 only).
    const snapshot = () =>
      page.evaluate(() =>
        Array.from(document.querySelectorAll("main h1, main h2, main h3, main button, main a[href]"))
          .filter((el) => !el.closest('section[aria-labelledby]') || !/Contact the organizer/.test(el.closest("section")?.textContent ?? ""))
          .map((el) => ({ key: `${el.tagName}:${(el.textContent ?? "").trim().slice(0, 40)}`, y: Math.round(el.getBoundingClientRect().top + window.scrollY) }))
      )
    const before = await snapshot()
    await expect(page.getByRole("region", { name: "Contact the organizer" })).toBeVisible()
    const sectionTop = await page.getByRole("region", { name: "Contact the organizer" }).evaluate((el) => Math.round(el.getBoundingClientRect().top + window.scrollY))
    const after = await snapshot()
    const above = before.filter((b) => b.y < sectionTop)
    expect(above.length).toBeGreaterThan(0)
    for (const b of above) {
      expect(after.find((a) => a.key === b.key && a.y === b.y), `${b.key} moved`).toBeTruthy()
    }
  })

  test("the busy spinner does not spin under prefers-reduced-motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    await mockApi(page, { reveal: "REVEALED", revealDelayMs: 1500 })
    await page.goto(EVENT_PATH)
    await page.getByRole("region", { name: "Contact the organizer" }).getByRole("button", { name: /^Contacts \(\d+\)$/ }).click()
    const button = page.getByRole("dialog", { name: "Contact the organizer" }).getByRole("button", { name: "Show number" }).last()
    await button.click()
    await expect(button).toHaveAttribute("aria-busy", "true")
    const animation = await button.locator("svg").first().evaluate((el) => getComputedStyle(el).animationName)
    expect(animation).toBe("none")
  })

  test("the preview dialog of a WhatsApp tile opens, shows the mocked message and closes on Escape", async ({ page }) => {
    await mockApi(page, { reveal: "REVEALED" })
    await page.goto(EVENT_PATH)
    await page.getByRole("region", { name: "Contact the organizer" }).getByRole("button", { name: /^Contacts \(\d+\)$/ }).click()
    const trigger = page.getByRole("dialog", { name: "Contact the organizer" }).getByRole("button", { name: "Message on WhatsApp" })
    await trigger.click()
    await expect(page.getByRole("dialog", { name: "Preview your message" })).toContainText(MESSAGE)
    // Escape closes the preview only: the sheet stays and focus returns to the preview's trigger.
    await page.keyboard.press("Escape")
    await expect(page.getByRole("dialog", { name: "Preview your message" })).toHaveCount(0)
    await expect(page.getByRole("dialog", { name: "Contact the organizer" })).toBeVisible()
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
    // Hydration: the visible time changes by itself, so the client component is running; the address must STILL be `/go/{id}` (a router that
    // rewrote it to the page's own path would show here). Written, NOT run by the author: CI only.
    const first = (await timer.textContent()) ?? ""
    await expect.poll(async () => (await timer.textContent()) ?? "", { timeout: 10000 }).not.toBe(first)
    expect(new URL(page.url()).pathname).toBe(goPath)
    // After zero: "Try again" is inserted and the address is unchanged.
    const tryAgain = page.getByRole("button", { name: "Try again" })
    await expect(tryAgain).toBeVisible({ timeout: 15000 })
    expect(new URL(page.url()).pathname).toBe(goPath)
    // After the click: the same address is reloaded (the mocked route answers the same 429 page again), never the first-party page's own path.
    await Promise.all([page.waitForURL((url) => url.pathname === goPath), tryAgain.click()])
    await expect(page.getByRole("timer")).toBeVisible()
    expect(new URL(page.url()).pathname).toBe(goPath)
    await expect(page.locator("main")).not.toContainText(/error|failed|blocked/i)
  })
})
