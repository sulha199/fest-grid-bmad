import { describe, expect, it } from "vitest"
import * as fs from "node:fs"
import * as path from "node:path"

/**
 * Story 12.10 part B, Task B6 (old Story 12.11z, AD-57 Rule 1): the event detail never puts an organizer or scraped destination in the page.
 * A source scan, DEFAULT-DENY (owner answer 10): every `href=`, `window.open(`, `location.href =`, `location.assign(`, `location.replace(`,
 * `router.push(` and `router.replace(` in the scanned files is a finding unless
 *   (a) its value is a `/go/{id}` address, or a first-party route literal (starts with a single `/`, never an external URL), or
 *   (b) it is listed in `EXEMPTIONS` by file and exact value, with a reason and a story.
 * The exemption list can only shrink: a new entry needs the owner (the count is pinned below). A name-pattern denylist is not used.
 * The second destination-bearing anchor (the Continue link of the warning page) lives under `features/go/` and has its own scan.
 */

const repoRoot = path.resolve(process.cwd(), "../..")
const SCANNED_ROOTS = [
  "packages/ui/src/features/events",
  "apps/web/src/features/events",
  "apps/web/src/app/[locale]/events",
  "apps/web/src/app/[locale]/@modal",
]

export type Exemption = { file: string; value: string; reason: string; story: string }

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
    reason: "the map link is first-party navigation built from the place by `buildLocationMapUrl` (exempt by name: calendar, share, map link)",
    story: "12.5",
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
    file: "apps/web/src/features/events/CalendarView.tsx",
    value: "url",
    reason: "first-party navigation to `/events/{slug}` built three lines above from the schedule's own slug",
    story: "calendar view",
  },
]

const EXEMPTION_COUNT_CEILING = 8

type Finding = { file: string; line: number; value: string }

