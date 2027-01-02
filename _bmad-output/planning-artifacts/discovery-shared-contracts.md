# Discovery: shared contracts for waves 2 and 3 (Epic 15)

Written 2026-12-25 against `master` 302fc74 and branch `claude/s-C16` 1ba1afb (Story 15.6 created, no code yet). It fixes only what two stories or slices share. The rules themselves stay in AD-64 to AD-69; when this file and the spine disagree, the spine wins. A story may add fields or parameters to a shape here; it may not rename, retype or duplicate one.

| Wave | Slice (stories) | Runs beside |
|---|---|---|
| 2 | C15 (15.3, 15.5) | C16 (15.6, 15.11) |
| 3 | C17 (15.7, 15.8, 15.9, 15.10) | C18 (15.12) |

## 1. What exists and is reused

- `@festgrid/domain/discovery`: `DiscoveryCandidate`, `DiscoveryList`, `DiscoveryLists<T>` (`anytime`, `today`, `next7`), `BuildBucketInput`, `DiscoveryRowMeta`, `buildBucket`, `mergeBuckets`, `accumulateBucket`, `orderByProximity`, `isStale`, `selectDemotedIds`, `DISCOVERY_ALGO_VERSION`. **No wave 2 or 3 story edits this package** (a ranking change is its own change and bumps the version).
- `apps/backend/src/lib/discovery`: `readDiscoveryPage`, `buildPipelineConditions`, `readOwnBucket`, `readAnonymousBucket`, `StoredDiscoveryBucket`, `loadDiscoveryCandidates`. There is **no bucket writer yet** (the slices file says 15.4 made one; it did not).
- GraphQL: `Query.discovery`, `DiscoveryInput`, `DiscoveryInfo`, enums `DiscoveryList` and `DiscoverySource` (all four values), `UserSettings.personalizationAvailable`.
- `isDiscoveryPersonalizationOn()` (`env.ts`, the only reader of the switch), `readDiscoverySettings(userId)` (the only reader of the two user flags).
- The tables of migration 0114. **No wave 2 or 3 story needs a migration.** A story that thinks it does stops and asks.
- Existing twin names stay as they are, no third one is added: backend `DiscoveryListName` = domain `DiscoveryList`; shared-types `DiscoveryBucketBuiltBy` = domain `DiscoveryBuiltBy`. The web uses the generated enums.

## 2. Backend contracts (`apps/backend/src/lib/discovery`)

`Location` below means `{ latitude: number; longitude: number }`.

### 2.1 Candidates: `load-candidates.ts`, owned by 15.6 (C16)

```ts
loadDiscoveryCandidates(args: { userId: string | null; now: Date; timezone: string;
  list?: DiscoveryListName;   // default 'ANYTIME' (60-day window); the other two use the list's own date condition
  ids?: string[];             // only these events, no 60-day window
}): Promise<DiscoveryCandidateRow[]>;

loadDiscoveryCandidatesByList(args: { userId: string | null; now: Date; timezone: string }):
  Promise<DiscoveryLists<DiscoveryCandidate[]>>;   // three statements in series
```

- Used by 15.5, 15.9, 15.11 and 15.12. 15.5 needs both options before C16 may be merged: see 6.2. 15.5 makes **no other edit** to this file: `DISCOVERY_CANDIDATE_WINDOW_DAYS` stays here (not moved to the domain `config` in this epic), and the assignability check against `DiscoveryCandidate` goes into 15.5's own test.
- With `userId: null` the result still holds events the user marked Not interested or reported: see 2.4.

### 2.2 Stored bucket and readers

`bucket-types.ts`, edited once, by 15.5; both additions are optional for 15.6, whose reader compiles unchanged:

```ts
export type StoredDiscoveryBucket = {
  ids: string[];
  generatedAt: Date;
  source: 'OWN' | 'MERGED' | 'ANONYMOUS';   // MERGED is first returned by 15.12
  stale?: boolean;                          // absent = false
};
```

