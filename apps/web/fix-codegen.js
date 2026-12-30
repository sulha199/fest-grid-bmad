const fs = require('fs');
const file = 'src/generated/graphql.ts';
let content = fs.readFileSync(file, 'utf8');

// Replace duplicate Incremental
content = content.replace(/export type Incremental<T> = T \| \{ \[P in keyof T\]\?: P extends ' \$fragmentName' \| '__typename' \? T\[P\] : never \};\r?\n/g, '');
// Re-insert once
content = "export type Incremental<T> = T | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };\n" + content;

// Replace duplicate Exact
content = content.replace(/export type Exact<T extends \{ \[key: string\]: unknown \}> = \{ \[K in keyof T\]: T\[K\] \};\r?\n/g, '');
content = content.replace(/\/\*\* Internal type\. DO NOT USE DIRECTLY\. \*\/\r?\ntype Exact<T extends \{ \[key: string\]: unknown \}> = \{ \[K in keyof T\]: T\[K\] \};\r?\n/g, '');
content = "export type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };\n" + content;

// Fix graphql-request/dist/types.dom import issue
content = content.replace(/import \{ RequestInit \} from 'graphql-request\/dist\/types\.dom';\r?\n/g, "type RequestInit = any;\n");

// Fix generic return type for fetcher
content = content.replace(/client\.request\(\{/g, 'client.request<TData>({');

// Fix duplicate enum/type declarations
content = content.replace(/export type EventCategory =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type EventType =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type GeolocationProvider =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type SoftDeleteAction =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type SuggestedEventMatchAction =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type SuggestedEventMatchStatus =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type PostExtractionStatus =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type ScheduleStage =[\s\S]*?;\r?\n/g, '');
// Story 13.1 part B: the event-group operations select the three enums, so the plugin re-declares them as unions.
content = content.replace(/export type EventGroupKind =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type EventGroupSource =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type EventGroupStatus =[\s\S]*?;\r?\n/g, '');
// Replace duplicate DatePrecision (the calendar export document selects it, so the operations plugin re-declares the enum as a union type)
content = content.replace(/export type DatePrecision =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type HighlightKind =[\s\S]*?;\r?\n/g, '');
// Story 12.6 Part B: the event query selects the tier enums, so the operations plugin re-declares them as union types
content = content.replace(/export type EventTierAudience =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type EventTierKind =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type PostEventsCompleteness =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type ReextractionDedupTier =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type RegistrationMessageLocale =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type RegistrationContactRevealOutcome =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type SubscriptionActivityState =[\s\S]*?;\r?\n/g, '');
// Story 16.5: setFeatureInterest selects the change enum, so the operations plugin re-declares it as a union type
content = content.replace(/export type FeatureInterestChange =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type EventQueryConditionInput = \{[\s\S]*?\};\r?\n/g, '');
content = "export type EventQueryConditionInput = { conditions?: InputMaybe<Array<EventQueryConditionInput>>; field?: InputMaybe<Scalars['String']['input']>; operator?: InputMaybe<Scalars['String']['input']>; value?: InputMaybe<Scalars['JSON']['input']>; };\n" + content;

// Replace duplicate CreateUserLocationInput and UpdateUserLocationInput
content = content.replace(/export type CreateUserLocationInput = \{\r?\n\s+address\?\: string[\s\S]*?\};\r?\n/g, '');
content = content.replace(/export type UpdateUserLocationInput = \{\r?\n\s+address\?\: string[\s\S]*?\};\r?\n/g, '');

// Replace duplicate UpdateUserSettingsInput
// Story 17.1: the duplicate lists its fields alphabetically, so `adultConfirmed` (optional) comes first.
content = content.replace(/export type UpdateUserSettingsInput = \{\r?\n(?:\s+adultConfirmed\?\: boolean[^\n]*\r?\n)?\s+hidePastEventsAfterDays\?\: number[\s\S]*?\};\r?\n/g, '');

// Story 17.1a: the acceptConsent document takes the input, so the operations plugin re-declares it (optional fields come first, alphabetical).
content = content.replace(/export type AcceptConsentInput = \{\r?\n\s+adultConfirmed\?\: boolean \| null \| undefined;[\s\S]*?\};\r?\n/g, '');

// Replace duplicate CreateApiKeyInput and SubscribeToAccountInput
content = content.replace(/export type CreateApiKeyInput = \{\r?\n\s+key\:\s+string[\s\S]*?\};\r?\n/g, '');
content = content.replace(/export type SubscribeToAccountInput = \{\r?\n\s+accountId\:\s+string[\s\S]*?\};\r?\n/g, '');

// Replace duplicate CreateWidgetInput and UpdateWidgetInput
content = content.replace(/export type CreateWidgetInput = \{\r?\n\s+displayMode\?\:\s+WidgetDisplayMode[\s\S]*?\};\r?\n/g, '');
content = content.replace(/export type UpdateWidgetInput = \{\r?\n\s+displayMode\?\:\s+WidgetDisplayMode[\s\S]*?\};\r?\n/g, '');

// Replace duplicate types WidgetDisplayMode and WidgetTheme
content = content.replace(/export type WidgetDisplayMode =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type WidgetTheme =[\s\S]*?;\r?\n/g, '');

// Replace duplicate CastVoteInput
content = content.replace(/export type CastVoteInput = \{\r?\n\s+accountId\?\:\s+string\s\|[\s\S]*?\};\r?\n/g, '');

// Replace duplicate SetAccountDefaultLocationInput
content = content.replace(/export type SetAccountDefaultLocationInput = \{\r?\n\s+latitude\?\: number[\s\S]*?\};\r?\n/g, '');

// Replace duplicate ReportSystemErrorInput
content = content.replace(/export type ReportSystemErrorInput = \{\r?\n\s+context\?\: string[\s\S]*?\};\r?\n/g, '');

// Story 16.8: the Scout filter documents take the input and select the two enums, so the operations plugin re-declares them
// (the duplicate lists optional fields as `| null | undefined`, alphabetical).
content = content.replace(/export type ScoutFilterInput = \{\r?\n\s+categories\?\: Array<EventCategory> \| null \| undefined;[\s\S]*?\};\r?\n/g, '');
content = content.replace(/export type ScoutFilterLocationInput = \{\r?\n\s+coordinates\?\: CoordinatesInput \| null \| undefined;[\s\S]*?\};\r?\n/g, '');
content = content.replace(/export type ScoutLocationKind =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type ScoutTimeWindow =[\s\S]*?;\r?\n/g, '');

// Replace duplicate EventLinkInput (Story 4.10: operations-plugin re-declaration of the schema input above)
content = content.replace(/export type EventLinkInput = \{\r?\n\s+label\?\: string \| null \| undefined[\s\S]*?\};\r?\n/g, '');

// Replace duplicate CalendarAdditionChangeInput (setCalendarAdditions: operations-plugin re-declaration of the schema input above)
content = content.replace(/export type CalendarAdditionChangeInput = \{\r?\n\s+isAddedToCalendar\: boolean[\s\S]*?\};\r?\n/g, '');

// Replace duplicate CorrectionSource and CorrectionStatus
content = content.replace(/export type CorrectionSource =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type CorrectionStatus =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type ExtractionErrorCode =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type ExtractionJobState =[\s\S]*?;\r?\n/g, '');

// Replace duplicate union-type re-declarations of the Job enums (Story 10.4 Part B: the operations plugin re-declares each enum a document uses)
content = content.replace(/export type JobAttemptOutcome =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type JobProvider =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type JobOutcomeKind =[\s\S]*?;\r?\n/g, '');
// Story 10.6a: the refresh report's enums, re-declared once the Re-extract report document selects them.
content = content.replace(/export type JobImageRole =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type JobImageState =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type JobRefreshOutcome =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type JobReasonCode =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type JobStartErrorCode =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type JobStatus =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type JobStepState =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type JobSubjectKind =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type JobTrigger =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type JobType =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type JobWaitingFor =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type JobsScope =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type RetryJobOutcome =[\s\S]*?;\r?\n/g, '');
// Same for the two Job input object types: keep the schema's first declaration, drop the operations plugin's copy.
for (const name of ['JobSubjectInput', 'JobsFilter', 'AddOutboundLinkBlockInput', 'DiscoveryInput']) {
  const re = new RegExp(`export type ${name} = \\{[\\s\\S]*?\\r?\\n\\};\\r?\\n`, 'g');
  const found = content.match(re) ?? [];
  if (found.length > 1) {
    let seen = false;
    content = content.replace(re, (m) => (seen ? '' : ((seen = true), m)));
  }
}

// Replace duplicate ImageStorageOptInSource and ModeratorAccountProfileFilters
content = content.replace(/export type ImageStorageOptInSource =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type ModeratorAccountProfileFilters = \{\r?\n\s+search\?\:\s+string[\s\S]*?\};\r?\n/g, '');

// Story 15.7: the Discovery documents select/take these, so the operations plugin re-declares the enums as union types (DiscoveryInput is in the loop above)
content = content.replace(/export type DiscoveryList =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type DiscoverySource =[\s\S]*?;\r?\n/g, '');

// Replace duplicate AccountType (Story 4.7c: union-type re-declaration of the enum above)
content = content.replace(/export type AccountType =[\s\S]*?;\r?\n/g, '');

// Replace duplicate PostGroupingReason (Story 3.6u: union-type re-declaration of the enum above)
content = content.replace(/export type PostGroupingReason =[\s\S]*?;\r?\n/g, '');

// Replace duplicate RegistrationOptionType (Story 12.1a: union-type re-declaration of the enum above, once a document selects it)
content = content.replace(/export type RegistrationOptionType =[\s\S]*?;\r?\n/g, '');
// Replace duplicate OutboundLinkOutcome (Story 12.4 part B: the `/go/` route document selects it, so the operations plugin re-declares the enum above as a union type)
content = content.replace(/export type OutboundLinkOutcome =[\s\S]*?;\r?\n/g, '');

// Replace duplicate OutboundLinkBlockKind (Story 12.4a: the link-blocks documents select it, so the operations plugin re-declares the enum above as a union type; the input object is deduplicated in the loop above)
content = content.replace(/export type OutboundLinkBlockKind =[\s\S]*?;\r?\n/g, '');

// Replace duplicate ReportOutcome, ReportReason and ReportStatus
content = content.replace(/export type ReportOutcome =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type ReportReason =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type ReportStatus =[\s\S]*?;\r?\n/g, '');

// Replace duplicate DefaultLocationChangeAction and DefaultLocationChangeRequestStatus
content = content.replace(/export type DefaultLocationChangeAction =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type DefaultLocationChangeRequestStatus =[\s\S]*?;\r?\n/g, '');

// Replace duplicate actor-run and unprocessed-payload types
content = content.replace(/export type ActorRunFilters = \{\r?\n\s+createdAfter\?: unknown;[\s\S]*?export type ActorRunVendor =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type ScheduleTimezoneStatus =[\s\S]*?;\r?\n/g, '');
// Replace duplicate InstagramEmbedStatus (Story 3.7d/3.7e)
content = content.replace(/export type InstagramEmbedStatus =[\s\S]*?;\r?\n/g, '');
// Replace duplicate InstagramEmbedBySlugStatus (Story 3.7i: union-type re-declaration of the enum above)
content = content.replace(/export type InstagramEmbedBySlugStatus =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type UnprocessedPayloadFilters = \{\r?\n\s+createdAfter\?: unknown;[\s\S]*?export type UnprocessedPayloadSource =[\s\S]*?;\r?\n/g, '');

// Replace duplicate ProposedEventCorrectionInput and ProposedScheduleCorrectionInput
content = content.replace(/export type ProposedEventCorrectionInput = \{\r?\n\s+categories\:\s+Array<EventCategory>;\r?\n\s+contactInfo\?\:\s+string[\s\S]*?\};\r?\n/g, '');
content = content.replace(/export type ProposedScheduleCorrectionInput = \{\r?\n\s+eventEndDate\?\:\s+string\s\|[\s\S]*?\};\r?\n/g, '');

// Replace duplicate DateAnchor, DateOffsetUnit and DayOfWeek (union-type re-declarations of the enums above)
content = content.replace(/export type DateAnchor =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type DateOffsetUnit =[\s\S]*?;\r?\n/g, '');
content = content.replace(/export type DayOfWeek =[\s\S]*?;\r?\n/g, '');
// Replace duplicate TemporalFilter (Story 0.i5d: union-type re-declaration of the enum above)
content = content.replace(/export type TemporalFilter =[\s\S]*?;\r?\n/g, '');

// Replace duplicate CoordinatesInput, DateRangeFilterInput, EventFilterInput and LocationFilterInput
content = content.replace(/export type CoordinatesInput = \{\r?\n\s+lat: number;[\s\S]*?\};\r?\n/g, '');
content = content.replace(/export type DateRangeFilterInput = \{\r?\n\s+anchor: DateAnchor;\r?\n\s+offsetAmount: number;[\s\S]*?\};\r?\n/g, '');
content = content.replace(/export type EventFilterInput = \{\r?\n\s+accountId\?\: string \| number \| null \| undefined;[\s\S]*?\};\r?\n/g, '');
content = content.replace(/export type LocationFilterInput = \{\r?\n\s+adminArea\?\: string \| null \| undefined;[\s\S]*?\};\r?\n/g, '');

// Replace duplicate FilterNodeInput (Story 9.3: recursive input type re-declared by the
// operations-plugin for each operation that references it -- same dedup pattern as the other
// shared input types above).
// Matches both the multi-line generated declaration AND the one-line declaration this script
// prepends below, so re-running the script on an already-patched file stays at exactly one copy.
content = content.replace(/export type FilterNodeInput = \{[\s\S]*?\};\r?\n/g, '');
content = "export type FilterNodeInput = { child?: InputMaybe<FilterNodeInput>; children?: InputMaybe<Array<FilterNodeInput>>; field?: InputMaybe<Scalars['String']['input']>; op?: InputMaybe<Scalars['String']['input']>; value?: InputMaybe<Scalars['JSON']['input']>; };\n" + content;

fs.writeFileSync(file, content);