const CALL_PATTERNS: RegExp[] = [
  /\bwindow\.open\(/,
  /\blocation\.assign\(/,
  /\blocation\.replace\(/,
  /\brouter\.push\(/,
  /\brouter\.replace\(/,
]

/** The text from `start` up to the matching close bracket (or the end of the first top-level argument). */
function readBalanced(text: string, start: number, open: string, close: string, stopAtComma: boolean): string {
  let depth = 0
  let quote: string | null = null
  let out = ""
  for (let i = start; i < text.length; i++) {
    const ch = text[i]
    if (quote) {
      out += ch
      if (ch === "\\") out += text[++i] ?? ""
      else if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch
      out += ch
      continue
    }
    if (ch === open) depth++
    if (ch === close) {
      if (depth === 0) return out.trim()
      depth--
    }
    if (stopAtComma && ch === "," && depth === 0) return out.trim()
    out += ch
  }
  return out.trim()
}

function isAllowedValue(value: string): boolean {
  const bare = value.replace(/^[`'"]/, "")
  if (bare.startsWith("/go/")) return true
  // A first-party route literal: one leading slash, never `//host` and never a scheme.
  return /^\/(?!\/)/.test(bare) && /^[`'"]/.test(value)
}

export function scanSource(file: string, source: string): Finding[] {
  const findings: Finding[] = []
  const lines = source.split("\n")
  lines.forEach((rawLine, index) => {
    const trimmed = rawLine.trim()
    if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*")) return
    const rest = lines.slice(index, index + 4).join("\n")
    const line = rawLine
    const hrefAt = line.search(/\bhref=/)
    if (hrefAt >= 0) {
      const offset = rest.indexOf("href=") + "href=".length
      const first = rest[offset]
      const value =
        first === "{"
          ? readBalanced(rest, offset + 1, "{", "}", false)
          : first === '"' || first === "'"
            ? first + readBalanced(rest, offset + 1, "\u0000", first, false) + first
            : rest.slice(offset).split(/\s/)[0]
      findings.push({ file, line: index + 1, value })
    }
    const locAt = line.search(/\blocation\.href\s*=[^=]/)
    if (locAt >= 0) {
      const offset = rest.indexOf("=", rest.search(/\blocation\.href/)) + 1
      findings.push({ file, line: index + 1, value: rest.slice(offset).split(/;|\n/)[0].trim() })
    }
    for (const pattern of CALL_PATTERNS) {
      const match = pattern.exec(line)
      if (!match) continue
      const offset = rest.indexOf(match[0]) + match[0].length
      findings.push({ file, line: index + 1, value: readBalanced(rest, offset, "(", ")", true) })
    }
  })
  return findings
}

export function findViolations(files: Record<string, string>, exemptions: ReadonlyArray<Exemption>): Finding[] {
  const out: Finding[] = []
  for (const [file, source] of Object.entries(files)) {
    for (const finding of scanSource(file, source)) {
      if (isAllowedValue(finding.value)) continue
      if (exemptions.some((e) => e.file === file && e.value === finding.value)) continue
      out.push(finding)
    }
  }
  return out
}

function isTestFile(file: string) {
  return /\.(test|spec)\.[cm]?[jt]sx?$/.test(file) || file.includes("__tests__")
}

function collect(dir: string, out: Record<string, string>) {
  if (!fs.existsSync(dir)) return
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
      expect(Object.keys(sources).some((f) => f.startsWith(`${root}/`)), `${root} has no scanned source`).toBe(true)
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
      const seen = scanSource(e.file, sources[e.file]).some((f) => f.value === e.value)
      expect(seen, `${e.file} no longer has ${e.value}: remove the stale entry`).toBe(true)
    }
  })

  it("the one tel: anchor lives in RevealedNumberBlock.tsx, is exactly `tel:${phoneE164}`, and the value is E.164-checked first", () => {
    const telFiles = Object.entries(sources).filter(([, s]) => /["'`]tel:/.test(s) && !s.trimStart().startsWith("//")).map(([f]) => f)
    expect(telFiles).toEqual(["packages/ui/src/features/events/RevealedNumberBlock.tsx"])
    const src = sources["packages/ui/src/features/events/RevealedNumberBlock.tsx"]
    expect(src).toContain("href={`tel:${phoneE164}`}")
    expect(src).toMatch(/E164_PATTERN\.test\(phoneE164\)/)
    expect(src.match(/tel:/g)?.length).toBeGreaterThanOrEqual(1)
  })

  describe("the scan itself (a fixture proves how it fails)", () => {
    const bad = {
      "x/Bad.tsx": [
        "export function Bad({ option, link }) {",
        "  window.open(link.url)",
        "  location.href = option.url",
        "  return <a href={option.url}>x</a>",
        "}",
      ].join("\n"),
    }
    it("finds a bad href, a bad window.open and a bad location write", () => {
      const findings = findViolations(bad, [])
      expect(findings.map((f) => f.value).sort()).toEqual(["link.url", "option.url", "option.url"].sort())
    })
    it("also finds assign, replace and router.push of a non-literal", () => {
      const src = "location.assign(x)\nlocation.replace(y)\nrouter.push(z)\nrouter.replace(w)"
      expect(findViolations({ "x/A.ts": src }, []).map((f) => f.value)).toEqual(["x", "y", "z", "w"])
    })
    it("allows /go/ links, first-party route literals and a listed exemption, and ignores comments", () => {
      const ok = [
        "// href={option.url} is not code",
        " * window.open(link.url)",
        "<a href={`/go/${link.id}`}>x</a>",
        '<Link href="/settings/api-keys">x</Link>',
        "window.location.assign(`/api/calendar/ics?${q}`)",
        "<a href={directionsHref}>x</a>",
      ].join("\n")
      const exemptions: Exemption[] = [{ file: "x/Ok.tsx", value: "directionsHref", reason: "r", story: "s" }]
      expect(findViolations({ "x/Ok.tsx": ok }, exemptions)).toEqual([])
    })
    it("does not allow a protocol-relative or external literal", () => {
      const src = '<a href="//evil.test/x">a</a>\n<a href="https://evil.test">b</a>\nwindow.open("https://evil.test")'
      expect(findViolations({ "x/E.tsx": src }, [])).toHaveLength(3)
    })
    it("an exemption matches the exact value only", () => {
      const src = "<a href={directionsHref2}>x</a>"
      const exemptions: Exemption[] = [{ file: "x/A.tsx", value: "directionsHref", reason: "r", story: "s" }]
      expect(findViolations({ "x/A.tsx": src }, exemptions)).toHaveLength(1)
    })
  })
})
