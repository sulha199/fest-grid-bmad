import { describe, expect, it } from "vitest"
import * as fs from "node:fs"
import * as path from "node:path"
import { findSinks, sinkIsFirstParty } from "@/test-support/ratchet-ast"

/**
 * Story 12.10 part B, Task B6 (old Story 12.11z, AD-57 Rule 1): the event detail never puts an organizer or scraped destination in the page.
 * A TypeScript-AST source scan (review round 2), DEFAULT-DENY (owner answer 10): every `href` attribute (any number per line, multi-line), `href:`
 * object property, spread on a link, `window.open(`, `location` write or call, `router.push(`, `router.replace(` and `redirect(` in the scanned
 * files is a finding unless
 *   (a) its value is a `/go/{id}` address, or a first-party route literal (starts with a single `/`, never an external URL), or
 *   (b) it is listed in `EXEMPTIONS` by file and exact value, with a reason and a story.
 * An exemption names one file and its exact value(s) and how often each may occur: a second `href={url}` in the same file is a new finding.
 * The exemption list can only shrink: a new entry needs the owner (the ceiling is pinned below: 8 approved in review round 1, 10 in round 2, 11 for Story 12.5a). A name-pattern denylist is not used.
 * The second destination-bearing anchor (the Continue link of the warning page) lives under `features/go/` and has its own scan.
 */

const repoRoot = path.resolve(process.cwd(), "../..")
const SCANNED_ROOTS = [
  "packages/ui/src/features/events",
  "apps/web/src/features/events",
  "apps/web/src/app/[locale]/events",
  "apps/web/src/app/[locale]/@modal",
  // Rendered in the organizer row of the event detail (review round 2): a file root, not a directory.
  "packages/ui/src/features/subscriptions/SubscribedAccountCard.tsx",
]

/** `value` and `alsoValues` are the exact destination expressions of one file and one reason; `count` is how often EACH may occur (default 1). */
export type Exemption = { file: string; value: string; alsoValues?: string[]; reason: string; story: string; count?: number }

const valuesOf = (e: Exemption) => [e.value, ...(e.alsoValues ?? [])]

export const EXEMPTIONS: ReadonlyArray<Exemption> = [
  {
    file: "packages/ui/src/features/events/RevealedNumberBlock.tsx",
    value: "`tel:${phoneE164}`",
    reason: "the one post-reveal `tel:` anchor (readiness G1-4, owner answer 4): built only from the `phoneE164` of a REVEALED answer after the strict E.164 check; never a stored URL",
    story: "12.10 part B",
  },
  {
    file: "packages/ui/src/features/events/RegistrationContactPreviewDialog.tsx",
    value: "openHref",
    reason: "the prop is the `/go/{id}?lang=en|id` address that the web builds in `goHref` (a test pins it); the dialog never builds an outbound address itself",
    story: "12.10 part B",
  },
  {
    file: "packages/ui/src/features/events/EventActionPanel.tsx",
    value: "directionsHref",
    count: 2,
    reason: "the map link is first-party navigation built from the place by `buildLocationMapUrl` (exempt by name: calendar, share, map link)",
    story: "12.5",
  },
  {
    file: "packages/ui/src/features/events/RegistrationStatusBlock.tsx",
    value: "lowConfidence.postHref",
    reason: "the link to the original post of a registration option read from an image: the same source-post address the Sources row already links, not an organizer destination (owner approved this one exemption at the Pre-Coding Approval Gate, 2026-12-23; moving source links onto `/go/` stays outside this story, owner answer 21 of Story 12.10)",
    story: "12.5a",
  },
  {
    file: "packages/ui/src/features/events/EventDetailView.tsx",
    value: "privateContactLinkUrl",
    reason: "the link to the source post for a private contact (a source-post link; moving source links onto `/go/` is outside part B, owner answer 21)",
    story: "3.6i",
  },
  {
    file: "packages/ui/src/features/events/EventDetailView.tsx",
    value: "group.seeAllHref || undefined",
    reason: "the 'see all' link of a related-events group: a first-party list route built by the web",
    story: "3.6u",
  },
  {
    file: "packages/ui/src/features/events/EventSourcePosts.tsx",
    value: "link.href",
    alsoValues: ["href", "originalPostUrl", "sourcePostUrl"],
    reason: "source-post links under 'Sources' (original post and source post); not an organizer destination, and not on `/go/` today (owner answer 21)",
    story: "3.6",
  },
  {
    file: "packages/ui/src/features/events/EventImage.tsx",
    value: "targetLink",
    reason: "the 'view it on the original post' link of an unavailable video: a source-post link (owner answer 21)",
    story: "3.7i",
  },
  {
    file: "packages/ui/src/features/events/EventCard.tsx",
    value: "href",
    reason: "the card's own link prop (`<a href>` of a related-event card): first-party `/events/{slug}` routes set by the web; the card never builds an address (owner, review round 2)",
    story: "3.6",
  },
  {
    file: "packages/ui/src/features/subscriptions/SubscribedAccountCard.tsx",
    value: "accountHref",
    reason: "the organizer row's account link prop: the web wrapper passes none today; an address set by a caller is exempt by name here and not built in the card (owner, review round 2)",
    story: "3.6",
  },
  {
    file: "apps/web/src/features/events/CalendarView.tsx",
    value: "url",
    reason: "first-party navigation to `/events/{slug}` built three lines above from the schedule's own slug",
    story: "calendar view",
  },
]

