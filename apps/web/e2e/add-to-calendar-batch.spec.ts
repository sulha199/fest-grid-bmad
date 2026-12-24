import { readFile } from "node:fs/promises";
import { test, expect, type Page, type Request } from "@playwright/test";

// Seeded fixture (packages/database/seed.ts): an event with two schedules. Signed in as the plain seeded
// user (E2E_FAKE_AUTH=1 provides the storage state) -- adding to a calendar needs a session.
const EVENT_SLUG = "upcoming-family-workshop-2027-fixed";
const storageStatePath = process.env.E2E_AUTH_USER_STORAGE_STATE ?? process.env.E2E_AUTH_STORAGE_STATE;
if (storageStatePath) {
  test.use({ storageState: storageStatePath });
}

// The two tests share one user's calendar rows, so they must not interleave.
test.describe.configure({ mode: "serial" });

type CalendarOperation = { name: "setCalendarAdditions" | "toggleCalendarAddition"; variables: Record<string, unknown> };

function trackCalendarRequests(page: Page): CalendarOperation[] {
  const seen: CalendarOperation[] = [];
  page.on("request", (request: Request) => {
    if (!request.url().includes("/api/graphql") || request.method() !== "POST") return;
    try {
      const body = JSON.parse(request.postData() ?? "{}") as { query?: string; variables?: Record<string, unknown> };
      const match = /mutation\s+(setCalendarAdditions|toggleCalendarAddition)\b/.exec(body.query ?? "");
      if (match) seen.push({ name: match[1] as CalendarOperation["name"], variables: body.variables ?? {} });
    } catch {
      // not a JSON GraphQL request
    }
  });
  return seen;
}

const sheetOf = (page: Page) => page.getByRole("dialog", { name: "Add to your calendar" });

async function closeSheet(page: Page) {
  await page.keyboard.press("Escape");
  await expect(sheetOf(page)).toBeHidden();
}

function trackDownloads(page: Page): string[] {
  const urls: string[] = [];
  page.on("download", (download) => urls.push(download.url()));
  return urls;
}

async function openEvent(page: Page) {
  await page.goto(`/en/events/${EVENT_SLUG}`);
  await expect(page.getByRole("heading", { level: 1, name: "Upcoming Family Workshop 2027" })).toBeVisible();
  // Story 12.5: the action panel (outside the <article>) also has an "Add to Calendar" primary; the per-schedule toggles are inside it.
  const icons = page.locator("article").getByRole("button", { name: "Remind me: Add to Calendar", exact: true }).filter({ has: page.locator("svg") });
  await expect(icons).toHaveCount(2);
  return icons;
}

/** Start every test from "nothing added" so assertions don't depend on a previous run. */
async function removeAllAdded(page: Page, icons: ReturnType<Page["getByRole"]>) {
  for (let i = 0; i < 2; i++) {
    if ((await icons.nth(i).getAttribute("aria-pressed")) === "true") {
      const saved = page.waitForResponse((r) => r.url().includes("/api/graphql") && (r.request().postData() ?? "").includes("CalendarAddition"));
      await icons.nth(i).click();
      await saved;
      await expect(icons.nth(i)).toHaveAttribute("aria-pressed", "false");
    }
  }
}