```ts
// read-own-bucket.ts, 15.5 (15.12 adds one step)
readOwnBucket(userId: string, list: DiscoveryListName, context: { now: Date; timezone: string;
  location: Location | null; allowBuild: boolean }): Promise<StoredDiscoveryBucket | null>;
// read-anonymous-bucket.ts, 15.6
readAnonymousBucket(list: DiscoveryListName, context: { now: Date }): Promise<StoredDiscoveryBucket | null>;
```

Order of the steps in `readOwnBucket` (AD-66 rules 2 and 3):

1. no row: inline build;
2. **place of 15.12**: `mergeOwnWithAnonymous(...)`, a result ends the read;
3. day changed and list is `TODAY` or `NEXT_7_DAYS`: inline build;
4. serve the row with `stale` from `isStale`.

15.5 writes steps 1, 3 and 4 and leaves a one-line comment at 2. `allowBuild: false` skips 1 and 3 (used by the refresh mutation when it answers). `setOwnBucketQueryForTest` and `setAnonymousBucketQueryForTest` keep their names.

### 2.3 `read-pipeline.ts`: who edits what

| Edit | Owner |
|---|---|
| `export` on `survivingIds` | 15.6; 15.5 needs the same word |
| `DiscoveryReadArgs.location?: Location \| null`, passed by the resolver | 15.6; 15.5 needs the same line |
| the `readAnonymousBucket` call, the location reorder, the signed-out `ids` label | 15.6 only |
| the `readOwnBucket` call; `stale: bucket.stale ?? false` in the returned `discovery` (kept when the row has no surviving id and the page falls back to `DATE`, so the client still asks for a rebuild) | 15.5 only |
| the signed-in `ids` label: `DATE` when personalization is off (AD-65 rule 7) | 15.9, with its access check on every call |
| `DiscoveryPage.personalizationOn: boolean`: "is personalization on for this caller" decided at most once per call, lazily, through `isPersonalizationOnFor` (no statement for a signed-out caller or with the switch off); `resolveStoredBucket` and the `ids` label use it, and `readDiscoveryPage` no longer reads the user's setting itself; a failed settings read is caught inside the check and counts as off, so it never fails the list | 15.9 (owner, 2026-12-26) |
| anything else | nobody; **C18 does not edit this file** |

### 2.4 Building and writing

The user files mirror the anonymous ones, so the daily run treats both alike.

```ts
// anonymous-bucket-store.ts and build-anonymous-bucket.ts, 15.6 (as in its story)
readAnonymousRow(list: DiscoveryListName)        // the list's ids, forDay, algoVersion, generatedAt; never builds
buildAnonymousLists(args: { now: Date; candidates: DiscoveryLists<DiscoveryCandidate[]> }): Promise<DiscoveryLists<string[]>>;
writeAnonymousBucket(args: { lists: DiscoveryLists<string[]>; forDay: string; generatedAt: Date;
  builtBy: DiscoveryBuiltBy; dailyRunAt?: Date });
// anonymous-bucket-store.ts, added by 15.11; also used by 15.12
readAnonymousDailyRunAt(): Promise<Date | null>;  // null: no row, or never built by the daily run

// user-bucket-store.ts, 15.5
readUserBucketRow(userId: string, list: DiscoveryListName):
  Promise<{ ids: string[]; meta: DiscoveryRowMeta; dailyRunAt: Date | null } | null>;
writeUserBucket(args: { userId: string; lists: DiscoveryLists<string[]>; forDay: string; generatedAt: Date;
  builtBy: DiscoveryBuiltBy; dailyRunAt?: Date }): Promise<'WRITTEN' | 'SUPERSEDED' | 'REVOKED'>;
// SUPERSEDED: a newer generated_at won. REVOKED: personalization is off, or reset_at is later than generated_at;
// the caller then must not serve the lists it built.

// build-user-bucket.ts, 15.5; also used by 15.9 (inputs) and 15.12 (both)
type UserBuildInputs = Required<Pick<BuildBucketInput, 'signals' | 'notInterested' | 'discoveredIds' | 'openedIds' | 'areas'>>;
loadUserBuildInputs(args: { userId: string; now: Date }): Promise<UserBuildInputs>;   // event ids resolved to merge winners
buildUserLists(args: { userId: string; now: Date; timezone: string; candidates: DiscoveryLists<DiscoveryCandidate[]>;
  browserLocation: Location | null }): Promise<DiscoveryLists<string[]>>;
```