// Owner, review round 2 (popup 2026-12-21, "Ceiling 10: add the 2"): the TypeScript scan sees two destinations the line scan did not; the ceiling
// goes from 8 to 10 and can only shrink. Story 12.5a (owner, Pre-Coding Approval Gate 2026-12-23): 11, for the low-confidence link to the original post.
const EXEMPTION_COUNT_CEILING = 11

type Finding = { file: string; line: number; value: string }

export function scanSource(file: string, source: string): Finding[] {
  // TypeScript AST scan (review round 2): every `href` attribute (also multi-line, several per line), `href` object property, spread on a link,
  // `window.open`, `location.*` write or call, router call and redirect. Comments are not code, strings are not comments.
  return findSinks(file, source).map(({ file: f, line, value }) => ({ file: f, line, value }))
}

/** The findings of the files that are neither first-party (see `isFirstPartyValue`) nor covered by an exemption (file, value, at most `count` times). */
export function findViolations(files: Record<string, string>, exemptions: ReadonlyArray<Exemption>): Finding[] {
  const out: Finding[] = []
  for (const [file, source] of Object.entries(files)) {
    const used = new Map<string, number>()
    for (const sink of findSinks(file, source)) {
      if (sinkIsFirstParty(sink)) continue
      const exemption = exemptions.find((e) => e.file === file && valuesOf(e).includes(sink.value))
      const seen = (used.get(sink.value) ?? 0) + 1
      used.set(sink.value, seen)
      // A second `href={url}` in a file that exempts one is a NEW destination, not the exempt one (occurrence count, review round 2).
      if (exemption && seen <= (exemption.count ?? 1)) continue
      out.push({ file, line: sink.line, value: sink.value })
    }
  }
  return out
}

function isTestFile(file: string) {
  return /\.(test|spec)\.[cm]?[jt]sx?$/.test(file) || file.includes("__tests__")
}

function collect(dir: string, out: Record<string, string>) {
  if (!fs.existsSync(dir)) return
  if (fs.statSync(dir).isFile()) {
    out[path.relative(repoRoot, dir).split(path.sep).join("/")] = fs.readFileSync(dir, "utf8")
    return
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".next") continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) collect(full, out)
    else {
      const key = path.relative(repoRoot, full).split(path.sep).join("/")
      if (/\.(tsx?|jsx?)$/.test(entry.name) && !isTestFile(key)) out[key] = fs.readFileSync(full, "utf8")
    }
  }
}

const sources: Record<string, string> = {}
for (const root of SCANNED_ROOTS) collect(path.join(repoRoot, root), sources)

