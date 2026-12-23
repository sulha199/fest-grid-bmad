import { describe, expect, it } from "vitest"
import { selectRegisterPrimary } from "./registration-primary"
import { RegistrationOptionType } from "@/generated/graphql"

// Story 12.5a: the descriptor to the bar's primary. Fictional hosts only.
const row = (over: Record<string, unknown>) => ({
  id: "ro_00000000-0000-4000-8000-000000000001", type: RegistrationOptionType.Link, label: "Sign up", destinationHost: "tickets.example", lowConfidence: false, maskedPhone: null, whatsAppMessage: null, ...over,
}) as never

describe("selectRegisterPrimary", () => {
  it("none, or no LINK option: null", () => {
    expect(selectRegisterPrimary([])).toBeNull()
    expect(selectRegisterPrimary([row({ type: RegistrationOptionType.Whatsapp }), row({ type: RegistrationOptionType.File })])).toBeNull()
  })

  it("maps a LINK option to the panel's names and never carries a URL, a label or a number", () => {
    const out = selectRegisterPrimary([row({})])
    expect(out).toEqual({ optionId: "ro_00000000-0000-4000-8000-000000000001", host: "tickets.example", kind: "DIRECT", lowConfidence: false })
    expect(Object.keys(out!).sort()).toEqual(["host", "kind", "lowConfidence", "optionId"])
  })

  it("the kind comes from the host: a shortener or link hub hides its target, no host is DIRECT", () => {
    expect(selectRegisterPrimary([row({ destinationHost: "bit.ly" })])?.kind).toBe("SHORTENER")
    expect(selectRegisterPrimary([row({ destinationHost: "linktr.ee" })])?.kind).toBe("LINK_HUB")
    expect(selectRegisterPrimary([row({ destinationHost: null })])).toMatchObject({ host: null, kind: "DIRECT" })
  })

  it("the pure rule chooses, not the order: a high-confidence option beats a low-confidence one in either order", () => {
    const low = row({ id: "ro_a", lowConfidence: true })
    const ok = row({ id: "ro_z" })
    expect(selectRegisterPrimary([low, ok])?.optionId).toBe("ro_z")
    expect(selectRegisterPrimary([ok, low])?.optionId).toBe("ro_z")
    expect(selectRegisterPrimary([low])?.lowConfidence).toBe(true)
  })

  it("a null label and host from the API are tolerated", () => {
    expect(selectRegisterPrimary([row({ label: null, destinationHost: null })])).not.toBeNull()
  })
})
