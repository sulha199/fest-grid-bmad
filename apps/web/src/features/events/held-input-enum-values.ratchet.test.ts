import { describe, expect, it } from "vitest"
import * as fs from "node:fs"
import * as path from "node:path"
import { EventCategory, EventType, HELD_INPUT_ENUM_VALUES, withoutHeldInputValues } from "@festgrid/shared-types"

/**
 * Story 11.27 (AC 16, deploy order): the web deploys before the API, so the values in HELD_INPUT_ENUM_VALUES must not be OFFERED as inputs
 * (filter chips, correction options) until Story 11.28 lifts the hold. A source scan of the non-test files under apps/web/src and
 * packages/ui/src: every `Object.values(EventType)` or `Object.values(EventCategory)` must be either
 *   (a) the argument of `buildEnumLabels(` (labels and display are never held, so a stored or URL-supplied new value still has a name), or
 *   (b) the first argument of `withoutHeldInputValues(` (the one filter over the one constant in packages/shared-types).
 * Known limit: a hand-written literal list of values is invisible to the scan; review for that. Story 11.28 empties or removes the
 * constant and keeps this test.
 */

const repoRoot = path.resolve(process.cwd(), "../..")
const SCANNED_ROOTS = ["apps/web/src", "packages/ui/src"]
const OFFER_PATTERN = /Object\.values\(\s*(EventType|EventCategory)\s*\)/g
const ALLOWED_PREFIXES = ["buildEnumLabels(", "withoutHeldInputValues("]

export function findUnheldOfferings(source: string): string[] {
  const offenders: string[] = []
  for (const match of source.matchAll(OFFER_PATTERN)) {
    const before = source.slice(Math.max(0, match.index - 40), match.index).replace(/\s+/g, "")
    if (!ALLOWED_PREFIXES.some((prefix) => before.endsWith(prefix))) offenders.push(match[0])
  }
  return offenders
}

function listSources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === "node_modules" || entry.name === "generated" ? [] : listSources(full)
    return /\.(ts|tsx)$/.test(entry.name) && !/\.(test|spec)\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".d.ts") ? [full] : []
  })
}

describe("held input enum values (Story 11.27)", () => {
  it("the constant holds exactly the three new values", () => {
    expect([...HELD_INPUT_ENUM_VALUES].sort()).toEqual([EventType.ACTIVITY, EventCategory.NATURE_AND_ADVENTURE, EventCategory.PARENTING].sort())
  })

  it("withoutHeldInputValues drops held values, keeps the others in order, and keeps a held value the event already carries", () => {
    expect(withoutHeldInputValues(Object.values(EventType))).not.toContain("ACTIVITY")
    expect(withoutHeldInputValues(Object.values(EventType))).toHaveLength(Object.values(EventType).length - 1)
    const categories = withoutHeldInputValues(Object.values(EventCategory))
    expect(categories).toHaveLength(Object.values(EventCategory).length - 2)
    expect(categories[categories.length - 1]).toBe("OTHER")
    expect(withoutHeldInputValues(Object.values(EventType), ["ACTIVITY"])).toContain("ACTIVITY")
    expect(withoutHeldInputValues(Object.values(EventCategory), ["PARENTING"])).toContain("PARENTING")
    expect(withoutHeldInputValues(Object.values(EventCategory), ["PARENTING"])).not.toContain("NATURE_AND_ADVENTURE")
  })

  it("no list that offers EventType or EventCategory values as an input bypasses the constant", () => {
    const files = SCANNED_ROOTS.flatMap((root) => listSources(path.join(repoRoot, root)))
    expect(files.length).toBeGreaterThan(100)
    const offenders: string[] = []
    let occurrences = 0
    for (const file of files) {
      const source = fs.readFileSync(file, "utf8")
      occurrences += [...source.matchAll(OFFER_PATTERN)].length
      for (const hit of findUnheldOfferings(source)) offenders.push(`${path.relative(repoRoot, file)}: ${hit}`)
    }
    // Not vacuous: the labels builders and the five offering lists exist today.
    expect(occurrences).toBeGreaterThanOrEqual(10)
    expect(offenders).toEqual([])
  })

  it("negative controls: an unfiltered list is flagged, a labels-only use and a filtered list are not", () => {
    expect(findUnheldOfferings("const o = Object.values(EventType).map((v) => ({ value: v }))")).toEqual(["Object.values(EventType)"])
    expect(findUnheldOfferings("const o = Object.values( EventCategory ).map(x => x)")).toHaveLength(1)
    expect(findUnheldOfferings("const labels = buildEnumLabels(Object.values(EventCategory), t)")).toEqual([])
    expect(findUnheldOfferings("const o = withoutHeldInputValues(Object.values(EventType)).map(v => v)")).toEqual([])
    expect(findUnheldOfferings("const o = withoutHeldInputValues(\n  Object.values(EventCategory),\n  kept\n)")).toEqual([])
  })
})
