import { describe, expect, it } from "vitest"
import * as fs from "node:fs"
import * as path from "node:path"
import * as ts from "typescript"
import { parseSource } from "@/test-support/ratchet-ast"

/**
 * Story 16.2 (AD-70 rule 3, AC 4, contracts 6.4): the date on a card is the date the list is sorted by, so every page that renders
 * `<EventListView>` passes the viewer's zone (`viewerTimezone`). `EventListView` reads no scoped zone (no page sets one), so a page that
 * forgets the prop would silently count the UTC day. A source scan (precedent: `registration-contact.ratchet.test.ts`); it names the file.
 */

const repoRoot = path.resolve(process.cwd(), "../..")
const SCANNED_ROOT = "apps/web/src"
const SKIPPED_DIRS = new Set(["generated", "node_modules", ".next", "dist", "coverage"])

function isTestFile(file: string) {
  return /\.(test|spec)\.[cm]?[jt]sx?$/.test(file) || file.includes("__tests__")
}

/** The number of `<EventListView ...>` elements in the source, and how many of them carry a `viewerTimezone` attribute. */
export function countEventListViews(file: string, source: string): { total: number; withZone: number } {
  const sf = parseSource(file, source)
  let total = 0
  let withZone = 0
  const visit = (node: ts.Node) => {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(sf) === "EventListView") {
      total += 1
      const hasZone = node.attributes.properties.some((p) => ts.isJsxAttribute(p) && p.name.getText(sf) === "viewerTimezone" && p.initializer !== undefined)
      if (hasZone) withZone += 1
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return { total, withZone }
}

function collect(dir: string, out: Record<string, string>) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIPPED_DIRS.has(entry.name)) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) collect(full, out)
    else if (/\.tsx$/.test(entry.name)) {
      const key = path.relative(repoRoot, full).split(path.sep).join("/")
      if (!isTestFile(key)) out[key] = fs.readFileSync(full, "utf8")
    }
  }
}

/**
 * The pages of Story 16.2 Task 6, plus the Scout page (Story 16.10). A new page with an `<EventListView>` fails the first case until it is added here, on purpose.
 * The second case checks that the `viewerTimezone` attribute is present on every use; it does not check its value.
 */
const EXPECTED_PAGES = [
  "apps/web/src/app/[locale]/home-content.tsx",
  "apps/web/src/app/[locale]/feed/feed-content.tsx",
  "apps/web/src/app/[locale]/favorites/favorites-content.tsx",
  "apps/web/src/app/[locale]/history/history-content.tsx",
  "apps/web/src/app/[locale]/archive/archive-content.tsx",
  "apps/web/src/app/[locale]/[platformSlug]/[username]/account-content.tsx",
  "apps/web/src/app/[locale]/posts/[platformSlug]/[postType]/[platformPostId]/events/post-events-content.tsx",
  "apps/web/src/app/[locale]/scout/scout-content.tsx",
]

describe("every <EventListView> passes viewerTimezone (Story 16.2)", () => {
  const sources: Record<string, string> = {}
  collect(path.join(repoRoot, SCANNED_ROOT), sources)
  const counts = Object.entries(sources).map(([file, source]) => ({ file, ...countEventListViews(file, source) })).filter((c) => c.total > 0)

  it("finds the pages that render the list", () => {
    expect(counts.map((c) => c.file).sort()).toEqual([...EXPECTED_PAGES].sort())
  })

  it("every list element carries the prop (a page without it fails here and is named)", () => {
    const missing = counts.filter((c) => c.withZone !== c.total).map((c) => c.file)
    expect(missing).toEqual([])
  })

  it("negative controls: the scan sees a missing prop, an empty one and a present one", () => {
    expect(countEventListViews("a.tsx", "const a = <EventListView status='success' />")).toEqual({ total: 1, withZone: 0 })
    expect(countEventListViews("a.tsx", "const a = <EventListView status='success' viewerTimezone />")).toEqual({ total: 1, withZone: 0 })
    expect(countEventListViews("a.tsx", "const a = <EventListView status='success' viewerTimezone={timezone}>x</EventListView>")).toEqual({ total: 1, withZone: 1 })
    expect(countEventListViews("a.tsx", "const a = <div><EventListView viewerTimezone={z} /><EventListView /></div>")).toEqual({ total: 2, withZone: 1 })
  })
})