test.describe("Add to calendar -- batch mutation and calendar choices (seed: " + EVENT_SLUG + ")", () => {
  test("per-schedule icon: one batched request per click, a schedule is added only when a calendar choice is pressed, others stay added", async ({ page }) => {
    test.skip(!storageStatePath, "Set E2E_FAKE_AUTH=1 (or E2E_AUTH_USER_STORAGE_STATE) to run the signed-in calendar flow.");

    const icons = await openEvent(page);
    await removeAllAdded(page, icons);

    const operations = trackCalendarRequests(page);
    const downloads = trackDownloads(page);
    const sheet = sheetOf(page);

    // 1. Toggle schedule 1 ON: one batched request, and the choices for exactly that schedule. Nothing downloads by itself.
    await icons.nth(0).click();
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("listitem")).toHaveCount(1);
    expect(downloads).toHaveLength(0);
    // Opening the sheet records nothing.
    expect(operations).toHaveLength(0);

    // Google and Outlook are first-party routes that redirect to the filled-in form of the service.
    for (const [name, host] of [["Google Calendar", "https://calendar.google.com/"], ["Outlook.com", "https://outlook.live.com/"]]) {
      const href = await sheet.getByRole("link", { name: new RegExp(`^${name.replace(".", "\\.")}:`) }).getAttribute("href");
      expect(href).toMatch(/^\/api\/calendar\//);
      const response = await page.request.get(href!, { maxRedirects: 0 });
      expect(response.status()).toBe(302);
      expect(response.headers()["location"]).toContain(host);
      expect(response.headers()["location"]).toContain(encodeURIComponent(`/en/events/${EVENT_SLUG}`));
    }

    // The file is named after the event (and the schedule) and leads with the event link.
    const download = page.waitForEvent("download");
    await sheet.getByRole("link", { name: /^Download file/ }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(new RegExp(`^${EVENT_SLUG}[a-z0-9-]*\\.ics$`));
    const text = (await readFile(await file.path(), "utf8")).replace(/\r\n[ \t]/g, "");
    expect(text).toContain("BEGIN:VCALENDAR");
    expect(text).toContain(`/en/events/${EVENT_SLUG}`);
    expect(text).toContain("DESCRIPTION:Event details and latest updates on FestDaily:");
    await closeSheet(page);
    // (The page behind the modal sheet is hidden from role queries, so its state is read once the sheet is closed.)
    await expect(icons.nth(0)).toHaveAttribute("aria-pressed", "true");
    expect(operations).toHaveLength(1);

    // 2. Toggle schedule 2 ON and close without choosing: it stays off.
    await icons.nth(1).click();
    await closeSheet(page);
    await expect(icons.nth(1)).toHaveAttribute("aria-pressed", "false");
    expect(operations).toHaveLength(1);

    // Again, now choosing: it is added, and schedule 1 must still be added (regression: the icon used to send only
    // [thisScheduleId], which un-added every other added schedule).
    await icons.nth(1).click();
    await expect(sheet.getByRole("listitem")).toHaveCount(1);
    const second = page.waitForEvent("download");
    await sheet.getByRole("link", { name: /^Download file/ }).click();
    await second;
    await closeSheet(page);
    await expect(icons.nth(1)).toHaveAttribute("aria-pressed", "true");
    await expect(icons.nth(0)).toHaveAttribute("aria-pressed", "true");

    // 3. Toggle schedule 1 OFF: no sheet; schedule 2 stays added.
    await icons.nth(0).click();
    await expect(icons.nth(0)).toHaveAttribute("aria-pressed", "false");
    await expect(icons.nth(1)).toHaveAttribute("aria-pressed", "true");
    await page.waitForTimeout(1500);
    await expect(sheet).toBeHidden();
    expect(downloads).toHaveLength(2);

    // Every recorded change was exactly one batch request; the old per-schedule mutation is never used.
    expect(operations.map((o) => o.name)).toEqual(["setCalendarAdditions", "setCalendarAdditions", "setCalendarAdditions"]);

    // 4. The server really persisted it: a fresh load shows schedule 2 added, schedule 1 not.
    await page.reload();
    await expect(icons.nth(0)).toHaveAttribute("aria-pressed", "false");
    await expect(icons.nth(1)).toHaveAttribute("aria-pressed", "true");

    await removeAllAdded(page, icons);
  });

  test("dialog: confirming two schedules sends ONE request and offers both, together in ONE .ics", async ({ page }) => {
    test.skip(!storageStatePath, "Set E2E_FAKE_AUTH=1 (or E2E_AUTH_USER_STORAGE_STATE) to run the signed-in calendar flow.");

    const icons = await openEvent(page);
    await removeAllAdded(page, icons);

    const operations = trackCalendarRequests(page);
    const downloads = trackDownloads(page);

    // Story 12.5: the dialog is opened from the visible action panel (the side card at lg, the bar below it), not from the menu.
    await page.getByRole("region", { name: "Event actions" }).getByRole("button", { name: /^(Add to )?Calendar$/ }).click();
    const dialog = page.getByRole("dialog", { name: "Add to Calendar" });
    await expect(dialog).toBeVisible();
    for (const checkbox of await dialog.getByRole("checkbox").all()) {
      await checkbox.check();
    }

    await dialog.getByRole("button", { name: "Confirm" }).click();
    const sheet = sheetOf(page);
    await expect(sheet.getByRole("listitem")).toHaveCount(2);
    await expect(dialog).toBeHidden();
    expect(operations).toHaveLength(0);

    const download = page.waitForEvent("download");
    await sheet.getByRole("link", { name: "Download all schedules (.ics)" }).click();
    await download;

    expect(operations).toHaveLength(1);
    expect(operations[0].name).toBe("setCalendarAdditions");
    const changes = operations[0].variables.changes as { scheduleId: string; isAddedToCalendar: boolean }[];
    expect(changes).toHaveLength(2);
    expect(changes.every((c) => c.isAddedToCalendar)).toBe(true);

    expect(downloads).toHaveLength(1);
    await closeSheet(page);
    const scheduleIds = new URL(downloads[0], "http://localhost").searchParams.getAll("scheduleId");
    expect(scheduleIds.sort()).toEqual(changes.map((c) => String(c.scheduleId)).sort());

    await expect(icons.nth(0)).toHaveAttribute("aria-pressed", "true");
    await expect(icons.nth(1)).toHaveAttribute("aria-pressed", "true");

    await removeAllAdded(page, icons);
  });
});