describe("the event detail renders organizer destinations only as /go/ links (Story 12.10 part B, old 12.11z)", () => {
  it("scans real sources (a renamed root cannot pass vacuously)", () => {
    for (const root of SCANNED_ROOTS) {
      expect(fs.existsSync(path.join(repoRoot, root)), root).toBe(true)
      expect(Object.keys(sources).some((f) => f === root || f.startsWith(`${root}/`)), `${root} has no scanned source`).toBe(true)
    }
    expect(Object.keys(sources).length).toBeGreaterThan(30)
  })

  it("has no unlisted href, window.open or location write in the event detail", () => {
    expect(findViolations(sources, EXEMPTIONS)).toEqual([])
  })

  it("the exemption list can only shrink: each entry has a reason and a story, none is stale, the count is pinned", () => {
    expect(EXEMPTIONS.length).toBeLessThanOrEqual(EXEMPTION_COUNT_CEILING)
    for (const e of EXEMPTIONS) {
      expect(e.reason.trim().length, e.file).toBeGreaterThan(0)
      expect(e.story.trim().length, e.file).toBeGreaterThan(0)
      expect(e.file in sources, `${e.file} is listed but is not a scanned source`).toBe(true)
      for (const value of valuesOf(e)) {
        const seen = scanSource(e.file, sources[e.file]).filter((f) => f.value === value).length
        expect(seen, `${e.file} has ${seen} of ${value}, the entry says ${e.count ?? 1}: remove or fix the entry`).toBe(e.count ?? 1)
      }
    }
  })

  it("the one tel: anchor lives in RevealedNumberBlock.tsx, is exactly `tel:${phoneE164}`, and the value is E.164-checked first", () => {
    const telFiles = Object.entries(sources).filter(([, s]) => /["'`]tel:/.test(s) && !s.trimStart().startsWith("//")).map(([f]) => f)
    expect(telFiles).toEqual(["packages/ui/src/features/events/RevealedNumberBlock.tsx"])
    const src = sources["packages/ui/src/features/events/RevealedNumberBlock.tsx"]
    expect(src).toContain("href={`tel:${phoneE164}`}")
    expect(src).toMatch(/isE164Phone\(phoneE164\)/)
    expect(src.match(/tel:/g)?.length).toBeGreaterThanOrEqual(1)
  })

  describe("the scan itself (a fixture proves how it fails)", () => {
    const values = (src: string, exemptions: Exemption[] = []) => findViolations({ "x/F.tsx": src }, exemptions).map((f) => f.value)

    it("finds a bad href, a bad window.open and a bad location write", () => {
      const bad = ["export function Bad({ option, link }) {", "  window.open(link.url)", "  location.href = option.url", "  return <a href={option.url}>x</a>", "}"].join("\n")
      expect(values(bad).sort()).toEqual(["link.url", "option.url", "option.url"])
    })
    it("also finds assign, replace, router calls, redirect, window.location = and multi-line or second hrefs on one line", () => {
      const src = [
        "location.assign(x); location.replace(y); router.push(z); router.replace(w)",
        "window.location = q",
        "redirect(r)",
        "const el = <div><a href={a1}>1</a><a href={a2}>2</a><a",
        "  href={",
        "    a3",
        "  }>3</a></div>",
      ].join("\n")
      expect(values(src)).toEqual(["x", "y", "z", "w", "q", "r", "a1", "a2", "a3"])
    })
    it("finds a spread on a link and an href object property, not a spread on a div", () => {
      expect(values("const a = <a {...props}>x</a>; const b = { href: u }; const c = { href }")).toEqual(["...props", "u", "href"])
      expect(values("const a = <div {...props}>x</div>")).toEqual([])
    })
    it("allows /go/ links, first-party route literals and a listed exemption, and ignores real comments only", () => {
      const ok = [
        "// <a href={option.url}>",
        "/* window.open(link.url) */",
        "export const A = () => <><a href={`/go/${link.id}`}>x</a><Link href=\"/settings/api-keys\">x</Link><a href={directionsHref}>x</a></>",
        "window.location.assign(`/api/calendar/ics?${q}`)",
        "router.push(`/?q=${q}`)",
      ].join("\n")
      expect(values(ok, [{ file: "x/F.tsx", value: "directionsHref", reason: "r", story: "s" }])).toEqual([])
    })
    it("a comment marker inside a string does not hide the rest of the line", () => {
      expect(values('const u = "http://x"; window.open(link.url)')).toEqual(["link.url"])
      expect(values('const g = "/*"; window.open(link.url); const h = "*/"')).toEqual(["link.url"])
    })
    it("does not allow a protocol-relative or external literal, nor a slash followed by an interpolation", () => {
      expect(values('<a href="//evil.test/x">a</a>\n<a href="https://evil.test">b</a>\nwindow.open("https://evil.test")')).toHaveLength(3)
      expect(values("<a href={`/${x}`}>a</a>")).toEqual(["`/${x}`"])
    })
    it("an exemption matches the exact value only, and only as often as its count", () => {
      const exemptions: Exemption[] = [{ file: "x/F.tsx", value: "url", reason: "r", story: "s" }]
      expect(values("<a href={urlTwo}>x</a>", exemptions)).toHaveLength(1)
      expect(values("<a href={url}>x</a>", exemptions)).toEqual([])
      expect(values("<a href={url}>x</a><a href={url}>y</a>", exemptions)).toEqual(["url"])
      expect(values("<a href={url}>x</a><a href={url}>y</a>", [{ ...exemptions[0], count: 2 }])).toEqual([])
    })
  })
})