- `dailyRunAt` is written only when passed, and only the daily run passes it (AD-67 rule 3). An on-demand write leaves the stored value.
- `buildUserLists` drops candidates in `notInterested`, reads the previous lists itself, filters them through `survivingIds` with the user's conditions, then calls `accumulateBucket`. It therefore works with candidates loaded for `userId: null`. An event the user reported may take a slot in a daily list; the read pipeline removes it.
- 15.5 only **reads** `discovered_ids` (its tests seed the column); 15.9 is the only writer besides reset.
- The ratchet of 15.6 (no `daily_run_at` in the read and build path) covers `read-anonymous-bucket.ts` and `build-anonymous-bucket.ts`, not the store.
- Writers hand over lists with no duplicate, no null, at most 600 (the CHECKs reject, they do not trim).

### 2.5 User state: `user-discovery-state.ts`

Only this file writes `user_discovery_state`, with two exceptions: `record-discovery-read.ts` (2.6) and the daily failure columns (`daily-user-rebuild.ts`).

```ts
// 15.3 creates the file with this one; 15.5 calls it from the saved-location writers, 15.10 from settings and reset
markDiscoveryInputsChanged(executor: Db | Tx, userId: string, at: Date): Promise<void>;       // upserts the row
// 15.5 adds
lockUserDiscoveryState(tx: Tx, userId: string): Promise<UserDiscoveryStateRow>;               // insert if missing, then FOR UPDATE; 15.10 uses it
claimOnDemandBuild(args: { userId: string; now: Date; exemption: 'ALLOWED' | 'NONE'; dayChanged?: boolean }): Promise<boolean>;
```

- `inputs_changed_at` is set by: saved locations (15.5), clear history (15.3), the personalization switch (15.10, only when its value changes) and the reset (15.10). **Not** by `keepViewHistory`, a favorite, a calendar addition, a read or Not interested.
- `claimOnDemandBuild`: `ALLOWED` lets a day change, or `inputs_changed_at` later than the last build, skip the 30 minutes; never the daily cap. 15.9 passes `NONE`.

| Column | Meaning | Writer |
|---|---|---|
| `on_demand_day`, `on_demand_count` | the Asia/Jakarta day (never the request timezone, which a client could change to get a new budget); a new day restarts the count in the same statement | 15.5 |
| `open_days` | viewer days (request timezone), distinct, ascending, only the last 7 days kept | 15.5 |
| `last_opened_at` | written with `open_days`, so once a day; "most recently seen" in the daily run sorts by it | 15.5 |
| `discovered_ids` | distinct, oldest first, the newest 2,000 kept | 15.9; cleared by 15.10 |
| `reset_at` | time of the last reset | 15.10 |
| `daily_run_failure_day`, `daily_run_failure_count` | the UTC day of the run, same restart rule | 15.12 |

### 2.6 What a read records: `record-discovery-read.ts`

```ts
isPersonalizationOnFor(userId: string): Promise<boolean>;      // personalization-access.ts, 15.5: switch, then the user setting
recordDiscoveryRead(args: { userId: string; now: Date; timezone: string; callKind: DiscoveryCallKind; returnedIds: string[]; personalizationOn: boolean }): Promise<void>;
```

15.5 creates it for `open_days` (first calls only) and calls it once in `Query.discovery`, after `readDiscoveryPage`, awaited, for a signed-in caller; an error is logged (name only) and never fails the list. 15.9 adds `discovered_ids` **inside this function** (every call kind with returned cards, one upsert: distinct, oldest first, a repeated id moves to the newest end, the newest 2,000 kept) and the argument `personalizationOn`: the resolver passes `personalizationOn: page.personalizationOn` from the page (one added property; owner, 2026-12-26), and the function no longer calls `isPersonalizationOnFor` (no statement when it is false). A `personalized: false` call is recorded too (AD-66 rule 7 names only the switch and the setting).

