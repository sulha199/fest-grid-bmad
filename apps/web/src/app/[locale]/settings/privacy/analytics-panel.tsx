"use client"

import { useTranslations } from "next-intl"
import { isAnalyticsConfigured, setAnalyticsConsent, useAnalyticsConsent } from "@festgrid/analytics"
import { Switch } from "@/components/ui/switch"

/**
 * FIND-261227-9k2: the place to change the answer given on the analytics banner. The explanation is the banner's own sentence
 * (`AnalyticsConsent.body`, owner 2026-12-30: one wording), so the two cannot drift apart. The answer belongs to this browser, not the account.
 */
export function AnalyticsPanel() {
  const t = useTranslations("AnalyticsConsent")
  const consent = useAnalyticsConsent()

  if (consent === undefined || !isAnalyticsConfigured()) return null

  return (
    <section aria-labelledby="privacy-analytics-title" className="mb-6 rounded-lg border-2 border-ink bg-card p-6 text-card-foreground shadow">
      <h2 id="privacy-analytics-title" className="text-lg font-semibold leading-none">{t("settingsTitle")}</h2>
      <div className="mt-4 flex items-start justify-between gap-4">
        <div className="space-y-1.5">
          <p id="analytics-label" className="font-semibold">{t("settingsLabel")}</p>
          <p id="analytics-help" className="text-sm text-muted-foreground">
            {t("body")} {t("settingsScope")}
          </p>
        </div>
        <Switch
          checked={consent === "granted"}
          onCheckedChange={(checked) => setAnalyticsConsent(checked ? "granted" : "denied")}
          aria-labelledby="analytics-label"
          aria-describedby="analytics-help"
        />
      </div>
    </section>
  )
}
