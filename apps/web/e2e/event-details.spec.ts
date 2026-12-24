import { test, expect, type Page } from "@playwright/test"

const storageStatePath = process.env.E2E_AUTH_STORAGE_STATE
if (storageStatePath) {
  test.use({ storageState: storageStatePath })
}

test.describe("Event Details", () => {
  // Story 11.25 (PB1, PB8; AD-16 Rule 7): the body order, and nothing of the Instagram embed is requested before the visitor opens the row.
  test("page body: sections in order, no poster on top, and no embed request until 'View poster' is opened", async ({ page }) => {
    const embedOperations: string[] = []
    page.on("request", (request) => {
      if (request.method() !== "POST" || !request.url().includes("/api/graphql")) return
      const body = request.postData() ?? ""
      if (/getInstagramEmbed(BySlug|ForEvent)/.test(body)) embedOperations.push(body.includes("getInstagramEmbedBySlug") ? "bySlug" : "forEvent")
    })
    await page.goto("/en/events/ongoing-culture-fest-2026-2027-fixed")
    await expect(page.getByRole("heading", { level: 1, name: "Ongoing Culture Fest 2026-2027" })).toBeVisible()
    const article = page.locator("main article").first()
    const headings = await article.getByRole("heading").allInnerTexts()
    const at = (name: string) => headings.findIndex((h) => h.toLowerCase() === name.toLowerCase())
    expect(at("Schedule and stages"), "the schedule heading").toBeGreaterThanOrEqual(0)
    expect(at("Sources"), "the sources heading").toBeGreaterThan(at("Schedule and stages"))
    // No image or embed before the visitor asks for it (the poster left the top of the page).
    await expect(article.locator("iframe, blockquote.instagram-media")).toHaveCount(0)
    await page.waitForTimeout(500)
    expect(embedOperations, "no embed query before the expand").toEqual([])
    const opener = article.getByRole("button", { name: "View poster" })
    await expect(opener).toHaveAttribute("aria-expanded", "false")
    await opener.click()
    await expect(article.getByRole("button", { name: "Hide poster" })).toHaveAttribute("aria-expanded", "true")
    await expect.poll(() => embedOperations.length, { message: "the embed query starts after the expand" }).toBeGreaterThan(0)
  })

  test("should open modal when clicking an event card, update the URL, and support close", async ({ page }) => {
    // Navigate to the main discovery page
    await page.goto("/en")

    // Find and click the first event card
    const firstCard = page.locator("article").first()
    await expect(firstCard).toBeVisible({ timeout: 10000 })

    const eventName = await firstCard.locator("h3").innerText()

    // Click on the primary clickable area of the card
    await firstCard.click()

    // Verify modal is open and URL is updated
    await expect(page).toHaveURL(/\/en\/events\/[a-z0-9-]+/)

    // Check modal title matches clicked card's name
    const modalTitle = page.getByRole("dialog").getByRole("heading", { level: 1 })
    await expect(modalTitle).toHaveText(eventName)

    // Verify the header's Back button (the prototype's header has no Close) dismisses the modal and restores URL
    const closeBtn = page.getByRole("dialog").getByRole("button", { name: "Back to Events" })
    await expect(closeBtn).toBeVisible()
    await closeBtn.click()

    // URL should go back to home page
    await expect(page).toHaveURL(/\/en$/)
    await expect(page.locator("role=dialog")).not.toBeVisible()
  })

  // The file-level storage state above signs every test in as the moderator when
  // E2E_AUTH_STORAGE_STATE is set, so this one starts from an empty (signed-out) state explicitly.
  test.describe("signed out", () => {
    test.use({ storageState: { cookies: [], origins: [] } })

    test("should ask unauthenticated users to sign in on favorite click", async ({ page }) => {
      // Clear any previous session
      await page.addInitScript(() => {
        localStorage.removeItem("sb-shvehlxrbeifvqnspowi-auth-token")
        localStorage.removeItem("festgrid_has_session")
      })

      // Navigate to a specific event
      await page.goto("/en/events/ongoing-culture-fest-2026-2027-fixed")

      // Wait for heading to load
      await expect(page.getByRole("heading", { level: 1, name: "Ongoing Culture Fest 2026-2027" })).toBeVisible()

      // Story 12.5: the favorite has a fixed name ("Favorite") and aria-pressed carries the state; only the visible variant is exposed.
      const favBtn = page.getByRole("region", { name: "Event actions" }).getByRole("button", { name: "Favorite" })
      await expect(favBtn).toHaveAttribute("aria-pressed", "false")

      // Click to favorite
      await favBtn.click()

      // The sign-in popup opens over the event; the page stays where it is
      await expect(page.getByTestId("login-prompt")).toBeVisible()
      await expect(page).not.toHaveURL(/\/login/)
    })
  })

  // BUG-261224-bo3: the menu inside the event popup took neither a click nor a key, because the popup and the menu
  // loaded two copies of the Radix overlay internals.
  for (const [viewportName, viewport] of Object.entries({ desktop: { width: 1280, height: 720 }, phone: { width: 390, height: 844 } })) {
    test.describe(`the More actions menu in the event popup (${viewportName})`, () => {
      test.use({ viewport })

      // The full event page has the same button and URL, so the popup itself is what each test starts from.
      const openEventPopup = async (page: Page) => {
        await page.goto("/en")
        await page.locator("article", { hasText: "Ongoing Culture Fest" }).first().click()
        const popup = page.getByRole("dialog").filter({ has: page.getByTestId("event-modal-scroll") })
        const kebab = popup.getByRole("button", { name: "More actions" })
        await expect(kebab).toBeVisible()
        await expect(page).toHaveURL(/\/en\/events\/[a-z0-9-]+/)
        return { popup, kebab }
      }

      test.describe("signed out", () => {
        test.use({ storageState: { cookies: [], origins: [] } })

        test("is picked with the mouse", async ({ page }) => {
          const { popup, kebab } = await openEventPopup(page)
          await kebab.click()
          await page.getByRole("menuitem", { name: "Report" }).click()
          await expect(page.getByTestId("login-prompt")).toBeVisible()
          // The menu fades out: until it is gone, and the sign-in popup has focus, Escape is not that popup's yet.
          await expect(page.getByRole("menu")).toHaveCount(0)
          await expect(page.getByTestId("login-prompt").getByRole("button", { name: /google/i })).toBeFocused()
          await page.keyboard.press("Escape")
          await expect(page.getByTestId("login-prompt")).toHaveCount(0)
          await expect(popup).toBeVisible()
          await expect(kebab).toBeFocused()
        })

        test("is used with the keyboard: arrows stay in the menu and Escape closes the menu only", async ({ page }) => {
          const { popup, kebab } = await openEventPopup(page)
          const eventUrl = page.url()
          await kebab.focus()
          await page.keyboard.press("Enter")
          await expect(page.getByRole("menuitem", { name: "Correct Data" })).toBeFocused()
          await page.keyboard.press("ArrowDown")
          await expect(page.getByRole("menuitem", { name: "Report" })).toBeFocused()
          // The popup's carousel turns Left and Right into the previous and next event; from the menu they must not.
          await page.keyboard.press("ArrowRight")
          // Nothing to wait for when nothing should happen: give a route change time to show up.
          await page.waitForTimeout(1000)
          await expect(page).toHaveURL(eventUrl)
          await page.keyboard.press("Escape")
          await expect(page.getByRole("menu")).toHaveCount(0)
          await expect(popup).toBeVisible()
          await expect(kebab).toBeFocused()
          await expect(page).toHaveURL(eventUrl)
        })
      })

      test.describe("signed in", () => {
        const userState = process.env.E2E_AUTH_USER_STORAGE_STATE ?? storageStatePath
        test.skip(!userState, "Set E2E_FAKE_AUTH=1 (or E2E_AUTH_USER_STORAGE_STATE) to run the signed-in menu flow.")
        test.use({ storageState: userState as string })

        test("Report opens a dialog that takes input, and Escape closes that dialog only", async ({ page }) => {
          const { popup, kebab } = await openEventPopup(page)
          await kebab.click()
          await page.getByRole("menuitem", { name: "Report" }).click()
          const report = page.getByRole("dialog", { name: "Report Event" })
          await expect(report).toBeVisible()
          const submit = report.getByRole("button", { name: "Submit Report" })
          await expect(submit).toBeDisabled()
          // Picking a reason proves the dialog is on top and takes a click. Nothing is submitted.
          await report.getByText("Personal", { exact: true }).click()
          await expect(submit).toBeEnabled()
          await page.keyboard.press("Escape")
          await expect(report).toHaveCount(0)
          await expect(popup).toBeVisible()
        })

        test("Correct Data is picked with Enter, and Escape closes that dialog only", async ({ page }) => {
          const { popup, kebab } = await openEventPopup(page)
          await kebab.focus()
          await page.keyboard.press("Enter")
          await expect(page.getByRole("menuitem", { name: "Correct Data" })).toBeFocused()
          await page.keyboard.press("Enter")
          const correction = page.getByRole("dialog", { name: "Correct Event Data" })
          await expect(correction).toBeVisible()
          // As above: Escape is the dialog's once the menu has faded out and the dialog holds focus.
          await expect(page.getByRole("menu")).toHaveCount(0)
          await expect.poll(() => correction.evaluate((node) => node.contains(document.activeElement))).toBe(true)
          await page.keyboard.press("Escape")
          await expect(correction).toHaveCount(0)
          await expect(popup).toBeVisible()
        })
      })
    })
  }

  test("should support deep-link direct navigation to event detail view", async ({ page }) => {
    // Navigate directly to the deep link for ongoing culture fest
    await page.goto("/en/events/ongoing-culture-fest-2026-2027-fixed")

    // Standalone detail view should render the title
    const eventHeading = page.getByRole("heading", { level: 1 })
    await expect(eventHeading).toHaveText("Ongoing Culture Fest 2026-2027")

    // Since accessed directly via deep link with no list context, the navigation controls must be hidden/disabled
    const prevBtn = page.getByRole("button", { name: "Previous Event" })
    const nextBtn = page.getByRole("button", { name: "Next Event" })
    await expect(prevBtn).not.toBeVisible()
    await expect(nextBtn).not.toBeVisible()
  })

  // Story 1.6c (AC4) — proves the observable, client-side half of "not two fetches": after the
  // SSR-hydrated page settles, the browser must issue ZERO additional client-initiated
  // /api/graphql requests for the getEventBySlug operation (the server-side dedup, AC2(a), runs
  // inside the Next.js server process and is not independently observable via browser-level
  // network interception -- verified separately per Task 9's manual check).
  function countGetEventBySlugRequests(page: import("@playwright/test").Page): { count: () => number } {
    let count = 0
    page.on("request", (request) => {
      if (!request.url().includes("/api/graphql")) return
      const postData = request.postData()
      if (postData && postData.includes("getEventBySlug")) {
        count++
      }
    })
    return { count: () => count }
  }

  test("issues zero client-initiated getEventBySlug requests after the full-page route settles (Story 1.6c AC4)", async ({ page }) => {
    const tracker = countGetEventBySlugRequests(page)

    await page.goto("/en/events/ongoing-culture-fest-2026-2027-fixed")
    await expect(page.getByRole("heading", { level: 1, name: "Ongoing Culture Fest 2026-2027" })).toBeVisible()

    // Settle window: give any would-be client re-fetch a chance to fire before asserting it didn't.
    await page.waitForTimeout(1000)

    expect(tracker.count()).toBe(0)
  })

  test("issues zero client-initiated getEventBySlug requests after the intercepted modal route settles (Story 1.6c AC4)", async ({ page }) => {
    await page.goto("/en")
    const firstCard = page.locator("article").first()
    await expect(firstCard).toBeVisible({ timeout: 10000 })

    // Start tracking only once the modal navigation begins, so the initial Discovery-page
    // load's own network activity (unrelated to this route pair) isn't counted.
    const tracker = countGetEventBySlugRequests(page)

    await firstCard.click()
    await expect(page).toHaveURL(/\/en\/events\/[a-z0-9-]+/)
    await expect(page.getByRole("dialog").getByRole("heading", { level: 1 })).toBeVisible()

    await page.waitForTimeout(1000)

    expect(tracker.count()).toBe(0)
  })

  // Story 1.6c (AC7) — proves the SSR-hydrated fetch is AUTHENTICATED, not just deduped: a
  // logged-in visitor who has already favorited an event sees the "favorited" state on first
  // paint, not a forced `false` momentarily corrected by a background refetch (the concrete
  // risk this story's Design Decision Dev Note escalated). Requires a real seeded, logged-in
  // session with at least one favorited event -- gated on the same E2E_AUTH_STORAGE_STATE
  // convention already used by favorites.spec.ts/etc., since this project's testing-trophy
  // convention for authenticated flows is against a real local dev DB, not a mocked one.
  test("shows an authenticated visitor's real isFavorited state on first render, not a forced false (Story 1.6c AC7)", async ({ page }) => {
    test.skip(!storageStatePath, "Set E2E_AUTH_STORAGE_STATE to run this authenticated hydration-correctness check.")

    await page.goto("/en/favorites")
    await expect(page.getByRole("heading", { level: 1, name: "My Favorites" })).toBeVisible()

    const firstCard = page.locator("article").first()
    await expect(firstCard).toBeVisible({ timeout: 15000 })
    const eventName = await firstCard.locator("h3").innerText()
    await firstCard.click()

    await expect(page).toHaveURL(/\/en\/events\/[a-z0-9-]+/)
    const modalTitle = page.getByRole("dialog").getByRole("heading", { level: 1 })
    await expect(modalTitle).toHaveText(eventName)

    // The very first render of the pressed favorite (aria-pressed="true") -- no intermediate unpressed flash corrected a moment later.
    // The modal's footer (or, for an ended event, the row under the title) carries the control.
    const favoriteButton = page.locator("role=dialog").getByRole("button", { name: "Favorite" })
    await expect(favoriteButton).toBeVisible({ timeout: 2000 })
    await expect(favoriteButton).toHaveAttribute("aria-pressed", "true")
  })

  // Story 12.5 (AC 17): the page header always has Back, also with list context.
  test("the event page has a Back control that goes to Discover", async ({ page }) => {
    await page.goto("/en/events/ongoing-culture-fest-2026-2027-fixed")
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
    await page.getByRole("button", { name: "Back to Events" }).click()
    await expect(page).toHaveURL(/\/en\/?(\?.*)?$/)
  })
})