15.10 adds one condition to the discovered upsert, in the same statement: its `DO UPDATE` runs only when `user_discovery_state.reset_at` is null or not later than the read's `now`, so a read that began before a reset writes nothing into the cleared record (owner, 2026-12-26; AD-64 rule 4).

### 2.7 Daily run

- **Payload:** `{ "jobType": "discovery-rebuild" }`, the repository's EventBridge convention. Nothing else is in it. A scheduled event without `jobType` stays the daily notifier sweep.
- **`lambdas/notifier.ts`:** 15.11 puts the branch **before** the sweeps and adds its entry as the **first** key of `deps`; 15.3 adds its 90-day delete as the **last** key and a last `try` block. The two edits then do not touch.
- **`daily-rebuild.ts`**, created by 15.11, extended by 15.12:

```ts
runDiscoveryRebuildTick(args: { now: Date; getRemainingTimeInMillis: () => number }): Promise<{
  state: 'WAITING' | 'RAN'; anonymousBuilt: boolean; usersBuilt: number; usersFailed: number; usersLeft: number }>;
```

- 15.11 returns 0 for the three user counts and logs the result as `discovery_rebuild_tick` with `durationMs` and `lastTick`; its alarm counts lines with `lastTick` true and (the anonymous row still due or `usersLeft` above 0), so 15.12 changes neither the alarm nor CDK.
- 15.12 creates `daily-user-rebuild.ts` and adds one call after the anonymous step. It hands over `candidatesFor(day)`: the tick loads with `userId: null` once per **viewer day** (`resolveTodayISO(now, zone)`), starting from the Asia/Jakarta load of the anonymous step. The two time windows depend on the user's zone, so AD-67 rule 4 ("loaded once per tick") holds for every zone on the same date, and a second load happens only for users on another date. The read pipeline applies the exact window again.
- Build log lines: `discovery_anonymous_build` (15.6) and `discovery_user_build` (15.5), with `builtBy`, list sizes and `durationMs`. No id, no coordinate.

### 2.8 Merged read, 15.12

`merge-own-with-anonymous.ts`: `mergeOwnWithAnonymous({ userId, list, row, now, timezone }): Promise<StoredDiscoveryBucket | null>`, null when `row.meta.generatedAt` is not older than `readAnonymousDailyRunAt()`. It reads the anonymous list through `readAnonymousRow`, **never** `readAnonymousBucket` (that one can build). Result: `source: 'MERGED'`, `stale: true` always (the client must ask for a rebuild), `generatedAt` of the user's row.

## 3. GraphQL

| SDL | File | Owner |
|---|---|---|
| `recordEventView(eventId: ID!, level: Int!): Boolean!`, `clearViewHistory: Boolean!` | new `view-history.graphql` | 15.3 |
| `history: Boolean`, `historyCursor: String` on `Query.events`; `Event.lastViewedAt: String` | `events.graphql` | 15.3 |
| `keepViewHistory: Boolean!` on `UserSettings`, `keepViewHistory: Boolean` on `UpdateUserSettingsInput` | `user-settings.graphql` | 15.3 |
| `personalizationEnabled`, the same two places | `user-settings.graphql` | 15.10 |
| `refreshDiscoveryBucket`, `DiscoveryRefresh` | `discovery.graphql` | 15.5 |
| `setNotInterested(eventId: ID!, value: Boolean!): Boolean!` | `discovery.graphql` | 15.8 |
| `nextDiscoveryBatch` | `discovery.graphql` | 15.9 |
| `resetPersonalization: Boolean!` | `discovery.graphql` | 15.10 |
| nothing | | 15.6, 15.11, 15.12 |

