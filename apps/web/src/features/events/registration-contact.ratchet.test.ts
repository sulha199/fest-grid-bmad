import { describe, expect, it } from "vitest"
import * as fs from "node:fs"
import * as path from "node:path"
import { stripComments } from "@/test-support/ratchet-ast"

/**
 * Story 12.10 part B, Task B5.3 and B10.2 (AD-55 Rule 4, readiness G1-10): where the revealed number may be named, and what the part B files may
 * do with anything. A source scan like `registration-options.read.ratchet.test.ts`. Comments are stripped before scanning, so a comment can say
 * what the code must not do.
 */

const repoRoot = path.resolve(process.cwd(), "../..")
const SCANNED_ROOTS = ["apps/web/src", "packages/ui/src"]
const SKIPPED_DIRS = new Set(["generated", "node_modules", ".next", "dist", "coverage", "a11y"])

/** Files that may name `phoneE164` (non-test sources). Each has a reason; the list can only shrink. */
const PHONE_FILES: ReadonlyArray<{ file: string; reason: string }> = [
  { file: "apps/web/src/features/events/use-reveal-registration-contact.ts", reason: "maps the reveal answer to the tile's result; the number is returned to the caller and kept nowhere" },
  { file: "packages/ui/src/features/events/RegistrationContactTile.tsx", reason: "holds the number in its own useState and hands it to the revealed block" },
  { file: "packages/ui/src/features/events/RegistrationContactTile.types.ts", reason: "the reveal result type" },
  { file: "packages/ui/src/features/events/RevealedNumberBlock.tsx", reason: "the one component that renders the number, inside ph-no-capture" },
  { file: "packages/ui/src/features/events/RevealedNumberBlock.types.ts", reason: "its props type" },
  { file: "apps/web/src/features/go/resolve-outbound-link.ts", reason: "reads the tel: answer of /go/ (the number is passed server-side to the call page)" },
  { file: "apps/web/src/features/go/go-call-token.ts", reason: "signs and verifies the short-lived internal handover of the number to the call page" },
  { file: "apps/web/src/features/go/CallNumberBlock.tsx", reason: "the call page's wrapper around the shared revealed block" },
  { file: "apps/web/src/app/go/[id]/route.ts", reason: "serves the call page in place for a tel: answer" },
  { file: "apps/web/src/app/[locale]/link-call/page.tsx", reason: "the call page: shows the verified number inside ph-no-capture" },
]

/** What marks a file as handling a number: the shared E.164 check, the call token, a `tel:` string, or the name itself. */
const HANDLES_A_NUMBER = /isE164Phone|signGoCallToken|verifyGoCallToken|["'`]tel:|phoneE164/

/** The files of the contact tile, its hooks and wiring: they never log, store or capture anything but the event of B14. */
const CONTACT_FILE = /(RegistrationContact[^/]*|RevealedNumberBlock[^/]*|use-registration-contact-options|use-reveal-registration-contact|RegistrationContacts)\.(tsx?|ts)$/

function isTestFile(file: string) {
  return /\.(test|spec)\.[cm]?[jt]sx?$/.test(file) || file.includes("__tests__")
}

function collect(dir: string, out: Record<string, string>) {
  if (!fs.existsSync(dir)) return
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIPPED_DIRS.has(entry.name)) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) collect(full, out)
    else {
      const key = path.relative(repoRoot, full).split(path.sep).join("/")
      if (/\.(tsx?|jsx?)$/.test(entry.name) && !isTestFile(key)) out[key] = stripComments(key, fs.readFileSync(full, "utf8"))
    }
  }
}

export function filesNaming(files: Record<string, string>, pattern: RegExp, allowed: ReadonlyArray<string>): string[] {
  return Object.entries(files)
    .filter(([file, source]) => pattern.test(source) && !allowed.includes(file))
    .map(([file]) => file)
}

const sources: Record<string, string> = {}
for (const root of SCANNED_ROOTS) collect(path.join(repoRoot, root), sources)
const contactFiles = Object.entries(sources).filter(([file]) => CONTACT_FILE.test(file))

