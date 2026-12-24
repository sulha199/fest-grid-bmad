import { describe, expect, it } from "vitest"
import { selectRegisterOptions, selectRegisterPrimary } from "./registration-primary"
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

describe("selectRegisterOptions (Story 12.6)", () => {
  it("none, or no LINK option: an empty list", () => {
    expect(selectRegisterOptions([])).toEqual([])
    expect(selectRegisterOptions([row({ type: RegistrationOptionType.Phone })])).toEqual([])
  })

  it("every LINK option in the domain order, first is the primary; WhatsApp and phone are left out", () => {
    const list = selectRegisterOptions([
      row({ id: "ro_c", label: null, destinationHost: "z.example" }),
      row({ id: "ro_w", type: RegistrationOptionType.Whatsapp }),
      row({ id: "ro_b", lowConfidence: true }),
      row({ id: "ro_a", destinationHost: "a.example" }),
    ])
    expect(list.map((o) => o.optionId)).toEqual(["ro_a", "ro_c", "ro_b"])
    expect(list[0].optionId).toBe(selectRegisterPrimary([
      row({ id: "ro_c", label: null, destinationHost: "z.example" }),
      row({ id: "ro_b", lowConfidence: true }),
      row({ id: "ro_a", destinationHost: "a.example" }),
    ])!.optionId)
  })

  it("maps to the sheet's names and never carries a URL or a number; a missing or empty label is null, a missing host is DIRECT", () => {
    const [one, two] = selectRegisterOptions([row({ id: "ro_1", label: "Early bird", destinationHost: "bit.ly" }), row({ id: "ro_2", label: "", destinationHost: null })])
    expect(one).toEqual({ optionId: "ro_1", title: "Early bird", host: "bit.ly", kind: "SHORTENER", lowConfidence: false })
    expect(two).toEqual({ optionId: "ro_2", title: null, host: null, kind: "DIRECT", lowConfidence: false })
    expect(Object.keys(one).sort()).toEqual(["host", "kind", "lowConfidence", "optionId", "title"])
  })

  it("a whitespace-only label is no label: the title is null; a label is trimmed", () => {
    const [a, b] = selectRegisterOptions([row({ id: "ro_1", label: "   ", destinationHost: "a.example" }), row({ id: "ro_2", label: "  Early bird ", destinationHost: "b.example" })])
    expect(b).toMatchObject({ optionId: "ro_1", title: null })
    expect(a).toMatchObject({ optionId: "ro_2", title: "Early bird" })
  })
})