```graphql
# 15.5; used by 15.7. Reuses DiscoveryInfo: no second shape.
type DiscoveryRefresh {
  bucket(list: DiscoveryList!): DiscoveryInfo!
}
extend type Mutation {
  refreshDiscoveryBucket(timezone: String, latitude: Float, longitude: Float): DiscoveryRefresh!
}
# 15.9
extend type Mutation {
  nextDiscoveryBatch(list: DiscoveryList!, timezone: String, excludeIds: [ID!], latitude: Float, longitude: Float): [ID!]!
}
```

- AD-66 gives the refresh mutation no `list` but wants "the new ids"; one build makes three lists, so the client selects the one it shows. `bucket` answers as a first read would, with `allowBuild: false`: after a refused or failed build it returns the old list, still `stale`; with personalization off, `source: DATE` and no ids, and the client reads the date order again. The client calls it at most once per visit on `stale`, plus on a user's own refresh, so a `stale: true` answer is not a loop.
- `nextDiscoveryBatch` returns an empty list when refused, used up or not available; the client handles the three alike.
- All mutations call `requireAuth` in `resolvers.ts` (the auth ratchet reads it there) and hand over to a function in `lib/discovery` or `lib/user-settings`. Coordinate and timezone checks: 15.5 moves them from `Query.discovery` into one helper that 15.9 also uses.

## 4. Web contracts (`apps/web`), within C17 and from C15

Everything here is created by **15.7** unless noted; 15.8 to 15.10 use it.

### 4.1 Query and cache

- Documents in `src/features/discovery/*.graphql`. The list document is `getDiscovery` and **aliases the field**: `events: discovery(input: $input, limit: $limit, offset: $offset, timezone: $timezone) { ... }`, with the item fields of `getEvents`. Its pages then have the shape the existing favorite updates already patch.
- Page size: 10, as the list today. The web always sends `limit` and never relies on the server default of 50: a card counts as discovered when it is returned, not when it is seen (PRD FR152). (owner, 2026-12-25)
- Query key prefix `['discovery', { viewer, list, day, timezone }]`, never under `['events']`. The favorite updates in `home-content.tsx` and `EventDetailWrapper.tsx` (`patchListCache`) add this prefix.
- `useDiscoveryListMode(): { isDiscoveryList: boolean; list: DiscoveryList }`: true only with no search, type, category, location or AI filter. It decides the card menu (15.8), refresh and next batch.

### 4.2 The pinned list: `src/lib/state/discovery-list-store.ts` (zustand, in memory only)

The order lives in this store, the card data in React Query (AD-65 rule 4).

```ts
interface PinnedDiscoveryEntry { id: string; source: DiscoverySource }     // the source of the answer that gave this id
interface PinnedDiscoveryList {
  entries: PinnedDiscoveryEntry[];       // bucket ids in shown order, batches included; at most 1,000
  requestedCount: number;                // how many entries were already loaded as cards
  continuation: PinnedDiscoveryEntry[];  // date-order cards after them, source DATE
  generatedAt: string | null;
  nextBatchCalls: number;                // 0 to 2 (15.9), per visit and list: a refresh pin carries it over; clear() and a new viewer start at 0
}
interface DiscoveryListState {
  viewer: string | null;                 // user id or 'anonymous'
  day: string | null;                    // viewer day of the page load, frozen for the visit
  lists: Partial<Record<DiscoveryList, PinnedDiscoveryList>>;
  dismissedIds: string[];                // 15.8; one set for all lists
}
interface DiscoveryListActions {
  pin(list: DiscoveryList, info: { ids: string[]; source: DiscoverySource; generatedAt: string | null }): void;   // first call, user refresh
  markRequested(list: DiscoveryList, count: number): void;
  replaceUpcoming(list: DiscoveryList, info: { ids: string[]; source: DiscoverySource; generatedAt: string | null }): void; // background rebuild
  appendContinuation(list: DiscoveryList, ids: string[]): void;
  appendBatch(list: DiscoveryList, ids: string[]): void;   // 15.9
  dismiss(eventId: string): void;                          // 15.8
  restore(eventId: string): void;                          // 15.8 Undo
  clear(): void;                                           // sign-in, sign-out; 15.10 off and reset
}
selectShownIds(state, list): string[];                     // entries, then continuation, without dismissedIds
selectCardContext(state, eventId): { position: number; source: DiscoverySource } | null;   // position from 1
```