describe("the revealed number and the contact files (Story 12.10 part B)", () => {
  it("scans real sources", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(100)
    expect(contactFiles.length).toBeGreaterThanOrEqual(8)
  })

  it("only the listed files handle the number, by any name (a rename to `number` or `digits` does not slip through)", () => {
    // The files that sign, verify, validate, render or link a number are the ones in the list, whatever the variable is called.
    expect(filesNaming(sources, HANDLES_A_NUMBER, PHONE_FILES.map((f) => f.file))).toEqual([])
    // A digit string that looks like a number never sits in a source file (fixtures live in tests only).
    expect(filesNaming(sources, /\b\d{7,14}\b/, [])).toEqual([])
  })

  it("only the listed files name phoneE164", () => {
    expect(filesNaming(sources, /phoneE164/, PHONE_FILES.map((f) => f.file))).toEqual([])
    for (const { file, reason } of PHONE_FILES) {
      expect(reason.trim().length, file).toBeGreaterThan(0)
      if (file in sources) expect(/phoneE164/.test(sources[file]), `${file} no longer names the number: remove the entry`).toBe(true)
    }
  })

  it("no contact file logs, stores or captures anything outside the one analytics call", () => {
    for (const [file, source] of contactFiles) {
      expect(source, file).not.toMatch(/\bconsole\./)
      expect(source, file).not.toMatch(/\blocalStorage\b|\bsessionStorage\b|\bdocument\.cookie\b/)
      expect(source, file).not.toMatch(/\bposthog\.|\bcaptureEvent\(/)
    }
  })

  it("the files that handle the number (the whole PHONE_FILES list) never store or capture it, and log only the reason-only line of /go/", () => {
    for (const { file } of PHONE_FILES) {
      const source = sources[file]
      expect(source, file).toBeDefined()
      const withoutAllowedLog = source.replace(/console\.error\(\s*'go_resolve_failed',\s*\{\s*reason:\s*[^,}]+\}\s*\)/g, "")
      expect(withoutAllowedLog, file).not.toMatch(/\bconsole\./)
      expect(source, file).not.toMatch(/\blocalStorage\b|\bsessionStorage\b|\bdocument\.cookie\b|\bposthog\.|\bcaptureEvent\(/)
    }
    // The ONE allowed console line carries a reason and nothing else (no id, URL or number).
    expect(sources["apps/web/src/app/go/[id]/route.ts"].match(/console\./g)?.length).toBe(2)
  })

  it("the only capture call is the reveal event with the option type and nothing else (B14)", () => {
    const calls = contactFiles.flatMap(([file, source]) =>
      Array.from(source.matchAll(/capturePostHogEvent\(([^)]*)\)/g)).map((m) => ({ file, args: m[1].replace(/\s+/g, " ").trim() }))
    )
    expect(calls).toEqual([
      { file: "apps/web/src/features/events/use-reveal-registration-contact.ts", args: "REGISTRATION_CONTACT_REVEALED_EVENT, { optionType }" },
    ])
    expect(sources["apps/web/src/features/events/use-reveal-registration-contact.ts"]).toContain('"registration_contact_revealed"')
  })

  it("no web or UI source composes message text or a WhatsApp address (the API does)", () => {
    expect(filesNaming(sources, /would like to register|ingin mendaftar/i, [])).toEqual([])
    expect(filesNaming(sources, /wa\.me|whatsapp\.com/i, [])).toEqual([])
  })

  it("the scan fails when a file names the number outside the list (fixture)", () => {
    const fixture = { "apps/web/src/x/Leak.tsx": "console.log(phoneE164)" }
    expect(filesNaming(fixture, /phoneE164/, PHONE_FILES.map((f) => f.file))).toEqual(["apps/web/src/x/Leak.tsx"])
    expect(stripComments("x.ts", "// phoneE164\nconst a = 1 /* phoneE164 */")).not.toContain("phoneE164")
    // A comment marker inside a string hides nothing (the earlier regular expression dropped the rest of the line).
    expect(stripComments("x.ts", 'const u = "http://x"; log(phoneE164); const g = "/*"; log(phoneE164)')).toMatch(/log\(phoneE164\);.*log\(phoneE164\)/)
    // A renamed variable is still caught by what it does.
    expect(filesNaming({ "apps/web/src/x/Leak.ts": "const digits = 1; if (isE164Phone(digits)) send(digits)" }, HANDLES_A_NUMBER, [])).toEqual(["apps/web/src/x/Leak.ts"])
    expect(filesNaming({ "apps/web/src/x/Num.ts": "const n = 62800000001" }, /\b\d{7,14}\b/, [])).toEqual(["apps/web/src/x/Num.ts"])
  })
})

// Review patch (round 1): ONE definition of "strict E.164". The reveal path imports `isE164Phone` from `@festgrid/domain/events`; a local copy
// of the pattern drifts (the revealed block, the call token, the /go/ re-check and the reveal hook each had one).
describe("one E.164 definition (Story 12.10 part B, review patch)", () => {
  const E164_COPY = /\[1-9\]\[0-9\]\{7,14\}/

  it("no web or ui source carries its own copy of the E.164 pattern", () => {
    expect(filesNaming(sources, E164_COPY, [])).toEqual([])
  })

  it("the scan finds a copy (fixture)", () => {
    expect(filesNaming({ "apps/web/src/x/Copy.ts": "const P = /^\\+[1-9][0-9]{7,14}$/;" }, E164_COPY, [])).toEqual(["apps/web/src/x/Copy.ts"])
  })

  it("the reveal path files use the shared check", () => {
    for (const file of [
      "apps/web/src/features/events/use-reveal-registration-contact.ts",
      "apps/web/src/features/go/resolve-outbound-link.ts",
      "apps/web/src/features/go/go-call-token.ts",
      "packages/ui/src/features/events/RevealedNumberBlock.tsx",
    ]) {
      expect(sources[file], file).toMatch(/isE164Phone/)
    }
  })
})
