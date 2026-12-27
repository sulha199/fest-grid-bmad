import { describe, expect, it } from "vitest"
import * as fs from "node:fs"
import * as path from "node:path"
import { AI_FILTER_HELD_ENUM_VALUES, EventCategory, EventType, HELD_INPUT_ENUM_VALUES, withoutHeldInputValues } from "@festgrid/shared-types"

/**
 * Story 11.27 (AC 16, deploy order), changed by Story 11.28 (the hold is lifted, the constant is empty and stays): the web deploys before
 * the API, so a value in HELD_INPUT_ENUM_VALUES must not be OFFERED as an input (filter chips, correction options). A source scan of the
 * non-test files under apps/web/src and packages/ui/src: every `Object.values(EventType)` or `Object.values(EventCategory)` must be either
 *   (a) the argument of `buildEnumLabels(` (labels and display are never held, so a stored or URL-supplied new value still has a name), or
 *   (b) the first argument of `withoutHeldInputValues(` (the one filter over the one constant in packages/shared-types).
 * Known limit: a hand-written literal list of values is invisible to the scan; review for that.
 * Story 11.28 also separated the AI-filter prompt's hold (AI_FILTER_HELD_ENUM_VALUES): the two holds are never read by each other's consumers.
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

const AI_SIDE_ROOTS = ["apps/backend/src/lib/ai-event-filters", "apps/backend/src/lib/ai-gateway", "packages/domain/src/ai-event-filters"]
const WEB_HOLD_NAMES = /\b(HELD_INPUT_ENUM_VALUES|withoutHeldInputValues)\b/
const AI_HOLD_NAMES = /\b(AI_FILTER_HELD_ENUM_VALUES|withoutAIFilterHeldValues)\b/

export function mentionsHold(source: string, names: RegExp): boolean {
  return names.test(source)
}

describe("held input enum values (Story 11.27, lifted by Story 11.28, put back for PUBLIC_SERVICE by Story 11.39)", () => {
  it("the web holds exactly PUBLIC_SERVICE until Story 11.40 lifts it after the Story 11.39 deploy", () => {
    // Holding a value is a deploy-order decision the owner takes (the web deploys before the API); it is not an edit to make a test pass.
    expect(
      [...HELD_INPUT_ENUM_VALUES],
      "HELD_INPUT_ENUM_VALUES holds PUBLIC_SERVICE (Story 11.39; Story 11.40 lifts it). Changing it is a deploy-order decision for the owner: do not edit this list to make a test pass.",
    ).toEqual([EventType.PUBLIC_SERVICE])
  })

  it("every type except the held one and every category is offered, in declaration order; `keep` releases a held value an edited event already carries", () => {
    const types = Object.values(EventType)
    const categories = Object.values(EventCategory)
    const offered = types.filter((type) => type !== EventType.PUBLIC_SERVICE)
    expect(types).toHaveLength(14)
    expect(categories).toHaveLength(25)
    expect(withoutHeldInputValues(types)).toEqual(offered)
    expect(withoutHeldInputValues(categories)).toEqual(categories)
    expect(withoutHeldInputValues(types, ["PUBLIC_SERVICE"])).toEqual(types)
    expect(withoutHeldInputValues(types, ["ACTIVITY"])).toEqual(offered)
    expect(withoutHeldInputValues(categories, ["PARENTING"])).toEqual(categories)
    expect(withoutHeldInputValues(types)).toContain("ACTIVITY")
    expect(withoutHeldInputValues(types)).not.toContain("PUBLIC_SERVICE")
    expect(types[types.length - 1]).toBe("OTHER")
    expect(types[types.length - 2]).toBe("PUBLIC_SERVICE")
    expect(withoutHeldInputValues(categories)).toEqual(expect.arrayContaining(["PARENTING", "NATURE_AND_ADVENTURE"]))
    expect(categories[categories.length - 1]).toBe("OTHER")
  })

  it("the AI-filter prompt keeps its own hold of the four values, separate from the web's", () => {
    expect(
      [...AI_FILTER_HELD_ENUM_VALUES].sort(),
      "AI_FILTER_HELD_ENUM_VALUES keeps the four values until the Story 11.29 backfill has run (Story 11.39 added PUBLIC_SERVICE). Changing it is a deploy-order decision for the owner (follow-up IDEA-261224-oac): do not edit this list to make a test pass.",
    ).toEqual([EventType.ACTIVITY, EventType.PUBLIC_SERVICE, EventCategory.NATURE_AND_ADVENTURE, EventCategory.PARENTING].sort())
    expect(AI_FILTER_HELD_ENUM_VALUES).not.toBe(HELD_INPUT_ENUM_VALUES)
  })

  it("the two holds are separate: the web never reads the AI hold, and the AI side never reads the web hold", () => {
    const webFiles = SCANNED_ROOTS.flatMap((root) => listSources(path.join(repoRoot, root)))
    const aiFiles = AI_SIDE_ROOTS.flatMap((root) => listSources(path.join(repoRoot, root)))
    expect(aiFiles.length).toBeGreaterThan(5)
    const offenders = [
      ...webFiles.filter((f) => mentionsHold(fs.readFileSync(f, "utf8"), AI_HOLD_NAMES)),
      ...aiFiles.filter((f) => mentionsHold(fs.readFileSync(f, "utf8"), WEB_HOLD_NAMES))
    ].map((f) => path.relative(repoRoot, f))
    expect(offenders).toEqual([])
  })

  it("negative controls for the separation check", () => {
    expect(mentionsHold("import { AI_FILTER_HELD_ENUM_VALUES } from 'x'", AI_HOLD_NAMES)).toBe(true)
    expect(mentionsHold("withoutAIFilterHeldValues(values)", AI_HOLD_NAMES)).toBe(true)
    expect(mentionsHold("withoutHeldInputValues(values)", AI_HOLD_NAMES)).toBe(false)
    expect(mentionsHold("withoutHeldInputValues(values)", WEB_HOLD_NAMES)).toBe(true)
    expect(mentionsHold("HELD_INPUT_ENUM_VALUES.includes(v)", WEB_HOLD_NAMES)).toBe(true)
    expect(mentionsHold("AI_FILTER_HELD_ENUM_VALUES.includes(v)", WEB_HOLD_NAMES)).toBe(false)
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