- 15.7 ships all of it except `dismissedIds`, `dismiss`, `restore` (15.8), and `nextBatchCalls`, `appendBatch` (15.9).
- A dismissed id stays in `entries`, so Undo puts it back in place and later slices do not shift. A dismissed **continuation** card leaves the server's date order, so 15.8 lowers the next continuation `offset` by one (Undo raises it).
- `entries` never passes 1,000, the limit of `excludeIds`: 600 stored and two batches of 200 just fit, but a rebuild in mid-visit adds to the cards already shown. `replaceUpcoming` and `appendBatch` cut the end; a cut event comes back in the date continuation.
- `excludeIds` holds `entries` only (never more than 1,000: with 1,000 entries pinned the client asks for no batch, so it never slices) and is frozen when the continuation starts. `hasMore` is read from continuation answers only: a first page from a bucket says `false`.
- The client keeps the `source` of the first, refresh or batch answer (`OWN` for a batch). It does not read `source` from an `ids` call, whose server label cannot tell `MERGED`.
- Links carry `fromList=discovery` and nothing else; `navigation-hook.ts` gets that branch from 15.7 and `fromList=history` from 15.3.

### 4.3 Settings, page parts and translations

| Shared thing | Created by | Extended by |
|---|---|---|
| Privacy settings page `/settings/privacy` (`app/[locale]/settings/privacy/page.tsx` and `privacy-content.tsx`), open to every signed-in user; user-menu entry after `ai-filters`, "Privacy settings" / "Pengaturan privasi" ("Privacy Policy" is the legal page). **Changed 2026-12-26 (owner):** it was a tab of Account Settings, which is now moderator-only | 15.3, with the history panel and history text | 15.10 adds `personalization-panel.tsx` as the first child |
| `getMySettings` / `updateUserSettings` documents | 15.3 (`keepViewHistory`) | 15.7 (`personalizationAvailable`), 15.10 (`personalizationEnabled`) |
| the event detail kebab (`EventActionsMenu` items) | exists | 15.8 |
| `DiscoveryTitleRow` actions slot, for "Segarkan" | 15.7 | nobody |

Translation namespaces, one owner each, always in `en.json` and `id.json`: `HistoryPage` and `PrivacySettings` (15.3, also `UserMenu.privacySettings`), `DiscoveryRefresh` (15.7), `NotInterested` (15.8), `PersonalizationSettings` (15.10).

### 4.4 Flag and analytics

- PostHog flag key **`discovery-personalization`**, variants `control` and `test`. The owner creates it under this name; 15.7 reads it through `useFeatureFlagVariant(key: string, options: { timeoutMs: number }): { settled: boolean; variant: string | null }`, new in `@festgrid/analytics`. `control`, or no answer in 1,000 ms, sends `personalized: false`. It is not read while `personalizationAvailable` is false.

| Event | Properties | Owner |
|---|---|---|
| `discovery_card_impression` | `position`, `source` only. No event id: a run of them would be the bucket | 15.7 |
| `event_favorited`, `event_unfavorited`, `event_added_to_calendar` (exist) | plus `position`, `source` from `selectCardContext`, absent outside Discovery | 15.7 |
| `personalization_turned_off` | none | 15.10 |

- The visibility hook (60% of a card for 1 second) serves impressions only; the "seen list" use in `epic-15-readiness.md` G3-3 is gone since the server records discovered events.

### 4.5 When the switch is off or the user has turned personalization off

| Call | Switch off | User setting off |
|---|---|---|
| `Query.discovery` signed in / signed out | `DATE` / `ANONYMOUS` | `DATE` |
| `refreshDiscoveryBucket`, `nextDiscoveryBatch` | no build, empty answer | the same |
| `setNotInterested(value: true)` | rejected `FORBIDDEN`, control hidden | works (every read drops marked events) |
| `recordEventView`, history | works | works |
| `updateUserSettings(personalizationEnabled)` | works (a stored value and an opt-out are never refused; the controls are hidden) | works |
| `resetPersonalization` | works (deletes the marks and the bucket, clears the discovered record) | works |

