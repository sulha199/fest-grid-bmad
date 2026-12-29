import { test, expect } from "@playwright/test"

// Story 17.3 (BUG-261204-h1g, owner D6): every page but the widget refuses to be framed by another origin (`frame-ancestors 'self'`);
// the event route keeps its Instagram CSP; the widget route sends neither `frame-ancestors` nor `X-Frame-Options`.
test.describe("Security headers (Story 17.3)", () => {
  for (const path of ["/en", "/en/login"]) {
    test(`${path} sends frame-ancestors 'self'`, async ({ request }) => {
      const response = await request.get(path)
      expect(response.headers()["content-security-policy"] ?? "").toContain("frame-ancestors 'self'")
    })
  }

  test("an event page keeps its script-src and also sends frame-ancestors 'self'", async ({ request }) => {
    const response = await request.get("/en/events/ongoing-culture-fest-2026-2027-fixed")
    const csp = response.headers()["content-security-policy"] ?? ""
    expect(csp).toContain("script-src")
    expect(csp).toContain("frame-ancestors 'self'")
  })

  test("the widget route sends no frame-ancestors and no x-frame-options", async ({ request }) => {
    const response = await request.get("/en/widget/3f2b8c1e-9d4a-4b6e-8a57-1c2d3e4f5a6b")
    expect(response.headers()["content-security-policy"] ?? "").not.toContain("frame-ancestors")
    expect(response.headers()["x-frame-options"]).toBeUndefined()
  })
})
