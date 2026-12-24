# 5. Geolocation

**Service:** Geoapify (Geocoding, Reverse Geocoding, Place Details APIs)

**Description:** 
Provides backend address, place, and coordinate resolution along with inline timezone lookup, as well as interactive map tiles for frontend display.

*   **Backend Layer:** Server-to-server geocoding and autocomplete. This layer uses the unrestricted backend `GEOAPIFY_API_KEY`, and is fronted by a Postgres-backed caching layer to avoid redundant external API calls and manage quota usage efficiently.
*   **Frontend Layer (Maps):** Web-based map tile rendering via MapLibre GL JS. This layer uses a separate, HTTP-referrer-restricted API key stored in `NEXT_PUBLIC_GEOAPIFY_MAPS_API_KEY`. It is restricted to the application's domain(s) in the Geoapify dashboard, preventing unauthorized use by third parties.

**Reasoning:** 
Geoapify was selected over Google Geolocation/Places (per Sprint Change Proposal 2026-08-03) because it offers permissive indefinite-storage/caching terms, native timezone-in-response, a single API key covering geocoding/reverse-geocoding/place-details/autocomplete, and a generous 3,000-credits/day free tier that comfortably covers this project's MVP scale.

**Pin repair (Story 11.16).** Two owner-run, local data scripts repair the stored pins of active schedules with today's geocoding path, with no new service: `clear-online-only-pins` (online-only places lose their pin, resolution `online`) and `regeocode-never-attempted-pins` (pins never attempted by the current path are looked up again, once per distinct query tuple, by the operator script `pin-repair-geocode.ts` through the existing adapter, cache and a per-run cap; no Gemini call). A keyword step whose picked candidate sits in another city than the keywords name is rejected and the ladder moves on (`checkCandidateCity`); the picked candidate only is tested, never the list. The check rejects only when a keyword after the venue is a listed city or regency name that neither the candidate's city nor its formatted address matches (a Yogyakarta-area name also matches any pin in that province). See `3-database.md` ("Pin repair") for the run order and grants.

**Account default location (owner decision 2026-12-23).** The default location of an account is inferred (Gemini plus one geocode, `backfillAccountProfileAndInferDefaultLocation`) and used (geocoding proximity point and 300 km plausibility filter, `resolveAccountAndLocations`; the timezone tier; the pin-repair bias in `select-pin-rows.ts`) only for a CONFIRMED `ORGANIZER_VENUE_EVENT` account, through the one predicate `shouldInheritAccountDefaultLocation` that also gates inheritance (FR139). For a post with a verified publisher the bias follows the deciding account (publisher, else the posting account), in live ingestion and in pin repair alike. Curator, personal, unclassified and awaiting-approval accounts get no inference and their stored default is ignored; stored values are untouched.