## 5. File ownership inside a wave

| File | Wave 2 | Wave 3 |
|---|---|---|
| `schema/resolvers.ts` | C15: `events`, settings, location writers, new mutations, the record line in `discovery`. C16: only the `location` argument in `discovery` | C17 only. **C18 does not edit it** |
| `lib/discovery/index.ts` | each story appends its own export lines at the end | the same |
| `load-candidates.ts` | C16 | nobody |
| `read-own-bucket.ts`, `bucket-types.ts` | C15 | C18 (step 2 of 2.2, in the first file) |
| `anonymous-*`, `build-anonymous-bucket.ts`, `daily-rebuild.ts` | C16 | C18 (one call in `daily-rebuild.ts`) |
| `user-discovery-state.ts`, `record-discovery-read.ts`, `build-user-bucket.ts` | C15 | C17 (first two). C18 imports only |
| `lambdas/notifier.ts` | C15 last, C16 first (2.7) | nobody |
| `apps/infrastructure`, its tests | C16 | nobody |
| `apps/web`, `packages/ui`, `packages/analytics`, locales | C15 | C17 |
| `docs/infrastructure/2-backend.md` | one own section per story | the same |
| `architecture-diagram.md`, `high-level-overview.md` | C15 (the sweep step), C16 (schedule, memory, rules) | nobody |
| generated GraphQL files | C15 | C17 |

Generated files are never merged by hand: take either side, run codegen again.

## 6. Merge order and how to avoid the known conflicts

### 6.1 Order

1. Wave 2 (owner 2026-12-25): **whichever slice is ready first merges first**, and C16 may go before C15; the other then merges `origin/master`. Section 6.2 applies only while C16 is not merged. C15 is two pull requests, API before web.
2. Wave 3 starts when both are merged. **C18 before the API pull request of C17** if it is ready; by section 5 they share only `index.ts` and one document, so the other order is safe too. Then C17's web pull request.

### 6.2 What 15.5 needs from the unmerged C16

15.5 reuses the lines of 15.6 instead of writing its own; the same text on both sides merges without a conflict. Before its backend work the C15 session runs `git fetch origin claude/s-C16` and:

- takes `load-candidates.ts` and its test unchanged (`git show origin/claude/s-C16:<path>`);
- copies the lines of 2.3 that both need (`export` on `survivingIds`, `location` in the args and in the resolver call) character for character.

If C16 is merged by then, this step is not needed. If C16 has not pushed that code yet, 15.5 writes the signatures of 2.1 and 2.3 and the later slice keeps the merged version.

C16's branch does not hold this file. Its root reads it with `git show origin/master:_bmad-output/planning-artifacts/discovery-shared-contracts.md` before creating Story 15.11 (sections 2.4, 2.7).

### 6.3 Resolution of a remaining conflict

| Place | Result |
|---|---|
| `index.ts`, documents, `deferred-work.md`, `backlog.yaml` | both sides |
| `read-pipeline.ts`, `Query.discovery` | both sides, each line by its owner in 2.3 |
| `load-candidates.ts` | the version of C16 |
| `notifier.ts` | the branch first, then all sweeps |
| generated files | codegen |

`CLAUDE.md` section 6 still sends a conflict outside `_bmad-output` to the owner, unless the owner accepts this table (question 2).

## 7. Owner decisions (2026-12-25)

1. **Merge order of wave 2:** whichever is ready first; C16 may go first (6.1).
2. **Conflicts:** the root session applies table 6.3 without asking, and asks only for a conflict that is not in it.
3. **Comparison flag:** signed-in users only; a visitor always gets the anonymous order and waits for no flag.
4. **Settings page title** (a page of its own since 2026-12-26, not a tab of Account Settings): "Privasi" ("Privacy") while `personalizationAvailable` is false, "Privasi dan personalisasi" once it is true.
