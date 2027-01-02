export type FilterNodeInput = { child?: InputMaybe<FilterNodeInput>; children?: InputMaybe<Array<FilterNodeInput>>; field?: InputMaybe<Scalars['String']['input']>; op?: InputMaybe<Scalars['String']['input']>; value?: InputMaybe<Scalars['JSON']['input']>; };
export type EventQueryConditionInput = { conditions?: InputMaybe<Array<EventQueryConditionInput>>; field?: InputMaybe<Scalars['String']['input']>; operator?: InputMaybe<Scalars['String']['input']>; value?: InputMaybe<Scalars['JSON']['input']>; };
export type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
export type Incremental<T> = T | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };
/** Internal type. DO NOT USE DIRECTLY. */
import { GraphQLClient } from 'graphql-request';
type RequestInit = any;
import { DocumentTypeDecoration } from '@graphql-typed-document-node/core';
import { useQuery, useMutation, UseQueryOptions, UseMutationOptions } from '@tanstack/react-query';
export type Maybe<T> = T | null;
export type InputMaybe<T> = Maybe<T>;
export type MakeOptional<T, K extends keyof T> = Omit<T, K> & { [SubKey in K]?: Maybe<T[SubKey]> };
export type MakeMaybe<T, K extends keyof T> = Omit<T, K> & { [SubKey in K]: Maybe<T[SubKey]> };
export type MakeEmpty<T extends { [key: string]: unknown }, K extends keyof T> = { [_ in K]?: never };

function fetcher<TData, TVariables extends { [key: string]: any }>(client: GraphQLClient, query: TypedDocumentString<unknown, unknown>, variables?: TVariables, requestHeaders?: RequestInit['headers']) {
  return async (): Promise<TData> => client.request<TData>({
    document: query,
    variables,
    requestHeaders
  });
}
/** All built-in and custom scalars, mapped to their actual values */
export type Scalars = {
  ID: { input: string; output: string; }
  String: { input: string; output: string; }
  Boolean: { input: boolean; output: boolean; }
  Int: { input: number; output: number; }
  Float: { input: number; output: number; }
  DateTime: { input: any; output: any; }
  JSON: { input: any; output: any; }
};

export type AiEventFilter = {
  __typename?: 'AIEventFilter';
  createdAt: Scalars['String']['output'];
  deletedAt?: Maybe<Scalars['String']['output']>;
  expression: FilterNode;
  id: Scalars['ID']['output'];
  ownerUserId: Scalars['ID']['output'];
  prompt: Scalars['String']['output'];
  resolvedFilter?: Maybe<EventFilter>;
  updatedAt: Scalars['String']['output'];
};

export type AcceptConsentInput = {
  adultConfirmed?: InputMaybe<Scalars['Boolean']['input']>;
  legalVersion: Scalars['Int']['input'];
  personalization?: InputMaybe<Scalars['Boolean']['input']>;
};

export enum AccountType {
  CuratorGuide = 'CURATOR_GUIDE',
  OrganizerVenueEvent = 'ORGANIZER_VENUE_EVENT',
  Personal = 'PERSONAL'
}

export type AccountTypeClassificationReview = {
  __typename?: 'AccountTypeClassificationReview';
  account: SocialMediaAccountProfile;
  accountId: Scalars['ID']['output'];
  confidenceScore?: Maybe<Scalars['Float']['output']>;
  createdAt: Scalars['String']['output'];
  failureReason?: Maybe<Scalars['String']['output']>;
  id: Scalars['ID']['output'];
  proposedAccountType?: Maybe<AccountType>;
  resolvedAccountType?: Maybe<AccountType>;
  reviewedAt?: Maybe<Scalars['String']['output']>;
  reviewedByModeratorId?: Maybe<Scalars['ID']['output']>;
};

export type AccountVote = {
  __typename?: 'AccountVote';
  accountId: Scalars['ID']['output'];
  createdAt: Scalars['String']['output'];
  deletedAt?: Maybe<Scalars['String']['output']>;
  id: Scalars['ID']['output'];
  userId: Scalars['ID']['output'];
};

export type ActorRunConnection = {
  __typename?: 'ActorRunConnection';
  edges: Array<ActorRunEdge>;
  pageInfo: PageInfo;
  totalCount: Scalars['Int']['output'];
};

export type ActorRunEdge = {
  __typename?: 'ActorRunEdge';
  cursor: Scalars['String']['output'];
  node: ScraperActorRun;
};

export type ActorRunFilters = {
  createdAfter?: InputMaybe<Scalars['DateTime']['input']>;
  createdBefore?: InputMaybe<Scalars['DateTime']['input']>;
  profileId?: InputMaybe<Scalars['ID']['input']>;
  status?: InputMaybe<ActorRunStatus>;
  vendor?: InputMaybe<ActorRunVendor>;
};

export enum ActorRunStatus {
  Aborted = 'ABORTED',
  Failed = 'FAILED',
  Pending = 'PENDING',
  Succeeded = 'SUCCEEDED',
  TimedOut = 'TIMED_OUT'
}

export enum ActorRunTriggerMode {
  Async = 'ASYNC',
  Sync = 'SYNC'
}

export enum ActorRunVendor {
  Apify = 'APIFY',
  Brightdata = 'BRIGHTDATA'
}

export type AddOutboundLinkBlockInput = {
  host?: InputMaybe<Scalars['String']['input']>;
  kind: OutboundLinkBlockKind;
  reason: Scalars['String']['input'];
  targetId?: InputMaybe<Scalars['String']['input']>;
};

export type AddressSuggestion = {
  __typename?: 'AddressSuggestion';
  description: Scalars['String']['output'];
  placeId: Scalars['String']['output'];
};

export type ApiKey = {
  __typename?: 'ApiKey';
  createdAt: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  isValid: Scalars['Boolean']['output'];
  maskedKey: Scalars['String']['output'];
  provider: Scalars['String']['output'];
  updatedAt: Scalars['String']['output'];
};

export type ApplyPostReextractionResult = {
  __typename?: 'ApplyPostReextractionResult';
  errorCode?: Maybe<ExtractionErrorCode>;
  errorMessage?: Maybe<Scalars['String']['output']>;
  summary?: Maybe<ApplyReextractionSummary>;
};

export type ApplyReextractionEventRef = {
  __typename?: 'ApplyReextractionEventRef';
  eventName: Scalars['String']['output'];
  slug: Scalars['String']['output'];
};

export type ApplyReextractionPlacedEvent = {
  __typename?: 'ApplyReextractionPlacedEvent';
  eventName: Scalars['String']['output'];
  ordinal: Scalars['Int']['output'];
  slug: Scalars['String']['output'];
};

export type ApplyReextractionSummary = {
  __typename?: 'ApplyReextractionSummary';
  created: Array<ApplyReextractionPlacedEvent>;
  groupingReason?: Maybe<PostGroupingReason>;
  linkedToExisting: Array<ApplyReextractionEventRef>;
  orphans: Array<ApplyReextractionEventRef>;
  queuedForReview: Scalars['Int']['output'];
  reused: Array<ApplyReextractionPlacedEvent>;
  skippedDeleted: Scalars['Int']['output'];
};

export type CalendarAdditionChangeInput = {
  isAddedToCalendar: Scalars['Boolean']['input'];
  scheduleId: Scalars['ID']['input'];
};

export type CastVoteInput = {
  accountId?: InputMaybe<Scalars['ID']['input']>;
  handleOrUrl?: InputMaybe<Scalars['String']['input']>;
  platform?: InputMaybe<Scalars['String']['input']>;
};

export type ConsentStatus = {
  __typename?: 'ConsentStatus';
  legalVersion: Scalars['Int']['output'];
  personalizationConsented: Scalars['Boolean']['output'];
  termsAccepted: Scalars['Boolean']['output'];
};

export type Coordinates = {
  __typename?: 'Coordinates';
  lat: Scalars['Float']['output'];
  lng: Scalars['Float']['output'];
};

export type CoordinatesInput = {
  lat: Scalars['Float']['input'];
  lng: Scalars['Float']['input'];
};

export type Correction = {
  __typename?: 'Correction';
  createdAt: Scalars['String']['output'];
  eventId: Scalars['ID']['output'];
  guardianPermissionConfirmed: Scalars['Boolean']['output'];
  id: Scalars['ID']['output'];
  proposedData: Scalars['JSON']['output'];
  resolvedAt?: Maybe<Scalars['String']['output']>;
  source: CorrectionSource;
  status: CorrectionStatus;
  submittedByUserId: Scalars['ID']['output'];
  validationErrors?: Maybe<Array<ValidationError>>;
};

export enum CorrectionSource {
  AiAssisted = 'ai_assisted',
  Manual = 'manual'
}

export enum CorrectionStatus {
  Applied = 'applied',
  AwaitingVerification = 'awaiting_verification',
  Pending = 'pending',
  Rejected = 'rejected'
}

export type CreateApiKeyInput = {
  key: Scalars['String']['input'];
  provider: Scalars['String']['input'];
};

export type CreateUserLocationInput = {
  address?: InputMaybe<Scalars['String']['input']>;
  latitude?: InputMaybe<Scalars['Float']['input']>;
  longitude?: InputMaybe<Scalars['Float']['input']>;
  name: Scalars['String']['input'];
  placeId?: InputMaybe<Scalars['String']['input']>;
  radius: Scalars['Int']['input'];
};

export type CreateWidgetInput = {
  displayMode?: InputMaybe<WidgetDisplayMode>;
  expression?: InputMaybe<FilterNodeInput>;
  filters?: InputMaybe<EventFilterInput>;
  theme?: InputMaybe<WidgetTheme>;
};

export enum DateAnchor {
  ThisMonth = 'THIS_MONTH',
  ThisWeek = 'THIS_WEEK',
  Today = 'TODAY'
}

export enum DateOffsetUnit {
  Day = 'DAY',
  Month = 'MONTH',
  Week = 'WEEK'
}

export enum DatePrecision {
  Day = 'day',
  Month = 'month'
}

export type DateRangeFilter = {
  __typename?: 'DateRangeFilter';
  anchor: DateAnchor;
  offsetAmount: Scalars['Int']['output'];
  offsetUnit: DateOffsetUnit;
  spanAmount?: Maybe<Scalars['Int']['output']>;
  spanUnit?: Maybe<DateOffsetUnit>;
};

export type DateRangeFilterInput = {
  anchor: DateAnchor;
  offsetAmount: Scalars['Int']['input'];
  offsetUnit: DateOffsetUnit;
  spanAmount?: InputMaybe<Scalars['Int']['input']>;
  spanUnit?: InputMaybe<DateOffsetUnit>;
};

export enum DayOfWeek {
  Fri = 'FRI',
  Mon = 'MON',
  Sat = 'SAT',
  Sun = 'SUN',
  Thu = 'THU',
  Tue = 'TUE',
  Wed = 'WED'
}

export enum DefaultLocationChangeAction {
  Accept = 'ACCEPT',
  Approve = 'APPROVE',
  Reject = 'REJECT',
  Revert = 'REVERT'
}

export type DefaultLocationChangeRequest = {
  __typename?: 'DefaultLocationChangeRequest';
  account: SocialMediaAccountProfile;
  accountId: Scalars['ID']['output'];
  changeSource: DefaultLocationChangeSource;
  changedByUserId?: Maybe<Scalars['ID']['output']>;
  confidenceScore?: Maybe<Scalars['Float']['output']>;
  createdAt: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  newLocation: LocationDetails;
  previousLocation?: Maybe<LocationDetails>;
  reviewedAt?: Maybe<Scalars['String']['output']>;
  reviewedByModeratorId?: Maybe<Scalars['ID']['output']>;
  status: DefaultLocationChangeRequestStatus;
};

export enum DefaultLocationChangeRequestStatus {
  Accepted = 'ACCEPTED',
  AwaitingApproval = 'AWAITING_APPROVAL',
  PendingReview = 'PENDING_REVIEW',
  Rejected = 'REJECTED',
  Reverted = 'REVERTED',
  Superseded = 'SUPERSEDED'
}

export enum DefaultLocationChangeSource {
  AiInference = 'AI_INFERENCE',
  Moderator = 'MODERATOR',
  User = 'USER'
}

export enum DestinationKind {
  Direct = 'DIRECT',
  LinkHub = 'LINK_HUB',
  Shortener = 'SHORTENER'
}

export type DiscoveryInfo = {
  __typename?: 'DiscoveryInfo';
  generatedAt?: Maybe<Scalars['String']['output']>;
  ids: Array<Scalars['ID']['output']>;
  source: DiscoverySource;
  stale: Scalars['Boolean']['output'];
};

export type DiscoveryInput = {
  excludeIds?: InputMaybe<Array<Scalars['ID']['input']>>;
  ids?: InputMaybe<Array<Scalars['ID']['input']>>;
  latitude?: InputMaybe<Scalars['Float']['input']>;
  list: DiscoveryList;
  longitude?: InputMaybe<Scalars['Float']['input']>;
  personalized?: InputMaybe<Scalars['Boolean']['input']>;
  seen?: InputMaybe<Array<Scalars['String']['input']>>;
};

export enum DiscoveryList {
  Anytime = 'ANYTIME',
  Next_7Days = 'NEXT_7_DAYS',
  Today = 'TODAY'
}

export type DiscoveryRefresh = {
  __typename?: 'DiscoveryRefresh';
  bucket: DiscoveryInfo;
};


export type DiscoveryRefreshBucketArgs = {
  list: DiscoveryList;
};

export enum DiscoverySource {
  Anonymous = 'ANONYMOUS',
  Date = 'DATE',
  Merged = 'MERGED',
  Own = 'OWN'
}

export type EmbedDomain = {
  __typename?: 'EmbedDomain';
  createdAt: Scalars['String']['output'];
  deletedAt?: Maybe<Scalars['String']['output']>;
  id: Scalars['ID']['output'];
  pattern: Scalars['String']['output'];
  widgetId: Scalars['ID']['output'];
};

export type Event = {
  __typename?: 'Event';
  categories?: Maybe<Array<EventCategory>>;
  coauthors: Array<SocialMediaAccountProfile>;
  contactInfo?: Maybe<Scalars['String']['output']>;
  createdAt: Scalars['String']['output'];
  deletedAt?: Maybe<Scalars['String']['output']>;
  description?: Maybe<Scalars['String']['output']>;
  durableImageUrl?: Maybe<Scalars['String']['output']>;
  durableThumbnailUrl?: Maybe<Scalars['String']['output']>;
  eventName: Scalars['String']['output'];
  eventTiers: Array<EventTier>;
  favoriteCount: Scalars['Int']['output'];
  fromPrice?: Maybe<Scalars['Int']['output']>;
  hasPrivateContact: Scalars['Boolean']['output'];
  hashtags?: Maybe<Array<Scalars['String']['output']>>;
  highlight?: Maybe<Scalars['String']['output']>;
  highlightEntries: Array<HighlightEntry>;
  highlightItems: Array<Scalars['String']['output']>;
  id: Scalars['ID']['output'];
  imageUrl?: Maybe<Scalars['String']['output']>;
  instagramEmbed?: Maybe<InstagramEmbed>;
  isAddedToCalendar: Scalars['Boolean']['output'];
  isExpiredForCurrentUser: Scalars['Boolean']['output'];
  isFavorited: Scalars['Boolean']['output'];
  isHiddenForCurrentUser: Scalars['Boolean']['output'];
  lastViewedAt?: Maybe<Scalars['String']['output']>;
  links?: Maybe<Array<EventLinkDescriptor>>;
  location?: Maybe<Scalars['String']['output']>;
  /** Place names for searching `location` on a map, most specific first. Null when none are known: older rows, or the location text was corrected. */
  locationKeywords?: Maybe<Array<Scalars['String']['output']>>;
  organizerName?: Maybe<Scalars['String']['output']>;
  originalPostUrl?: Maybe<Scalars['String']['output']>;
  postId?: Maybe<Scalars['ID']['output']>;
  publishedAt?: Maybe<Scalars['String']['output']>;
  schedules: Array<Schedule>;
  slug: Scalars['String']['output'];
  sourcePostUrl?: Maybe<Scalars['String']['output']>;
  sourcePosts: Array<EventSourcePost>;
  sourceSocialMediaAccountId?: Maybe<Scalars['ID']['output']>;
  sourceSocialMediaAccountProfile?: Maybe<SocialMediaAccountProfile>;
  types?: Maybe<Array<EventType>>;
  updatedAt: Scalars['String']['output'];
  videoUrl?: Maybe<Scalars['String']['output']>;
};

export enum EventCategory {
  ArtsAndCulture = 'ARTS_AND_CULTURE',
  Automotive = 'AUTOMOTIVE',
  BusinessAndNetworking = 'BUSINESS_AND_NETWORKING',
  Career = 'CAREER',
  CharityAndCauses = 'CHARITY_AND_CAUSES',
  CivicAndCommunity = 'CIVIC_AND_COMMUNITY',
  Education = 'EDUCATION',
  FamilyAndKids = 'FAMILY_AND_KIDS',
  FashionAndBeauty = 'FASHION_AND_BEAUTY',
  FinanceAndInvestment = 'FINANCE_AND_INVESTMENT',
  FoodAndDrink = 'FOOD_AND_DRINK',
  GadgetsAndDevices = 'GADGETS_AND_DEVICES',
  HealthAndWellness = 'HEALTH_AND_WELLNESS',
  HobbiesAndInterests = 'HOBBIES_AND_INTERESTS',
  Holiday = 'HOLIDAY',
  HomeAndLiving = 'HOME_AND_LIVING',
  Music = 'MUSIC',
  NatureAndAdventure = 'NATURE_AND_ADVENTURE',
  Other = 'OTHER',
  Parenting = 'PARENTING',
  ReligionAndSpirituality = 'RELIGION_AND_SPIRITUALITY',
  ScienceAndEngineering = 'SCIENCE_AND_ENGINEERING',
  SportsAndFitness = 'SPORTS_AND_FITNESS',
  Technology = 'TECHNOLOGY',
  TravelAndTourism = 'TRAVEL_AND_TOURISM'
}

export type EventConnection = {
  __typename?: 'EventConnection';
  catalogueVersion?: Maybe<Scalars['String']['output']>;
  discovery?: Maybe<DiscoveryInfo>;
  hasMore: Scalars['Boolean']['output'];
  items: Array<Event>;
  totalCount: Scalars['Int']['output'];
};

export type EventFilter = {
  __typename?: 'EventFilter';
  accountId?: Maybe<Scalars['ID']['output']>;
  categories?: Maybe<Array<EventCategory>>;
  dateRange?: Maybe<DateRangeFilter>;
  dayOfWeek?: Maybe<Array<DayOfWeek>>;
  isFree?: Maybe<Scalars['Boolean']['output']>;
  keyword?: Maybe<Scalars['String']['output']>;
  location?: Maybe<LocationFilter>;
  temporalFilter?: Maybe<TemporalFilter>;
  types?: Maybe<Array<EventType>>;
  venueType?: Maybe<Scalars['String']['output']>;
};

export type EventFilterInput = {
  accountId?: InputMaybe<Scalars['ID']['input']>;
  categories?: InputMaybe<Array<EventCategory>>;
  dateRange?: InputMaybe<DateRangeFilterInput>;
  dayOfWeek?: InputMaybe<Array<DayOfWeek>>;
  isFree?: InputMaybe<Scalars['Boolean']['input']>;
  keyword?: InputMaybe<Scalars['String']['input']>;
  location?: InputMaybe<LocationFilterInput>;
  temporalFilter?: InputMaybe<TemporalFilter>;
  types?: InputMaybe<Array<EventType>>;
  venueType?: InputMaybe<Scalars['String']['input']>;
};

export type EventGroup = {
  __typename?: 'EventGroup';
  /** The main event of an ACTIVITY group. It is not a member. */
  anchorEvent?: Maybe<Event>;
  confidence: Scalars['Float']['output'];
  createdAt: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  kind: EventGroupKind;
  memberCount: Scalars['Int']['output'];
  members: Array<Event>;
  name: Scalars['String']['output'];
  /** ACTIVE, not yet reviewed, and from a less certain source (cross-account or containment): the group review queue. */
  needsReview: Scalars['Boolean']['output'];
  reviewedAt?: Maybe<Scalars['String']['output']>;
  source: EventGroupSource;
  status: EventGroupStatus;
  windowEndDate?: Maybe<Scalars['String']['output']>;
  windowStartDate?: Maybe<Scalars['String']['output']>;
};

export type EventGroupConnection = {
  __typename?: 'EventGroupConnection';
  edges: Array<EventGroupEdge>;
  pageInfo: PageInfo;
};

export type EventGroupEdge = {
  __typename?: 'EventGroupEdge';
  cursor: Scalars['String']['output'];
  node: EventGroup;
};

export enum EventGroupKind {
  Activity = 'ACTIVITY',
  Programme = 'PROGRAMME',
  Series = 'SERIES'
}

export enum EventGroupSource {
  ActivityType = 'ACTIVITY_TYPE',
  ProgrammeTitle = 'PROGRAMME_TITLE',
  SeriesContainment = 'SERIES_CONTAINMENT',
  SeriesCrossAccount = 'SERIES_CROSS_ACCOUNT',
  SeriesExact = 'SERIES_EXACT'
}

export enum EventGroupStatus {
  Active = 'ACTIVE',
  Dissolved = 'DISSOLVED'
}

export type EventLink = {
  __typename?: 'EventLink';
  label?: Maybe<Scalars['String']['output']>;
  url: Scalars['String']['output'];
};

export type EventLinkDescriptor = {
  __typename?: 'EventLinkDescriptor';
  host?: Maybe<Scalars['String']['output']>;
  id: Scalars['ID']['output'];
  label?: Maybe<Scalars['String']['output']>;
  url?: Maybe<Scalars['String']['output']>;
};

export type EventLinkInput = {
  label?: InputMaybe<Scalars['String']['input']>;
  url: Scalars['String']['input'];
};


export type EventSourcePost = {
  __typename?: 'EventSourcePost';
  account?: Maybe<SocialMediaAccountProfile>;
  coauthors: Array<SocialMediaAccountProfile>;
  extractedEventCount?: Maybe<Scalars['Int']['output']>;
  groupingReason?: Maybe<PostGroupingReason>;
  isPrimary: Scalars['Boolean']['output'];
  originalPostUrl?: Maybe<Scalars['String']['output']>;
  platformPostId?: Maybe<Scalars['String']['output']>;
  postId: Scalars['ID']['output'];
  postType?: Maybe<Scalars['String']['output']>;
  postedAt?: Maybe<Scalars['String']['output']>;
  sourcePostUrl?: Maybe<Scalars['String']['output']>;
  title?: Maybe<Scalars['String']['output']>;
};

/** One ticket tier of an event. Price is whole rupiah. `lowConfidence` is true when the amount is not in the caption text (it came from the poster). */
export type EventTier = {
  __typename?: 'EventTier';
  audience: EventTierAudience;
  conditions?: Maybe<Scalars['String']['output']>;
  endDate?: Maybe<Scalars['String']['output']>;
  kind: EventTierKind;
  label: Scalars['String']['output'];
  lowConfidence: Scalars['Boolean']['output'];
  price?: Maybe<Scalars['Int']['output']>;
  startDate?: Maybe<Scalars['String']['output']>;
};

export enum EventTierAudience {
  Child = 'CHILD',
  Group = 'GROUP',
  LocalResident = 'LOCAL_RESIDENT',
  Member = 'MEMBER',
  Other = 'OTHER',
  Public = 'PUBLIC',
  Sponsor = 'SPONSOR',
  Student = 'STUDENT',
  Vendor = 'VENDOR'
}

export enum EventTierKind {
  Other = 'OTHER',
  TimeWindow = 'TIME_WINDOW',
  Variant = 'VARIANT'
}

export enum EventType {
  Activity = 'ACTIVITY',
  Civic = 'CIVIC',
  Competition = 'COMPETITION',
  Exhibition = 'EXHIBITION',
  Festival = 'FESTIVAL',
  Fundraiser = 'FUNDRAISER',
  Gathering = 'GATHERING',
  Market = 'MARKET',
  Other = 'OTHER',
  Performance = 'PERFORMANCE',
  Promotion = 'PROMOTION',
  PublicService = 'PUBLIC_SERVICE',
  Seminar = 'SEMINAR',
  Workshop = 'WORKSHOP'
}

export type ExtractEventDataFromUrlResult = {
  __typename?: 'ExtractEventDataFromUrlResult';
  data?: Maybe<ProposedEventCorrectionData>;
  errorCode?: Maybe<ExtractionErrorCode>;
  errorMessage?: Maybe<Scalars['String']['output']>;
  jobId?: Maybe<Scalars['ID']['output']>;
};

export enum ExtractionErrorCode {
  AccountNotScrapable = 'ACCOUNT_NOT_SCRAPABLE',
  ApplyFailed = 'APPLY_FAILED',
  ChainInFlight = 'CHAIN_IN_FLIGHT',
  Expired = 'EXPIRED',
  ExtractionFailed = 'EXTRACTION_FAILED',
  NothingToApply = 'NOTHING_TO_APPLY',
  NotFound = 'NOT_FOUND',
  NotStored = 'NOT_STORED',
  NoApiKey = 'NO_API_KEY',
  QuotaExhausted = 'QUOTA_EXHAUSTED',
  RateLimited = 'RATE_LIMITED',
  ScrapeFailed = 'SCRAPE_FAILED',
  ScrapeInProgress = 'SCRAPE_IN_PROGRESS',
  UnsupportedPlatform = 'UNSUPPORTED_PLATFORM'
}

export enum ExtractionJobState {
  Failed = 'FAILED',
  Pending = 'PENDING',
  Processing = 'PROCESSING',
  Succeeded = 'SUCCEEDED'
}

export type ExtractionJobStatus = {
  __typename?: 'ExtractionJobStatus';
  data?: Maybe<ProposedEventCorrectionData>;
  errorCode?: Maybe<ExtractionErrorCode>;
  errorMessage?: Maybe<Scalars['String']['output']>;
  status: ExtractionJobState;
};

export type ExtractionQuota = {
  __typename?: 'ExtractionQuota';
  limit: Scalars['Int']['output'];
  remaining: Scalars['Int']['output'];
  used: Scalars['Int']['output'];
};

export enum FeatureInterestChange {
  Created = 'CREATED',
  Removed = 'REMOVED',
  Unchanged = 'UNCHANGED'
}

export type FeatureInterestResult = {
  __typename?: 'FeatureInterestResult';
  change: FeatureInterestChange;
  featureId: Scalars['String']['output'];
  interested: Scalars['Boolean']['output'];
};

export type FilterNode = {
  __typename?: 'FilterNode';
  child?: Maybe<FilterNode>;
  children?: Maybe<Array<FilterNode>>;
  field?: Maybe<Scalars['String']['output']>;
  op?: Maybe<Scalars['String']['output']>;
  value?: Maybe<Scalars['JSON']['output']>;
};


export enum GeolocationProvider {
  Geoapify = 'GEOAPIFY'
}

export type HighlightEntry = {
  __typename?: 'HighlightEntry';
  kind: HighlightKind;
  text: Scalars['String']['output'];
};

export enum HighlightKind {
  Free = 'FREE',
  Inclusions = 'INCLUSIONS',
  Performers = 'PERFORMERS',
  PriceHook = 'PRICE_HOOK',
  Prize = 'PRIZE',
  Programme = 'PROGRAMME',
  Promo = 'PROMO',
  Tiers = 'TIERS'
}

export enum ImageStorageOptInSource {
  AccountOwner = 'ACCOUNT_OWNER',
  Moderator = 'MODERATOR'
}

export type InstagramEmbed = {
  __typename?: 'InstagramEmbed';
  durableImageUrl?: Maybe<Scalars['String']['output']>;
  html?: Maybe<Scalars['String']['output']>;
  status: InstagramEmbedStatus;
};

export type InstagramEmbedBySlug = {
  __typename?: 'InstagramEmbedBySlug';
  durableImageUrl?: Maybe<Scalars['String']['output']>;
  html?: Maybe<Scalars['String']['output']>;
  status: InstagramEmbedBySlugStatus;
};

export enum InstagramEmbedBySlugStatus {
  Available = 'AVAILABLE',
  NotResolvableFromSlug = 'NOT_RESOLVABLE_FROM_SLUG',
  Unavailable = 'UNAVAILABLE'
}

export enum InstagramEmbedStatus {
  Available = 'AVAILABLE',
  Unavailable = 'UNAVAILABLE'
}

export type Job = {
  __typename?: 'Job';
  canRetry: Scalars['Boolean']['output'];
  completedAfterDeadline: Scalars['Boolean']['output'];
  createdAt: Scalars['DateTime']['output'];
  deadlineAt: Scalars['DateTime']['output'];
  finishedAt?: Maybe<Scalars['DateTime']['output']>;
  id: Scalars['ID']['output'];
  isCancelled: Scalars['Boolean']['output'];
  moderatorDetails?: Maybe<JobModeratorDetails>;
  outcome?: Maybe<JobOutcome>;
  owner?: Maybe<JobOwner>;
  queue?: Maybe<JobQueueInfo>;
  reasonCode?: Maybe<JobReasonCode>;
  reasonQueueMaxWaitMinutes?: Maybe<Scalars['Int']['output']>;
  reasonRetryAfter?: Maybe<Scalars['DateTime']['output']>;
  refresh?: Maybe<JobRefreshReport>;
  retryNotBefore?: Maybe<Scalars['DateTime']['output']>;
  startedAt?: Maybe<Scalars['DateTime']['output']>;
  status: JobStatus;
  steps: Array<JobStep>;
  subject: JobSubject;
  trigger: JobTrigger;
  type: JobType;
  waiting?: Maybe<JobWaitingInfo>;
};

export type JobAttempt = {
  __typename?: 'JobAttempt';
  budgetMs: Scalars['Int']['output'];
  elapsedMs: Scalars['Int']['output'];
  outcome: JobAttemptOutcome;
  provider: JobProvider;
  reasonCode?: Maybe<JobReasonCode>;
};

export enum JobAttemptOutcome {
  Empty = 'EMPTY',
  Failed = 'FAILED',
  OverQuota = 'OVER_QUOTA',
  Skipped = 'SKIPPED',
  Succeeded = 'SUCCEEDED',
  TimedOut = 'TIMED_OUT'
}

export type JobConnection = {
  __typename?: 'JobConnection';
  edges: Array<JobEdge>;
  pageInfo: PageInfo;
  totalCount: Scalars['Int']['output'];
};

export type JobEdge = {
  __typename?: 'JobEdge';
  cursor: Scalars['String']['output'];
  node: Job;
};

export type JobImage = {
  __typename?: 'JobImage';
  position: Scalars['Int']['output'];
  role: JobImageRole;
  state: JobImageState;
};

export enum JobImageRole {
  Cover = 'COVER',
  Slide = 'SLIDE'
}

export enum JobImageState {
  NotReadExpired = 'NOT_READ_EXPIRED',
  NotReadUnavailable = 'NOT_READ_UNAVAILABLE',
  NotSentOverCap = 'NOT_SENT_OVER_CAP',
  Read = 'READ'
}

export type JobModeratorDetails = {
  __typename?: 'JobModeratorDetails';
  attempts: Array<JobAttempt>;
  engineMessage?: Maybe<Scalars['String']['output']>;
  engineReasonCode?: Maybe<Scalars['String']['output']>;
};

export type JobOutcome = {
  __typename?: 'JobOutcome';
  eventCount?: Maybe<Scalars['Int']['output']>;
  kind: JobOutcomeKind;
  postCount?: Maybe<Scalars['Int']['output']>;
  previewApplied?: Maybe<Scalars['Boolean']['output']>;
  previewApplyUntil?: Maybe<Scalars['DateTime']['output']>;
};

export enum JobOutcomeKind {
  Account = 'ACCOUNT',
  Events = 'EVENTS',
  None = 'NONE',
  Preview = 'PREVIEW'
}

export type JobOwner = {
  __typename?: 'JobOwner';
  displayName?: Maybe<Scalars['String']['output']>;
};

export enum JobProvider {
  Apify = 'APIFY',
  BrightData = 'BRIGHT_DATA'
}

export type JobQueueInfo = {
  __typename?: 'JobQueueInfo';
  expiresAt: Scalars['DateTime']['output'];
  maxConcurrent: Scalars['Int']['output'];
  position: Scalars['Int']['output'];
};

export enum JobReasonCode {
  AccountNotFound = 'ACCOUNT_NOT_FOUND',
  AccountPrivate = 'ACCOUNT_PRIVATE',
  AccountTypeNotScraped = 'ACCOUNT_TYPE_NOT_SCRAPED',
  Cancelled = 'CANCELLED',
  ChainInFlight = 'CHAIN_IN_FLIGHT',
  Cooldown = 'COOLDOWN',
  ExtractionFailed = 'EXTRACTION_FAILED',
  Generic = 'GENERIC',
  NoProviderReachable = 'NO_PROVIDER_REACHABLE',
  PostNotFound = 'POST_NOT_FOUND',
  PostUnavailable = 'POST_UNAVAILABLE',
  ProviderOverQuota = 'PROVIDER_OVER_QUOTA',
  QuotaExhausted = 'QUOTA_EXHAUSTED',
  RefreshDidNotHealImages = 'REFRESH_DID_NOT_HEAL_IMAGES',
  RefreshInProgress = 'REFRESH_IN_PROGRESS',
  SomePostsNotExtracted = 'SOME_POSTS_NOT_EXTRACTED',
  TimedOut = 'TIMED_OUT',
  VendorRunFailed = 'VENDOR_RUN_FAILED',
  WaitedTooLong = 'WAITED_TOO_LONG'
}

export enum JobRefreshOutcome {
  Cooldown = 'COOLDOWN',
  InFlight = 'IN_FLIGHT',
  NotNeeded = 'NOT_NEEDED',
  NotScraped = 'NOT_SCRAPED',
  NoProviderReachable = 'NO_PROVIDER_REACHABLE',
  PostUnavailable = 'POST_UNAVAILABLE',
  ProviderOverQuota = 'PROVIDER_OVER_QUOTA',
  Refreshed = 'REFRESHED',
  TimedOut = 'TIMED_OUT'
}

export type JobRefreshReport = {
  __typename?: 'JobRefreshReport';
  expiredLinks: Scalars['Int']['output'];
  images: Array<JobImage>;
  imagesAvailable: Scalars['Int']['output'];
  imagesRead: Scalars['Int']['output'];
  lateResultPending: Scalars['Boolean']['output'];
  outcome: JobRefreshOutcome;
  previewImageCap: Scalars['Int']['output'];
  retryAfter?: Maybe<Scalars['DateTime']['output']>;
  saved: Scalars['Boolean']['output'];
};

export enum JobStartErrorCode {
  Cooldown = 'COOLDOWN',
  JobQueueFull = 'JOB_QUEUE_FULL',
  JobStartFailed = 'JOB_START_FAILED',
  SubscriptionCapReached = 'SUBSCRIPTION_CAP_REACHED'
}

export enum JobStatus {
  Expired = 'EXPIRED',
  Failed = 'FAILED',
  Queued = 'QUEUED',
  Running = 'RUNNING',
  Succeeded = 'SUCCEEDED',
  SucceededWithLimits = 'SUCCEEDED_WITH_LIMITS',
  Waiting = 'WAITING'
}

export type JobStep = {
  __typename?: 'JobStep';
  done?: Maybe<Scalars['Int']['output']>;
  key: Scalars['String']['output'];
  state: JobStepState;
  total?: Maybe<Scalars['Int']['output']>;
};

export enum JobStepState {
  Current = 'CURRENT',
  Done = 'DONE',
  Pending = 'PENDING',
  Skipped = 'SKIPPED'
}

export type JobSubject = {
  __typename?: 'JobSubject';
  accountId?: Maybe<Scalars['ID']['output']>;
  displayName?: Maybe<Scalars['String']['output']>;
  kind: JobSubjectKind;
  platform?: Maybe<Scalars['String']['output']>;
  postCode?: Maybe<Scalars['String']['output']>;
  postCount?: Maybe<Scalars['Int']['output']>;
  postId?: Maybe<Scalars['ID']['output']>;
  profileImageUrl?: Maybe<Scalars['String']['output']>;
  username?: Maybe<Scalars['String']['output']>;
};

export type JobSubjectInput = {
  accountId?: InputMaybe<Scalars['ID']['input']>;
  postId?: InputMaybe<Scalars['ID']['input']>;
  postUrlKey?: InputMaybe<Scalars['String']['input']>;
  type: JobType;
};

export enum JobSubjectKind {
  Account = 'ACCOUNT',
  None = 'NONE',
  Post = 'POST',
  Posts = 'POSTS'
}

export enum JobTrigger {
  System = 'SYSTEM',
  User = 'USER'
}

export enum JobType {
  AccountRefresh = 'ACCOUNT_REFRESH',
  AdminOperation = 'ADMIN_OPERATION',
  Correction = 'CORRECTION',
  ExtractFromUrl = 'EXTRACT_FROM_URL',
  ExtractSelectedPosts = 'EXTRACT_SELECTED_POSTS',
  Other = 'OTHER',
  ProfileLookup = 'PROFILE_LOOKUP',
  ReextractRefresh = 'REEXTRACT_REFRESH',
  Subscribe = 'SUBSCRIBE'
}

export enum JobWaitingFor {
  ExtractionQueue = 'EXTRACTION_QUEUE',
  ResultFromProvider = 'RESULT_FROM_PROVIDER',
  RetryAt = 'RETRY_AT'
}

export type JobWaitingInfo = {
  __typename?: 'JobWaitingInfo';
  done?: Maybe<Scalars['Int']['output']>;
  resumeAt?: Maybe<Scalars['DateTime']['output']>;
  total?: Maybe<Scalars['Int']['output']>;
  waitingFor: JobWaitingFor;
};

export type JobsFilter = {
  includeSystem?: InputMaybe<Scalars['Boolean']['input']>;
  scope?: InputMaybe<JobsScope>;
};

export enum JobsScope {
  AllUsers = 'ALL_USERS',
  Mine = 'MINE'
}

export type LocationDetails = {
  __typename?: 'LocationDetails';
  adminArea?: Maybe<Scalars['String']['output']>;
  city?: Maybe<Scalars['String']['output']>;
  confidence?: Maybe<Scalars['Float']['output']>;
  coordinates: Coordinates;
  countryCode?: Maybe<Scalars['String']['output']>;
  formattedAddress?: Maybe<Scalars['String']['output']>;
  matchType?: Maybe<Scalars['String']['output']>;
  placeId?: Maybe<Scalars['String']['output']>;
  placeName?: Maybe<Scalars['String']['output']>;
  provider?: Maybe<GeolocationProvider>;
  province?: Maybe<Scalars['String']['output']>;
  timezone?: Maybe<Scalars['String']['output']>;
  venueType?: Maybe<Scalars['String']['output']>;
};

export type LocationFilter = {
  __typename?: 'LocationFilter';
  adminArea?: Maybe<Scalars['String']['output']>;
  coordinates?: Maybe<Coordinates>;
  radiusMeters?: Maybe<Scalars['Int']['output']>;
};

export type LocationFilterInput = {
  adminArea?: InputMaybe<Scalars['String']['input']>;
  coordinates?: InputMaybe<CoordinatesInput>;
  radiusMeters?: InputMaybe<Scalars['Int']['input']>;
};

export type Me = {
  __typename?: 'Me';
  email: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  role: Scalars['String']['output'];
  /** The caller's own stored IANA time zone (users.timezone); null until captured. */
  timezone?: Maybe<Scalars['String']['output']>;
};

export type ModeratorAccountProfileFilters = {
  search?: InputMaybe<Scalars['String']['input']>;
};

export type Mutation = {
  __typename?: 'Mutation';
  acceptConsent: ConsentStatus;
  acknowledgeJobEnded: Scalars['Boolean']['output'];
  addOutboundLinkBlock: OutboundLinkBlock;
  applyPostReextraction: ApplyPostReextractionResult;
  castVote: AccountVote;
  /** Changes an active group between SERIES and PROGRAMME. A change to or from ACTIVITY is BAD_USER_INPUT: dissolve instead. Moderators only. */
  changeEventGroupKind: EventGroup;
  clearAccountDefaultLocation: SocialMediaAccountProfile;
  clearViewHistory: Scalars['Boolean']['output'];
  createApiKey: ApiKey;
  createScoutFilter: ScoutFilter;
  createUserLocation: UserLocation;
  createWidget: Widget;
  deleteAIEventFilter: AiEventFilter;
  deleteApiKey: ApiKey;
  deleteEventPermanently: Scalars['Boolean']['output'];
  deleteOutboundLinkBlock: OutboundLinkBlock;
  deleteScoutFilter: ScoutFilterChange;
  deleteUnprocessedPayload: Scalars['Boolean']['output'];
  deleteUserLocation: UserLocation;
  deleteWidget: Widget;
  deregisterEmbedDomain: EmbedDomain;
  /** Removes one event from its group; a SERIES or PROGRAMME left with fewer than two members, or an ACTIVITY group left with none, is dissolved in the same transaction. A detached event is never put back by a detector; when the group dissolves by itself because of the detach, the member left stays eligible for a later group (only the detached event is marked). Moderators only. NOT_FOUND when the event is in no group. */
  detachEventFromGroup: EventGroup;
  /** Dissolves an active group: every member is restored, the status becomes DISSOLVED, nothing is deleted. Moderators only. */
  dissolveEventGroup: EventGroup;
  editAccountDefaultLocation: SocialMediaAccountProfile;
  extractEventDataFromUrl: ExtractEventDataFromUrlResult;
  ignoreSubsequentReports: Report;
  /** Marks an active group as reviewed (it leaves the review queue). Moderators only. */
  markEventGroupReviewed: EventGroup;
  markJobsOpened: Scalars['Boolean']['output'];
  markSubscriptionViewed: Subscription;
  nextDiscoveryBatch: Array<Scalars['ID']['output']>;
  previewPostReextraction: StartPostReextractionPreviewResult;
  recordEventView: Scalars['Boolean']['output'];
  refreshDiscoveryBucket: DiscoveryRefresh;
  registerEmbedDomain: EmbedDomain;
  registerFcmToken: Scalars['Boolean']['output'];
  removeSubscription: Subscription;
  /** Renames an active group (trimmed, 1 to 120 characters). Moderators only. */
  renameEventGroup: EventGroup;
  replayActorRun: ReplayActorRunResult;
  reportSystemError: Scalars['Boolean']['output'];
  reprocessPayload: ReprocessResult;
  resetPersonalization: Scalars['Boolean']['output'];
  resolveAccountTypeClassificationReview: AccountTypeClassificationReview;
  resolveDefaultLocationChange: DefaultLocationChangeRequest;
  resolvePromptToEventFilter: ResolvedAiEventFilterResult;
  resolveReport: Report;
  resolveReportsForEvent: Array<Report>;
  resolveScheduleTimezone: ResolveScheduleTimezoneResult;
  /**
   * Accepts or rejects a suggested event match (Story 3.6w AC1/AC3). ACCEPT merges the suggestion's
   * `eventId` (the newly-ingested event) into its `candidateEventId` (the existing event), via
   * `mergeEvents`, and returns the resulting merge id. REJECT performs no merge -- a recorded
   * dismissal only.
   *
   * `clues` are the codes of the closed list in `packages/domain` (`DEDUP_DECISION_CLUES`) that explain the
   * decision, at most one per exclusive group; `note` is the moderator's own words, at most 200 characters,
   * stored and never printed anywhere. Both are optional; an invalid value is BAD_REQUEST and nothing is resolved.
   */
  resolveSuggestedEventMatch: SuggestedEventMatchResolution;
  restoreEvent: Event;
  retryJob: RetryJobResult;
  revealRegistrationContact: RegistrationContactReveal;
  saveAIEventFilter: AiEventFilter;
  selectPostsForExtraction: Array<Post>;
  setAccountDefaultLocation: SocialMediaAccountProfile;
  /**
   * Idempotently sets the calendar state of several schedules of ONE event in a single
   * transaction (one auth check, one round of queries) -- replaces N parallel
   * toggleCalendarAddition calls. All-or-nothing: any unknown schedule, a schedule of another
   * event, or more than 100 changes rejects the whole call. A schedule listed twice takes its
   * last entry. Returns one result per distinct scheduleId, in first-seen order.
   */
  setCalendarAdditions: Array<ToggleCalendarAdditionResult>;
  setFeatureInterest: FeatureInterestResult;
  setImageStorageOptIn: SocialMediaAccountProfile;
  setNotInterested: Scalars['Boolean']['output'];
  setScoutFilterNotification: ScoutFilterChange;
  submitCorrection: Correction;
  submitReport: Report;
  subscribeToAccount: SubscribeToAccountResult;
  toggleCalendarAddition: ToggleCalendarAdditionResult;
  toggleFavorite: ToggleFavoriteResult;
  triggerAccountScrape: TriggerAccountScrapeResult;
  /**
   * Reverses a merge's full repoint set (links, favorites, calendar entries, reports, slug aliases,
   * notifiedAt) exactly, via the journal `mergeEvents` wrote (Story 3.6w AC7). Returns the restored
   * (un-merged) event.
   */
  undoEventMerge: Event;
  unregisterFcmToken: Scalars['Boolean']['output'];
  updateScoutFilter: ScoutFilter;
  updateUserLocation: UserLocation;
  updateUserSettings: UserSettings;
  updateUserTimezone: Scalars['Boolean']['output'];
  updateWidget: Widget;
  withdrawVote: AccountVote;
};


export type MutationAcceptConsentArgs = {
  input: AcceptConsentInput;
};


export type MutationAcknowledgeJobEndedArgs = {
  jobId: Scalars['ID']['input'];
};


export type MutationAddOutboundLinkBlockArgs = {
  input: AddOutboundLinkBlockInput;
};


export type MutationApplyPostReextractionArgs = {
  jobId: Scalars['ID']['input'];
};


export type MutationCastVoteArgs = {
  input: CastVoteInput;
};


export type MutationChangeEventGroupKindArgs = {
  id: Scalars['ID']['input'];
  kind: EventGroupKind;
};


export type MutationClearAccountDefaultLocationArgs = {
  accountId: Scalars['ID']['input'];
};


export type MutationCreateApiKeyArgs = {
  input: CreateApiKeyInput;
};


export type MutationCreateScoutFilterArgs = {
  input: ScoutFilterInput;
};


export type MutationCreateUserLocationArgs = {
  input: CreateUserLocationInput;
};


export type MutationCreateWidgetArgs = {
  input: CreateWidgetInput;
};


export type MutationDeleteAiEventFilterArgs = {
  action: SoftDeleteAction;
  id: Scalars['ID']['input'];
};


export type MutationDeleteApiKeyArgs = {
  action: SoftDeleteAction;
  id: Scalars['ID']['input'];
};


export type MutationDeleteEventPermanentlyArgs = {
  id: Scalars['ID']['input'];
};


export type MutationDeleteOutboundLinkBlockArgs = {
  action: SoftDeleteAction;
  id: Scalars['ID']['input'];
};


export type MutationDeleteScoutFilterArgs = {
  action: SoftDeleteAction;
  id: Scalars['ID']['input'];
};


export type MutationDeleteUnprocessedPayloadArgs = {
  payloadId: Scalars['ID']['input'];
};


export type MutationDeleteUserLocationArgs = {
  action: SoftDeleteAction;
  id: Scalars['ID']['input'];
};


export type MutationDeleteWidgetArgs = {
  action: SoftDeleteAction;
  id: Scalars['ID']['input'];
};


export type MutationDeregisterEmbedDomainArgs = {
  action: SoftDeleteAction;
  id: Scalars['ID']['input'];
};


export type MutationDetachEventFromGroupArgs = {
  eventId: Scalars['ID']['input'];
};


export type MutationDissolveEventGroupArgs = {
  id: Scalars['ID']['input'];
};


export type MutationEditAccountDefaultLocationArgs = {
  accountId: Scalars['ID']['input'];
  asModeratorCorrection?: InputMaybe<Scalars['Boolean']['input']>;
  input: SetAccountDefaultLocationInput;
};


export type MutationExtractEventDataFromUrlArgs = {
  url: Scalars['String']['input'];
};


export type MutationIgnoreSubsequentReportsArgs = {
  reportId: Scalars['ID']['input'];
};


export type MutationMarkEventGroupReviewedArgs = {
  id: Scalars['ID']['input'];
};


export type MutationMarkSubscriptionViewedArgs = {
  subscriptionId: Scalars['ID']['input'];
};


export type MutationNextDiscoveryBatchArgs = {
  excludeIds?: InputMaybe<Array<Scalars['ID']['input']>>;
  latitude?: InputMaybe<Scalars['Float']['input']>;
  list: DiscoveryList;
  longitude?: InputMaybe<Scalars['Float']['input']>;
  timezone?: InputMaybe<Scalars['String']['input']>;
};


export type MutationPreviewPostReextractionArgs = {
  postId?: InputMaybe<Scalars['ID']['input']>;
  url?: InputMaybe<Scalars['String']['input']>;
};


export type MutationRecordEventViewArgs = {
  eventId: Scalars['ID']['input'];
  level: Scalars['Int']['input'];
};


export type MutationRefreshDiscoveryBucketArgs = {
  latitude?: InputMaybe<Scalars['Float']['input']>;
  longitude?: InputMaybe<Scalars['Float']['input']>;
  timezone?: InputMaybe<Scalars['String']['input']>;
};


export type MutationRegisterEmbedDomainArgs = {
  pattern: Scalars['String']['input'];
  widgetId: Scalars['ID']['input'];
};


export type MutationRegisterFcmTokenArgs = {
  token: Scalars['String']['input'];
};


export type MutationRemoveSubscriptionArgs = {
  action: SoftDeleteAction;
  id: Scalars['ID']['input'];
};


export type MutationRenameEventGroupArgs = {
  id: Scalars['ID']['input'];
  name: Scalars['String']['input'];
};


export type MutationReplayActorRunArgs = {
  actorRunId: Scalars['ID']['input'];
};


export type MutationReportSystemErrorArgs = {
  input: ReportSystemErrorInput;
};


export type MutationReprocessPayloadArgs = {
  parserVersion: Scalars['String']['input'];
  payloadId: Scalars['ID']['input'];
};


export type MutationResolveAccountTypeClassificationReviewArgs = {
  accountType: AccountType;
  id: Scalars['ID']['input'];
};


export type MutationResolveDefaultLocationChangeArgs = {
  action: DefaultLocationChangeAction;
  id: Scalars['ID']['input'];
};


export type MutationResolvePromptToEventFilterArgs = {
  prompt: Scalars['String']['input'];
};


export type MutationResolveReportArgs = {
  id: Scalars['ID']['input'];
  outcome: ReportOutcome;
};


export type MutationResolveReportsForEventArgs = {
  eventId: Scalars['ID']['input'];
};


export type MutationResolveScheduleTimezoneArgs = {
  scheduleId: Scalars['ID']['input'];
  timezone: Scalars['String']['input'];
};


export type MutationResolveSuggestedEventMatchArgs = {
  action: SuggestedEventMatchAction;
  clues?: InputMaybe<Array<Scalars['String']['input']>>;
  id: Scalars['ID']['input'];
  note?: InputMaybe<Scalars['String']['input']>;
};


export type MutationRestoreEventArgs = {
  action: SoftDeleteAction;
  id: Scalars['ID']['input'];
};


export type MutationRetryJobArgs = {
  jobId: Scalars['ID']['input'];
};


export type MutationRevealRegistrationContactArgs = {
  optionId: Scalars['ID']['input'];
};


export type MutationSaveAiEventFilterArgs = {
  expression?: InputMaybe<FilterNodeInput>;
  prompt: Scalars['String']['input'];
  resolvedFilter?: InputMaybe<EventFilterInput>;
};


export type MutationSelectPostsForExtractionArgs = {
  postIds: Array<Scalars['ID']['input']>;
};


export type MutationSetAccountDefaultLocationArgs = {
  accountId: Scalars['ID']['input'];
  asModeratorCorrection?: InputMaybe<Scalars['Boolean']['input']>;
  input: SetAccountDefaultLocationInput;
};


export type MutationSetCalendarAdditionsArgs = {
  changes: Array<CalendarAdditionChangeInput>;
  eventId: Scalars['ID']['input'];
};


export type MutationSetFeatureInterestArgs = {
  featureId: Scalars['String']['input'];
  interested: Scalars['Boolean']['input'];
};


export type MutationSetImageStorageOptInArgs = {
  accountId: Scalars['ID']['input'];
  optedIn: Scalars['Boolean']['input'];
};


export type MutationSetNotInterestedArgs = {
  eventId: Scalars['ID']['input'];
  value: Scalars['Boolean']['input'];
};


export type MutationSetScoutFilterNotificationArgs = {
  id: Scalars['ID']['input'];
  requested: Scalars['Boolean']['input'];
};


export type MutationSubmitCorrectionArgs = {
  eventId: Scalars['ID']['input'];
  guardianPermissionConfirmed?: InputMaybe<Scalars['Boolean']['input']>;
  proposedData: ProposedEventCorrectionInput;
  source: CorrectionSource;
};


export type MutationSubmitReportArgs = {
  details?: InputMaybe<Scalars['String']['input']>;
  eventId: Scalars['ID']['input'];
  reason: ReportReason;
};


export type MutationSubscribeToAccountArgs = {
  input: SubscribeToAccountInput;
};


export type MutationToggleCalendarAdditionArgs = {
  eventId: Scalars['ID']['input'];
  scheduleId: Scalars['ID']['input'];
};


export type MutationToggleFavoriteArgs = {
  eventId: Scalars['ID']['input'];
};


export type MutationTriggerAccountScrapeArgs = {
  accountId: Scalars['ID']['input'];
};


export type MutationUndoEventMergeArgs = {
  mergeId: Scalars['ID']['input'];
};


export type MutationUnregisterFcmTokenArgs = {
  token: Scalars['String']['input'];
};


export type MutationUpdateScoutFilterArgs = {
  id: Scalars['ID']['input'];
  input: ScoutFilterInput;
};


export type MutationUpdateUserLocationArgs = {
  id: Scalars['ID']['input'];
  input: UpdateUserLocationInput;
};


export type MutationUpdateUserSettingsArgs = {
  input: UpdateUserSettingsInput;
};


export type MutationUpdateUserTimezoneArgs = {
  timezone: Scalars['String']['input'];
};


export type MutationUpdateWidgetArgs = {
  id: Scalars['ID']['input'];
  input: UpdateWidgetInput;
};


export type MutationWithdrawVoteArgs = {
  action: SoftDeleteAction;
  id: Scalars['ID']['input'];
};

export type OutboundLinkBlock = {
  __typename?: 'OutboundLinkBlock';
  createdAt: Scalars['String']['output'];
  createdByUserId: Scalars['ID']['output'];
  deletedAt?: Maybe<Scalars['String']['output']>;
  host?: Maybe<Scalars['String']['output']>;
  id: Scalars['ID']['output'];
  kind: OutboundLinkBlockKind;
  reason: Scalars['String']['output'];
  targetId?: Maybe<Scalars['String']['output']>;
};

export enum OutboundLinkBlockKind {
  Host = 'HOST',
  Link = 'LINK'
}

export enum OutboundLinkOutcome {
  RateLimited = 'RATE_LIMITED',
  Redirect = 'REDIRECT',
  Unavailable = 'UNAVAILABLE'
}

export type OutboundLinkResolution = {
  __typename?: 'OutboundLinkResolution';
  outcome: OutboundLinkOutcome;
  retryAfterSeconds?: Maybe<Scalars['Int']['output']>;
  url?: Maybe<Scalars['String']['output']>;
};

export type PageInfo = {
  __typename?: 'PageInfo';
  endCursor?: Maybe<Scalars['String']['output']>;
  hasNextPage: Scalars['Boolean']['output'];
};

export type ParserVersion = {
  __typename?: 'ParserVersion';
  createdAt: Scalars['DateTime']['output'];
  deployedAt: Scalars['DateTime']['output'];
  description?: Maybe<Scalars['String']['output']>;
  id: Scalars['ID']['output'];
  isActive: Scalars['Boolean']['output'];
  source?: Maybe<UnprocessedPayloadSource>;
  sourceFile?: Maybe<Scalars['String']['output']>;
  version: Scalars['String']['output'];
};

export type PayloadContext = {
  __typename?: 'PayloadContext';
  accountId?: Maybe<Scalars['String']['output']>;
  parserVersion: Scalars['String']['output'];
  postUrl?: Maybe<Scalars['String']['output']>;
  scraperVendor?: Maybe<Scalars['String']['output']>;
  source: UnprocessedPayloadSource;
  timestamp: Scalars['DateTime']['output'];
};

export type Post = {
  __typename?: 'Post';
  accountId: Scalars['ID']['output'];
  content?: Maybe<Scalars['String']['output']>;
  /** The reason code of the last failed attempt (for example unavailable, blocked); null when none is on record. */
  extractionFailureReason?: Maybe<Scalars['String']['output']>;
  /** When the automatic retry of a failed attempt is due (ISO 8601); null when none is scheduled. */
  extractionNextAttemptAt?: Maybe<Scalars['String']['output']>;
  extractionStatus: PostExtractionStatus;
  id: Scalars['ID']['output'];
  imageUrl?: Maybe<Scalars['String']['output']>;
  isExtracted: Scalars['Boolean']['output'];
  originalPostUrl?: Maybe<Scalars['String']['output']>;
  postUrl: Scalars['String']['output'];
  publishedAt: Scalars['String']['output'];
};

export type PostConnection = {
  __typename?: 'PostConnection';
  hasMore: Scalars['Boolean']['output'];
  items: Array<Post>;
  nextCursor?: Maybe<Scalars['String']['output']>;
};

/**
 * Whether the events of a source post may be a partial list (AD-50): COMPLETE, IN_PROGRESS (a stepped extraction is still adding
 * events), or PARTIAL (it ended without reading every slide and will not be finished).
 */
export enum PostEventsCompleteness {
  Complete = 'COMPLETE',
  InProgress = 'IN_PROGRESS',
  Partial = 'PARTIAL'
}

/**
 * Where a post is in extraction (PRD 3.10). Derived from the post's state, never edited. Only PENDING and
 * ATTEMPT_FAILED posts can be selected for extraction. ATTEMPT_FAILED (AD-52): an extraction attempt failed and no
 * job is running; `extractionNextAttemptAt` says when the automatic retry is due, and is null once retries are spent
 * or cannot help.
 */
export enum PostExtractionStatus {
  AttemptFailed = 'ATTEMPT_FAILED',
  Extracting = 'EXTRACTING',
  NotEvent = 'NOT_EVENT',
  Pending = 'PENDING',
  Promoted = 'PROMOTED',
  Queued = 'QUEUED'
}

export enum PostGroupingReason {
  DependentStages = 'DEPENDENT_STAGES',
  ProgramLineup = 'PROGRAM_LINEUP',
  Roundup = 'ROUNDUP',
  SeparateEvents = 'SEPARATE_EVENTS',
  SingleEvent = 'SINGLE_EVENT'
}

export type PostReextractionPreview = {
  __typename?: 'PostReextractionPreview';
  applicable: Scalars['Boolean']['output'];
  applied?: Maybe<ApplyReextractionSummary>;
  events: Array<ReextractionPreviewEvent>;
  groupingReason?: Maybe<PostGroupingReason>;
  imagesAvailable: Scalars['Int']['output'];
  imagesSent: Scalars['Int']['output'];
  postStored: Scalars['Boolean']['output'];
  rescraped: Scalars['Boolean']['output'];
};

export type PostReextractionPreviewStatus = {
  __typename?: 'PostReextractionPreviewStatus';
  errorCode?: Maybe<ExtractionErrorCode>;
  errorMessage?: Maybe<Scalars['String']['output']>;
  preview?: Maybe<PostReextractionPreview>;
  status: ExtractionJobState;
};

export type ProposedEventCorrectionData = {
  __typename?: 'ProposedEventCorrectionData';
  categories: Array<EventCategory>;
  contactInfo?: Maybe<Scalars['String']['output']>;
  description?: Maybe<Scalars['String']['output']>;
  eventName: Scalars['String']['output'];
  links?: Maybe<Array<EventLink>>;
  location: Scalars['String']['output'];
  organizerName?: Maybe<Scalars['String']['output']>;
  schedules: Array<ProposedScheduleCorrectionData>;
  types: Array<EventType>;
};

export type ProposedEventCorrectionInput = {
  categories: Array<EventCategory>;
  contactInfo?: InputMaybe<Scalars['String']['input']>;
  description?: InputMaybe<Scalars['String']['input']>;
  eventName: Scalars['String']['input'];
  links?: InputMaybe<Array<EventLinkInput>>;
  location: Scalars['String']['input'];
  organizerName?: InputMaybe<Scalars['String']['input']>;
  schedules: Array<ProposedScheduleCorrectionInput>;
  types: Array<EventType>;
};

export type ProposedScheduleCorrectionData = {
  __typename?: 'ProposedScheduleCorrectionData';
  eventEndDate?: Maybe<Scalars['String']['output']>;
  eventEndTime?: Maybe<Scalars['String']['output']>;
  eventStartDate: Scalars['String']['output'];
  eventStartTime?: Maybe<Scalars['String']['output']>;
  id?: Maybe<Scalars['ID']['output']>;
  isMainSchedule: Scalars['Boolean']['output'];
  location?: Maybe<Scalars['String']['output']>;
  performers?: Maybe<Array<Scalars['String']['output']>>;
  ticketPrice?: Maybe<Scalars['String']['output']>;
  title?: Maybe<Scalars['String']['output']>;
};

export type ProposedScheduleCorrectionInput = {
  eventEndDate?: InputMaybe<Scalars['String']['input']>;
  eventEndTime?: InputMaybe<Scalars['String']['input']>;
  eventStartDate: Scalars['String']['input'];
  eventStartTime?: InputMaybe<Scalars['String']['input']>;
  id?: InputMaybe<Scalars['ID']['input']>;
  isMainSchedule: Scalars['Boolean']['input'];
  location?: InputMaybe<Scalars['String']['input']>;
  performers?: InputMaybe<Array<Scalars['String']['input']>>;
  ticketPrice?: InputMaybe<Scalars['String']['input']>;
  title?: InputMaybe<Scalars['String']['input']>;
};

export type PublicWidget = {
  __typename?: 'PublicWidget';
  createdAt: Scalars['String']['output'];
  displayMode: WidgetDisplayMode;
  expression: FilterNode;
  filters?: Maybe<EventFilter>;
  id: Scalars['ID']['output'];
  theme: WidgetTheme;
};

export type Query = {
  __typename?: 'Query';
  activeJobs: Array<Job>;
  addressAutocomplete: Array<AddressSuggestion>;
  discovery: EventConnection;
  embedDomainsForWidget: Array<EmbedDomain>;
  event?: Maybe<Event>;
  eventBySlug?: Maybe<Event>;
  eventLinksForCorrection: Array<EventLink>;
  events: EventConnection;
  extractionJob: ExtractionJobStatus;
  health: Scalars['Boolean']['output'];
  instagramEmbedBySlug: InstagramEmbedBySlug;
  isOriginAllowedForWidget: Scalars['Boolean']['output'];
  job?: Maybe<Job>;
  jobsFinishedSinceLastOpened: Scalars['Int']['output'];
  me: Me;
  /** One group in any status, moderators only. Null when it does not exist. */
  moderatorEventGroup?: Maybe<EventGroup>;
  /** Active event groups, moderators only. `needsReview: true` is the review queue (oldest first). The members of the whole page are read in one query. */
  moderatorEventGroups: EventGroupConnection;
  /**
   * Combined count of items awaiting moderator action across Moderator Items
   * (Section 3.9.3): pending Reports plus Default Location changes in
   * PENDING_REVIEW or AWAITING_APPROVAL status (Section 3.7/4.14), plus pending
   * AccountTypeClassificationReview rows (reviewedAt IS NULL, Story 4.7c), plus
   * pending suggested event-match rows (event_match_candidates.status = 'pending',
   * Story 3.6w, PRD amendment 2026-10-02) awaiting review on the "Duplicate
   * Events" Moderator Tools tab.
   * Powers the Moderator Pending-Item Badge (added 2026-08-28). Moderator-gated like every
   * other Moderator Items query -- the frontend must already know to only call
   * this for a moderator (the same `me.role` check that gates the nav entry
   * itself, Story 0.7/2.8), not rely on this query to answer that question.
   */
  moderatorPendingItemCount: Scalars['Int']['output'];
  myAIEventFilters: Array<AiEventFilter>;
  myApiKeys: Array<ApiKey>;
  myConsentStatus: ConsentStatus;
  myExtractionQuota: ExtractionQuota;
  myFeatureInterests: Array<Scalars['String']['output']>;
  myJobs: JobConnection;
  myLocations: Array<UserLocation>;
  myReports: Array<Report>;
  myScoutFilters: ScoutFilterList;
  mySettings: UserSettings;
  mySubscriptions: Array<Subscription>;
  myWidgets: Array<Widget>;
  outboundLinkBlocks: Array<OutboundLinkBlock>;
  parserVersions: Array<ParserVersion>;
  pendingAccountTypeClassificationReviews: Array<AccountTypeClassificationReview>;
  pendingDefaultLocationChanges: Array<DefaultLocationChangeRequest>;
  postByPlatformIdentifiers?: Maybe<EventSourcePost>;
  postReextractionPreview: PostReextractionPreviewStatus;
  postsByAccount: PostConnection;
  previewLocation: LocationDetails;
  queryActorRuns: ActorRunConnection;
  queryModeratorAccountProfiles: SocialMediaAccountProfileConnection;
  queryUnprocessedPayloads: UnprocessedPayloadConnection;
  rankedVoteAccounts: Array<RankedAccountVote>;
  registrationOptions: Array<RegistrationOptionDescriptor>;
  relatedEventIds: Array<RelatedEventGroup>;
  reportedEvents: Array<Report>;
  resolveOutboundLink: OutboundLinkResolution;
  /**
   * Resolves an account page URL segment: the current username (case-insensitive) first, then, for an
   * all-digit segment, the platform's numeric account id (Architecture Spine AD-35).
   */
  socialMediaAccountProfileByUsername?: Maybe<SocialMediaAccountProfile>;
  /**
   * Pending suggested event-match rows awaiting moderator review (Story 3.6w AC1/AC5), oldest-
   * queued-first. Always filtered to status: PENDING -- there is no current need to list
   * already-accepted/rejected suggestions anywhere in the UI.
   */
  suggestedEventMatches: SuggestedEventMatchConnection;
  voteRegionBreakdown: Array<RegionVoteBucket>;
  votedAccountSuggestions: Array<RankedAccountVote>;
  widgetById?: Maybe<PublicWidget>;
};


export type QueryActiveJobsArgs = {
  endedWithinMinutes?: InputMaybe<Scalars['Int']['input']>;
  filter?: InputMaybe<JobsFilter>;
  subject?: InputMaybe<JobSubjectInput>;
};


export type QueryAddressAutocompleteArgs = {
  input: Scalars['String']['input'];
};


export type QueryDiscoveryArgs = {
  input: DiscoveryInput;
  limit?: InputMaybe<Scalars['Int']['input']>;
  offset?: InputMaybe<Scalars['Int']['input']>;
  timezone?: InputMaybe<Scalars['String']['input']>;
};


export type QueryEmbedDomainsForWidgetArgs = {
  widgetId: Scalars['ID']['input'];
};


export type QueryEventArgs = {
  id: Scalars['ID']['input'];
  includeMyArchived?: InputMaybe<Scalars['Boolean']['input']>;
};


export type QueryEventBySlugArgs = {
  includeMyArchived?: InputMaybe<Scalars['Boolean']['input']>;
  slug: Scalars['String']['input'];
};


export type QueryEventLinksForCorrectionArgs = {
  eventId: Scalars['ID']['input'];
};


export type QueryEventsArgs = {
  expression?: InputMaybe<FilterNodeInput>;
  filter?: InputMaybe<EventFilterInput>;
  history?: InputMaybe<Scalars['Boolean']['input']>;
  historyCursor?: InputMaybe<Scalars['String']['input']>;
  includeMyArchived?: InputMaybe<Scalars['Boolean']['input']>;
  includeSoftDeleted?: InputMaybe<Scalars['Boolean']['input']>;
  limit?: InputMaybe<Scalars['Int']['input']>;
  offset?: InputMaybe<Scalars['Int']['input']>;
  perDayLimit?: InputMaybe<Scalars['Int']['input']>;
  query?: InputMaybe<EventQueryConditionInput>;
  timezone?: InputMaybe<Scalars['String']['input']>;
};


export type QueryExtractionJobArgs = {
  id: Scalars['ID']['input'];
};


export type QueryInstagramEmbedBySlugArgs = {
  slug: Scalars['String']['input'];
};


export type QueryIsOriginAllowedForWidgetArgs = {
  origin: Scalars['String']['input'];
  widgetId: Scalars['ID']['input'];
};


export type QueryJobArgs = {
  id: Scalars['ID']['input'];
};


export type QueryModeratorEventGroupArgs = {
  id: Scalars['ID']['input'];
};


export type QueryModeratorEventGroupsArgs = {
  after?: InputMaybe<Scalars['String']['input']>;
  first?: InputMaybe<Scalars['Int']['input']>;
  needsReview?: InputMaybe<Scalars['Boolean']['input']>;
};


export type QueryMyJobsArgs = {
  after?: InputMaybe<Scalars['String']['input']>;
  filter?: InputMaybe<JobsFilter>;
  first?: InputMaybe<Scalars['Int']['input']>;
  onlyEnded?: InputMaybe<Scalars['Boolean']['input']>;
};


export type QueryOutboundLinkBlocksArgs = {
  includeDeleted?: InputMaybe<Scalars['Boolean']['input']>;
};


export type QueryParserVersionsArgs = {
  onlyActive?: InputMaybe<Scalars['Boolean']['input']>;
  source?: InputMaybe<UnprocessedPayloadSource>;
};


export type QueryPostByPlatformIdentifiersArgs = {
  platform: Scalars['String']['input'];
  platformPostId: Scalars['String']['input'];
  postType: Scalars['String']['input'];
};


export type QueryPostReextractionPreviewArgs = {
  id: Scalars['ID']['input'];
};


export type QueryPostsByAccountArgs = {
  accountId: Scalars['ID']['input'];
  cursor?: InputMaybe<Scalars['String']['input']>;
  limit?: InputMaybe<Scalars['Int']['input']>;
  onlyUnextracted?: InputMaybe<Scalars['Boolean']['input']>;
  statuses?: InputMaybe<Array<PostExtractionStatus>>;
};


export type QueryPreviewLocationArgs = {
  latitude?: InputMaybe<Scalars['Float']['input']>;
  longitude?: InputMaybe<Scalars['Float']['input']>;
  placeId?: InputMaybe<Scalars['String']['input']>;
};


export type QueryQueryActorRunsArgs = {
  after?: InputMaybe<Scalars['String']['input']>;
  filters?: InputMaybe<ActorRunFilters>;
  first?: InputMaybe<Scalars['Int']['input']>;
};


export type QueryQueryModeratorAccountProfilesArgs = {
  after?: InputMaybe<Scalars['String']['input']>;
  filters?: InputMaybe<ModeratorAccountProfileFilters>;
  first?: InputMaybe<Scalars['Int']['input']>;
};


export type QueryQueryUnprocessedPayloadsArgs = {
  after?: InputMaybe<Scalars['String']['input']>;
  filters?: InputMaybe<UnprocessedPayloadFilters>;
  first?: InputMaybe<Scalars['Int']['input']>;
};


export type QueryRankedVoteAccountsArgs = {
  locationPreferenceId?: InputMaybe<Scalars['ID']['input']>;
  nearMe?: InputMaybe<Scalars['Boolean']['input']>;
};


export type QueryRegistrationOptionsArgs = {
  eventId: Scalars['ID']['input'];
};


export type QueryRelatedEventIdsArgs = {
  eventId?: InputMaybe<Scalars['ID']['input']>;
  postId?: InputMaybe<Scalars['ID']['input']>;
};


export type QueryReportedEventsArgs = {
  reason?: InputMaybe<ReportReason>;
  status?: InputMaybe<ReportStatus>;
};


export type QueryResolveOutboundLinkArgs = {
  id: Scalars['ID']['input'];
  locale?: InputMaybe<RegistrationMessageLocale>;
};


export type QuerySocialMediaAccountProfileByUsernameArgs = {
  platform: Scalars['String']['input'];
  username: Scalars['String']['input'];
};


export type QuerySuggestedEventMatchesArgs = {
  after?: InputMaybe<Scalars['String']['input']>;
  first?: InputMaybe<Scalars['Int']['input']>;
};


export type QueryVoteRegionBreakdownArgs = {
  accountId: Scalars['ID']['input'];
};


export type QueryVotedAccountSuggestionsArgs = {
  query?: InputMaybe<Scalars['String']['input']>;
};


export type QueryWidgetByIdArgs = {
  id: Scalars['ID']['input'];
};

export type RankedAccountVote = {
  __typename?: 'RankedAccountVote';
  profile: SocialMediaAccountProfile;
  userVoteId?: Maybe<Scalars['ID']['output']>;
  voteCount: Scalars['Int']['output'];
};

export enum ReextractionDedupTier {
  High = 'HIGH',
  Low = 'LOW',
  Mid = 'MID',
  None = 'NONE'
}

export type ReextractionPreviewDedup = {
  __typename?: 'ReextractionPreviewDedup';
  candidateName?: Maybe<Scalars['String']['output']>;
  candidateSlug?: Maybe<Scalars['String']['output']>;
  score?: Maybe<Scalars['Float']['output']>;
  tier: ReextractionDedupTier;
};

export type ReextractionPreviewEvent = {
  __typename?: 'ReextractionPreviewEvent';
  alreadyRepresentedBySlug?: Maybe<Scalars['String']['output']>;
  dedup: ReextractionPreviewDedup;
  eventName: Scalars['String']['output'];
  extractionOrdinal: Scalars['Int']['output'];
  highlight?: Maybe<Scalars['String']['output']>;
  highlightItems?: Maybe<Array<Scalars['String']['output']>>;
  isStub: Scalars['Boolean']['output'];
  links: Array<ReextractionPreviewLink>;
  registrationOptions: Array<ReextractionPreviewRegistrationOption>;
  schedules: Array<ReextractionPreviewSchedule>;
};

export type ReextractionPreviewLink = {
  __typename?: 'ReextractionPreviewLink';
  label?: Maybe<Scalars['String']['output']>;
  url: Scalars['String']['output'];
};

export type ReextractionPreviewRegistrationOption = {
  __typename?: 'ReextractionPreviewRegistrationOption';
  destinationHost?: Maybe<Scalars['String']['output']>;
  label?: Maybe<Scalars['String']['output']>;
  lowConfidence: Scalars['Boolean']['output'];
  maskedPhone?: Maybe<Scalars['String']['output']>;
  source: RegistrationOptionSource;
  type: RegistrationOptionType;
};

export type ReextractionPreviewSchedule = {
  __typename?: 'ReextractionPreviewSchedule';
  endDate?: Maybe<Scalars['String']['output']>;
  isDisplay?: Maybe<Scalars['Boolean']['output']>;
  isMain: Scalars['Boolean']['output'];
  startDate?: Maybe<Scalars['String']['output']>;
  title?: Maybe<Scalars['String']['output']>;
};

export type RegionVoteBucket = {
  __typename?: 'RegionVoteBucket';
  label: Scalars['String']['output'];
  voterCount: Scalars['Int']['output'];
};

export type RegistrationContactReveal = {
  __typename?: 'RegistrationContactReveal';
  outcome: RegistrationContactRevealOutcome;
  phoneE164?: Maybe<Scalars['String']['output']>;
  retryAfterSeconds?: Maybe<Scalars['Int']['output']>;
};

export enum RegistrationContactRevealOutcome {
  RateLimited = 'RATE_LIMITED',
  Revealed = 'REVEALED',
  Unavailable = 'UNAVAILABLE'
}

export enum RegistrationMessageLocale {
  En = 'EN',
  Id = 'ID'
}

export type RegistrationOptionDescriptor = {
  __typename?: 'RegistrationOptionDescriptor';
  destinationHost?: Maybe<Scalars['String']['output']>;
  destinationKind: DestinationKind;
  id: Scalars['ID']['output'];
  label?: Maybe<Scalars['String']['output']>;
  lowConfidence: Scalars['Boolean']['output'];
  maskedPhone?: Maybe<Scalars['String']['output']>;
  type: RegistrationOptionType;
  whatsAppMessage?: Maybe<Scalars['String']['output']>;
};


export type RegistrationOptionDescriptorWhatsAppMessageArgs = {
  locale?: InputMaybe<RegistrationMessageLocale>;
};

export enum RegistrationOptionSource {
  Caption = 'CAPTION',
  Image = 'IMAGE',
  Qr = 'QR'
}

export enum RegistrationOptionType {
  Contact = 'CONTACT',
  File = 'FILE',
  Link = 'LINK',
  Phone = 'PHONE',
  Whatsapp = 'WHATSAPP'
}

export type RelatedEventGroup = {
  __typename?: 'RelatedEventGroup';
  eventIds: Array<Scalars['ID']['output']>;
  extractionProgress: PostEventsCompleteness;
  postId: Scalars['ID']['output'];
};

export type ReplayActorRunResult = {
  __typename?: 'ReplayActorRunResult';
  message: Scalars['String']['output'];
  postsPersisted: Scalars['Int']['output'];
  success: Scalars['Boolean']['output'];
};

export type Report = {
  __typename?: 'Report';
  createdAt: Scalars['String']['output'];
  details?: Maybe<Scalars['String']['output']>;
  event: Event;
  eventId: Scalars['ID']['output'];
  id: Scalars['ID']['output'];
  moderatorIgnored: Scalars['Boolean']['output'];
  reason: ReportReason;
  reporterUserId: Scalars['ID']['output'];
  resolvedAt?: Maybe<Scalars['String']['output']>;
  resolvedByModeratorId?: Maybe<Scalars['ID']['output']>;
  status: ReportStatus;
};

export enum ReportOutcome {
  Dismissed = 'dismissed',
  Upheld = 'upheld'
}

export enum ReportReason {
  Cancelled = 'cancelled',
  Dangerous = 'dangerous',
  Personal = 'personal'
}

export enum ReportStatus {
  Dismissed = 'dismissed',
  Pending = 'pending',
  Upheld = 'upheld'
}

export type ReportSystemErrorInput = {
  context?: InputMaybe<Scalars['String']['input']>;
  message: Scalars['String']['input'];
  source: Scalars['String']['input'];
};

export type ReprocessResult = {
  __typename?: 'ReprocessResult';
  message: Scalars['String']['output'];
  queueId?: Maybe<Scalars['String']['output']>;
  success: Scalars['Boolean']['output'];
};

export type ResolveScheduleTimezoneResult = {
  __typename?: 'ResolveScheduleTimezoneResult';
  scheduleId: Scalars['ID']['output'];
  timezone: Scalars['String']['output'];
  timezoneStatus: ScheduleTimezoneStatus;
};

export type ResolvedAiEventFilterResult = {
  __typename?: 'ResolvedAIEventFilterResult';
  caveats: Array<Scalars['String']['output']>;
  expression: FilterNode;
  resolvedFilter: EventFilter;
};

export enum RetryJobOutcome {
  Refused = 'REFUSED',
  Reused = 'REUSED',
  Started = 'STARTED'
}

export type RetryJobResult = {
  __typename?: 'RetryJobResult';
  activeCount?: Maybe<Scalars['Int']['output']>;
  cap?: Maybe<Scalars['Int']['output']>;
  errorCode?: Maybe<JobStartErrorCode>;
  job?: Maybe<Job>;
  maxQueued?: Maybe<Scalars['Int']['output']>;
  outcome: RetryJobOutcome;
  reservedCount?: Maybe<Scalars['Int']['output']>;
  retryNotBefore?: Maybe<Scalars['DateTime']['output']>;
};

export type Schedule = {
  __typename?: 'Schedule';
  applicableDaysOfWeek?: Maybe<Array<DayOfWeek>>;
  createdAt: Scalars['String']['output'];
  datePrecision: DatePrecision;
  displayEndDate?: Maybe<Scalars['String']['output']>;
  displayIsDummy: Scalars['Boolean']['output'];
  displayStartDate?: Maybe<Scalars['String']['output']>;
  eventEndDate?: Maybe<Scalars['String']['output']>;
  eventEndTime?: Maybe<Scalars['String']['output']>;
  eventId: Scalars['ID']['output'];
  eventStartDate: Scalars['String']['output'];
  eventStartTime?: Maybe<Scalars['String']['output']>;
  id: Scalars['ID']['output'];
  isAddedToCalendar: Scalars['Boolean']['output'];
  isDisplay: Scalars['Boolean']['output'];
  isMainSchedule: Scalars['Boolean']['output'];
  location?: Maybe<Scalars['String']['output']>;
  locationDetails?: Maybe<LocationDetails>;
  /** Place names for searching `location` on a map, most specific first. Null when none are known: older rows, or the location text was corrected. */
  locationKeywords?: Maybe<Array<Scalars['String']['output']>>;
  performers?: Maybe<Array<Scalars['String']['output']>>;
  registrationUrl?: Maybe<Scalars['String']['output']>;
  stage: ScheduleStage;
  ticketPrice?: Maybe<Scalars['String']['output']>;
  ticketUrl?: Maybe<Scalars['String']['output']>;
  timezone?: Maybe<Scalars['String']['output']>;
  timezoneStatus?: Maybe<ScheduleTimezoneStatus>;
  title?: Maybe<Scalars['String']['output']>;
  updatedAt: Scalars['String']['output'];
};

export enum ScheduleStage {
  Announcement = 'announcement',
  Event = 'event',
  Other = 'other',
  Preparation = 'preparation',
  Registration = 'registration',
  Submission = 'submission'
}

export enum ScheduleTimezoneStatus {
  NeedsClarification = 'NEEDS_CLARIFICATION',
  Resolved = 'RESOLVED'
}

export type ScoutFilter = {
  __typename?: 'ScoutFilter';
  categories: Array<EventCategory>;
  createdAt: Scalars['String']['output'];
  deletedAt?: Maybe<Scalars['String']['output']>;
  id: Scalars['ID']['output'];
  keyword?: Maybe<Scalars['String']['output']>;
  location?: Maybe<ScoutFilterLocation>;
  notificationRequested: Scalars['Boolean']['output'];
  position: Scalars['Int']['output'];
  time?: Maybe<ScoutTimeWindow>;
  types: Array<EventType>;
  updatedAt: Scalars['String']['output'];
};

export type ScoutFilterChange = {
  __typename?: 'ScoutFilterChange';
  filter: ScoutFilter;
  interestChange: FeatureInterestChange;
};

export type ScoutFilterInput = {
  categories?: InputMaybe<Array<EventCategory>>;
  keyword?: InputMaybe<Scalars['String']['input']>;
  location?: InputMaybe<ScoutFilterLocationInput>;
  time?: InputMaybe<ScoutTimeWindow>;
  types?: InputMaybe<Array<EventType>>;
};

export type ScoutFilterList = {
  __typename?: 'ScoutFilterList';
  items: Array<ScoutFilter>;
  limit?: Maybe<Scalars['Int']['output']>;
};

export type ScoutFilterLocation = {
  __typename?: 'ScoutFilterLocation';
  coordinates?: Maybe<Coordinates>;
  kind: ScoutLocationKind;
  label?: Maybe<Scalars['String']['output']>;
  locationPreferenceId?: Maybe<Scalars['ID']['output']>;
  radiusMeters: Scalars['Int']['output'];
};

export type ScoutFilterLocationInput = {
  coordinates?: InputMaybe<CoordinatesInput>;
  kind: ScoutLocationKind;
  label?: InputMaybe<Scalars['String']['input']>;
  locationPreferenceId?: InputMaybe<Scalars['ID']['input']>;
  radiusMeters: Scalars['Int']['input'];
};

export enum ScoutLocationKind {
  CurrentPosition = 'CURRENT_POSITION',
  PickedPlace = 'PICKED_PLACE',
  SavedLocation = 'SAVED_LOCATION'
}

export enum ScoutTimeWindow {
  Next_7Days = 'NEXT_7_DAYS',
  ThisMonth = 'THIS_MONTH',
  ThisWeekend = 'THIS_WEEKEND',
  Today = 'TODAY'
}

export type ScraperActorRun = {
  __typename?: 'ScraperActorRun';
  completedAt?: Maybe<Scalars['DateTime']['output']>;
  createdAt: Scalars['DateTime']['output'];
  errorMessage?: Maybe<Scalars['String']['output']>;
  id: Scalars['ID']['output'];
  itemCount?: Maybe<Scalars['Int']['output']>;
  pendingJobId?: Maybe<Scalars['String']['output']>;
  profileId: Scalars['ID']['output'];
  rawInput: Scalars['JSON']['output'];
  rawOutput?: Maybe<Scalars['JSON']['output']>;
  runId: Scalars['String']['output'];
  startedAt: Scalars['DateTime']['output'];
  status: ActorRunStatus;
  triggerMode: ActorRunTriggerMode;
  updatedAt: Scalars['DateTime']['output'];
  vendor: ActorRunVendor;
};

export type SetAccountDefaultLocationInput = {
  latitude?: InputMaybe<Scalars['Float']['input']>;
  longitude?: InputMaybe<Scalars['Float']['input']>;
  placeId?: InputMaybe<Scalars['String']['input']>;
};

export type SocialMediaAccountProfile = {
  __typename?: 'SocialMediaAccountProfile';
  accountId: Scalars['String']['output'];
  accountType?: Maybe<Scalars['String']['output']>;
  accountTypeStatus?: Maybe<Scalars['String']['output']>;
  defaultLocation?: Maybe<LocationDetails>;
  description?: Maybe<Scalars['String']['output']>;
  displayName: Scalars['String']['output'];
  hasPendingDefaultLocationReview: Scalars['Boolean']['output'];
  id: Scalars['ID']['output'];
  imageStorageOptInSource?: Maybe<ImageStorageOptInSource>;
  isImageStorageOptedIn: Scalars['Boolean']['output'];
  isScrapeInProgress: Scalars['Boolean']['output'];
  lastPostDate?: Maybe<Scalars['String']['output']>;
  lastScrapedAt?: Maybe<Scalars['String']['output']>;
  platform: Scalars['String']['output'];
  profileImageUrl?: Maybe<Scalars['String']['output']>;
  username: Scalars['String']['output'];
};

export type SocialMediaAccountProfileConnection = {
  __typename?: 'SocialMediaAccountProfileConnection';
  edges: Array<SocialMediaAccountProfileEdge>;
  pageInfo: PageInfo;
  totalCount: Scalars['Int']['output'];
};

export type SocialMediaAccountProfileEdge = {
  __typename?: 'SocialMediaAccountProfileEdge';
  cursor: Scalars['String']['output'];
  node: SocialMediaAccountProfile;
};

export enum SoftDeleteAction {
  Delete = 'DELETE',
  Restore = 'RESTORE'
}

export type StartPostReextractionPreviewResult = {
  __typename?: 'StartPostReextractionPreviewResult';
  errorCode?: Maybe<ExtractionErrorCode>;
  errorMessage?: Maybe<Scalars['String']['output']>;
  jobId?: Maybe<Scalars['ID']['output']>;
};

export type SubscribeToAccountInput = {
  accountId: Scalars['String']['input'];
  displayName: Scalars['String']['input'];
  platform: Scalars['String']['input'];
  username: Scalars['String']['input'];
};

export type SubscribeToAccountResult = {
  __typename?: 'SubscribeToAccountResult';
  alreadySubscribed: Scalars['Boolean']['output'];
  subscription: Subscription;
};

export type Subscription = {
  __typename?: 'Subscription';
  account: SocialMediaAccountProfile;
  accountId: Scalars['ID']['output'];
  /**
   * What the manual extract screen shows for this account (PRD 3.10, Story 5.4a). INACTIVE only when the account
   * was scraped successfully and recently and still has no recent post.
   */
  activityState: SubscriptionActivityState;
  createdAt: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  isInactive: Scalars['Boolean']['output'];
  isNewlyAdded: Scalars['Boolean']['output'];
  /** When the newest post the account owns or is associated with was published; null when it has none. */
  latestPostAt?: Maybe<Scalars['String']['output']>;
  pendingExtractionCount: Scalars['Int']['output'];
};

export enum SubscriptionActivityState {
  Active = 'ACTIVE',
  Inactive = 'INACTIVE',
  NeverScraped = 'NEVER_SCRAPED',
  ScrapeInProgress = 'SCRAPE_IN_PROGRESS',
  ScrapeStale = 'SCRAPE_STALE'
}

export type SuggestedEventMatch = {
  __typename?: 'SuggestedEventMatch';
  candidateEvent: Event;
  createdAt: Scalars['String']['output'];
  event: Event;
  id: Scalars['ID']['output'];
  score: Scalars['Float']['output'];
  status: SuggestedEventMatchStatus;
};

export enum SuggestedEventMatchAction {
  Accept = 'ACCEPT',
  Reject = 'REJECT'
}

export type SuggestedEventMatchConnection = {
  __typename?: 'SuggestedEventMatchConnection';
  edges: Array<SuggestedEventMatchEdge>;
  pageInfo: PageInfo;
};

export type SuggestedEventMatchEdge = {
  __typename?: 'SuggestedEventMatchEdge';
  cursor: Scalars['String']['output'];
  node: SuggestedEventMatch;
};

export type SuggestedEventMatchResolution = {
  __typename?: 'SuggestedEventMatchResolution';
  mergeId?: Maybe<Scalars['ID']['output']>;
  suggestion: SuggestedEventMatch;
};

export enum SuggestedEventMatchStatus {
  Accepted = 'accepted',
  Expired = 'expired',
  Pending = 'pending',
  Rejected = 'rejected'
}

export enum TemporalFilter {
  Next_7Days = 'NEXT_7_DAYS',
  Today = 'TODAY',
  Upcoming = 'UPCOMING'
}

export type ToggleCalendarAdditionResult = {
  __typename?: 'ToggleCalendarAdditionResult';
  eventId: Scalars['ID']['output'];
  isAddedToCalendar: Scalars['Boolean']['output'];
  scheduleId: Scalars['ID']['output'];
};

export type ToggleFavoriteResult = {
  __typename?: 'ToggleFavoriteResult';
  eventId: Scalars['ID']['output'];
  favoriteCount: Scalars['Int']['output'];
  isFavorited: Scalars['Boolean']['output'];
};

export type TriggerAccountScrapeResult = {
  __typename?: 'TriggerAccountScrapeResult';
  isInitialScrape: Scalars['Boolean']['output'];
  triggered: Scalars['Boolean']['output'];
};

export type UnprocessedPayloadConnection = {
  __typename?: 'UnprocessedPayloadConnection';
  edges: Array<UnprocessedPayloadEdge>;
  pageInfo: PageInfo;
  totalCount: Scalars['Int']['output'];
};

export type UnprocessedPayloadEdge = {
  __typename?: 'UnprocessedPayloadEdge';
  cursor: Scalars['String']['output'];
  node: UnprocessedScraperPayload;
};

export type UnprocessedPayloadFilters = {
  createdAfter?: InputMaybe<Scalars['DateTime']['input']>;
  createdBefore?: InputMaybe<Scalars['DateTime']['input']>;
  parserVersion?: InputMaybe<Scalars['String']['input']>;
  source?: InputMaybe<UnprocessedPayloadSource>;
};

export enum UnprocessedPayloadSource {
  Apify = 'APIFY',
  Brightdata = 'BRIGHTDATA',
  Gemini = 'GEMINI'
}

export type UnprocessedScraperPayload = {
  __typename?: 'UnprocessedScraperPayload';
  context: PayloadContext;
  createdAt: Scalars['DateTime']['output'];
  deletedAt?: Maybe<Scalars['DateTime']['output']>;
  id: Scalars['ID']['output'];
  rawPayload: Scalars['JSON']['output'];
  validationError: Array<ValidationErrorDetail>;
};

export type UpdateUserLocationInput = {
  address?: InputMaybe<Scalars['String']['input']>;
  latitude?: InputMaybe<Scalars['Float']['input']>;
  longitude?: InputMaybe<Scalars['Float']['input']>;
  name?: InputMaybe<Scalars['String']['input']>;
  placeId?: InputMaybe<Scalars['String']['input']>;
  radius?: InputMaybe<Scalars['Int']['input']>;
};

export type UpdateUserSettingsInput = {
  adultConfirmed?: InputMaybe<Scalars['Boolean']['input']>;
  hidePastEventsAfterDays?: InputMaybe<Scalars['Int']['input']>;
  keepViewHistory?: InputMaybe<Scalars['Boolean']['input']>;
  personalizationEnabled?: InputMaybe<Scalars['Boolean']['input']>;
  pushNotificationsEnabled?: InputMaybe<Scalars['Boolean']['input']>;
};

export type UpdateWidgetInput = {
  displayMode?: InputMaybe<WidgetDisplayMode>;
  expression?: InputMaybe<FilterNodeInput>;
  filters?: InputMaybe<EventFilterInput>;
  theme?: InputMaybe<WidgetTheme>;
};

export type UserLocation = {
  __typename?: 'UserLocation';
  createdAt: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  locationDetails: LocationDetails;
  name: Scalars['String']['output'];
  radius: Scalars['Int']['output'];
  updatedAt: Scalars['String']['output'];
};

export type UserSettings = {
  __typename?: 'UserSettings';
  createdAt: Scalars['String']['output'];
  hidePastEventsAfterDays: Scalars['Int']['output'];
  id: Scalars['ID']['output'];
  keepViewHistory: Scalars['Boolean']['output'];
  personalizationAvailable: Scalars['Boolean']['output'];
  personalizationEnabled: Scalars['Boolean']['output'];
  pushNotificationsEnabled: Scalars['Boolean']['output'];
  updatedAt: Scalars['String']['output'];
};

export type ValidationError = {
  __typename?: 'ValidationError';
  field: Scalars['String']['output'];
  message: Scalars['String']['output'];
};

export type ValidationErrorDetail = {
  __typename?: 'ValidationErrorDetail';
  instancePath?: Maybe<Scalars['String']['output']>;
  keyword?: Maybe<Scalars['String']['output']>;
  message: Scalars['String']['output'];
  params?: Maybe<Scalars['JSON']['output']>;
  schemaPath?: Maybe<Scalars['String']['output']>;
};

export type Widget = {
  __typename?: 'Widget';
  createdAt: Scalars['String']['output'];
  deletedAt?: Maybe<Scalars['String']['output']>;
  displayMode: WidgetDisplayMode;
  expression: FilterNode;
  filters?: Maybe<EventFilter>;
  id: Scalars['ID']['output'];
  ownerUserId: Scalars['ID']['output'];
  theme: WidgetTheme;
};

export enum WidgetDisplayMode {
  Calendar = 'CALENDAR',
  Card = 'CARD'
}

export enum WidgetTheme {
  Dark = 'DARK',
  Light = 'LIGHT'
}































































/**
 * Whether the events of a source post may be a partial list (AD-50): COMPLETE, IN_PROGRESS (a stepped extraction is still adding
 * events), or PARTIAL (it ended without reading every slide and will not be finished).
 */

/**
 * Where a post is in extraction (PRD 3.10). Derived from the post's state, never edited. Only PENDING and
 * ATTEMPT_FAILED posts can be selected for extraction. ATTEMPT_FAILED (AD-52): an extraction attempt failed and no
 * job is running; `extractionNextAttemptAt` says when the automatic retry is due, and is null once retries are spent
 * or cannot help.
 */































export type QueryActorRunsQueryVariables = Exact<{
  filters?: ActorRunFilters | null | undefined;
  first?: number | null | undefined;
  after?: string | null | undefined;
}>;


export type QueryActorRunsQuery = { queryActorRuns: { totalCount: number, edges: Array<{ cursor: string, node: { id: string, vendor: ActorRunVendor, triggerMode: ActorRunTriggerMode, profileId: string, runId: string, status: ActorRunStatus, rawInput: unknown, rawOutput: unknown, itemCount: number | null, errorMessage: string | null, startedAt: unknown, completedAt: unknown } }>, pageInfo: { hasNextPage: boolean, endCursor: string | null } } };

export type ReplayActorRunMutationVariables = Exact<{
  actorRunId: string | number;
}>;


export type ReplayActorRunMutation = { replayActorRun: { success: boolean, postsPersisted: number, message: string } };

export type QuerySuggestedEventMatchesQueryVariables = Exact<{
  first?: number | null | undefined;
  after?: string | null | undefined;
}>;


export type QuerySuggestedEventMatchesQuery = { suggestedEventMatches: { edges: Array<{ cursor: string, node: { id: string, score: number, status: SuggestedEventMatchStatus, event: { id: string, slug: string, eventName: string, location: string | null, locationKeywords: Array<string> | null, imageUrl: string | null, durableImageUrl: string | null, schedules: Array<{ id: string, isMainSchedule: boolean, eventStartDate: string, eventEndDate: string | null, eventStartTime: string | null, eventEndTime: string | null, timezone: string | null }> }, candidateEvent: { id: string, slug: string, eventName: string, location: string | null, locationKeywords: Array<string> | null, imageUrl: string | null, durableImageUrl: string | null, schedules: Array<{ id: string, isMainSchedule: boolean, eventStartDate: string, eventEndDate: string | null, eventStartTime: string | null, eventEndTime: string | null, timezone: string | null }> } } }>, pageInfo: { hasNextPage: boolean, endCursor: string | null } } };

export type ResolveSuggestedEventMatchMutationVariables = Exact<{
  id: string | number;
  action: SuggestedEventMatchAction;
  clues?: Array<string> | string | null | undefined;
  note?: string | null | undefined;
}>;


export type ResolveSuggestedEventMatchMutation = { resolveSuggestedEventMatch: { mergeId: string | null, suggestion: { id: string, status: SuggestedEventMatchStatus } } };

export type UndoEventMergeMutationVariables = Exact<{
  mergeId: string | number;
}>;


export type UndoEventMergeMutation = { undoEventMerge: { id: string } };

export type ModeratorEventGroupsQueryVariables = Exact<{
  first?: number | null | undefined;
  after?: string | null | undefined;
}>;


export type ModeratorEventGroupsQuery = { moderatorEventGroups: { edges: Array<{ cursor: string, node: { id: string, name: string, kind: EventGroupKind, source: EventGroupSource, status: EventGroupStatus, needsReview: boolean, memberCount: number, windowStartDate: string | null, windowEndDate: string | null } }>, pageInfo: { hasNextPage: boolean, endCursor: string | null } } };

export type ModeratorEventGroupQueryVariables = Exact<{
  id: string | number;
}>;


export type ModeratorEventGroupQuery = { moderatorEventGroup: { id: string, name: string, kind: EventGroupKind, source: EventGroupSource, status: EventGroupStatus, needsReview: boolean, memberCount: number, windowStartDate: string | null, windowEndDate: string | null, anchorEvent: { id: string, slug: string, eventName: string } | null, members: Array<{ id: string, slug: string, eventName: string, location: string | null, schedules: Array<{ id: string, isMainSchedule: boolean, eventStartDate: string, eventEndDate: string | null }> }> } | null };

export type DetachEventFromGroupMutationVariables = Exact<{
  eventId: string | number;
}>;


export type DetachEventFromGroupMutation = { detachEventFromGroup: { id: string, status: EventGroupStatus, memberCount: number } };

export type RenameEventGroupMutationVariables = Exact<{
  id: string | number;
  name: string;
}>;


export type RenameEventGroupMutation = { renameEventGroup: { id: string, name: string } };

export type ChangeEventGroupKindMutationVariables = Exact<{
  id: string | number;
  kind: EventGroupKind;
}>;


export type ChangeEventGroupKindMutation = { changeEventGroupKind: { id: string, kind: EventGroupKind } };

export type DissolveEventGroupMutationVariables = Exact<{
  id: string | number;
}>;


export type DissolveEventGroupMutation = { dissolveEventGroup: { id: string, status: EventGroupStatus, memberCount: number } };

export type MarkEventGroupReviewedMutationVariables = Exact<{
  id: string | number;
}>;


export type MarkEventGroupReviewedMutation = { markEventGroupReviewed: { id: string, needsReview: boolean } };

export type OutboundLinkBlocksQueryVariables = Exact<{
  includeDeleted?: boolean | null | undefined;
}>;


export type OutboundLinkBlocksQuery = { outboundLinkBlocks: Array<{ id: string, kind: OutboundLinkBlockKind, host: string | null, targetId: string | null, reason: string, createdByUserId: string, createdAt: string, deletedAt: string | null }> };

export type AddOutboundLinkBlockMutationVariables = Exact<{
  input: AddOutboundLinkBlockInput;
}>;


export type AddOutboundLinkBlockMutation = { addOutboundLinkBlock: { id: string, kind: OutboundLinkBlockKind, host: string | null, targetId: string | null, reason: string, createdByUserId: string, createdAt: string, deletedAt: string | null } };

export type DeleteOutboundLinkBlockMutationVariables = Exact<{
  id: string | number;
  action: SoftDeleteAction;
}>;


export type DeleteOutboundLinkBlockMutation = { deleteOutboundLinkBlock: { id: string, kind: OutboundLinkBlockKind, host: string | null, targetId: string | null, reason: string, createdByUserId: string, createdAt: string, deletedAt: string | null } };

export type QueryModeratorAccountProfilesQueryVariables = Exact<{
  filters?: ModeratorAccountProfileFilters | null | undefined;
  first?: number | null | undefined;
  after?: string | null | undefined;
}>;


export type QueryModeratorAccountProfilesQuery = { queryModeratorAccountProfiles: { totalCount: number, edges: Array<{ cursor: string, node: { id: string, accountId: string, platform: string, displayName: string, username: string, isImageStorageOptedIn: boolean, hasPendingDefaultLocationReview: boolean, defaultLocation: { formattedAddress: string | null, placeName: string | null } | null } }>, pageInfo: { hasNextPage: boolean, endCursor: string | null } } };

export type SetImageStorageOptInMutationVariables = Exact<{
  accountId: string | number;
  optedIn: boolean;
}>;


export type SetImageStorageOptInMutation = { setImageStorageOptIn: { id: string, accountId: string, isImageStorageOptedIn: boolean, imageStorageOptInSource: ImageStorageOptInSource | null } };

export type ClearAccountDefaultLocationMutationVariables = Exact<{
  accountId: string | number;
}>;


export type ClearAccountDefaultLocationMutation = { clearAccountDefaultLocation: { id: string, accountId: string, defaultLocation: { formattedAddress: string | null, placeName: string | null } | null } };

export type ModeratorPendingItemCountQueryVariables = Exact<{ [key: string]: never; }>;


export type ModeratorPendingItemCountQuery = { moderatorPendingItemCount: number };

export type GetSocialMediaAccountProfileByUsernameQueryVariables = Exact<{
  platform: string;
  username: string;
}>;


export type GetSocialMediaAccountProfileByUsernameQuery = { socialMediaAccountProfileByUsername: { id: string, accountId: string, platform: string, displayName: string, username: string, profileImageUrl: string | null, description: string | null } | null };

export type UpdateUserTimezoneMutationVariables = Exact<{
  timezone: string;
}>;


export type UpdateUserTimezoneMutation = { updateUserTimezone: boolean };

export type MeQueryVariables = Exact<{ [key: string]: never; }>;


export type MeQuery = { me: { id: string, email: string, role: string, timezone: string | null } };

export type GetMyFeatureInterestsQueryVariables = Exact<{ [key: string]: never; }>;


export type GetMyFeatureInterestsQuery = { myFeatureInterests: Array<string> };

export type SetFeatureInterestMutationVariables = Exact<{
  featureId: string;
  interested: boolean;
}>;


export type SetFeatureInterestMutation = { setFeatureInterest: { featureId: string, interested: boolean, change: FeatureInterestChange } };

export type AcceptConsentMutationVariables = Exact<{
  input: AcceptConsentInput;
}>;


export type AcceptConsentMutation = { acceptConsent: { legalVersion: number, termsAccepted: boolean, personalizationConsented: boolean } };

export type GetMyConsentStatusQueryVariables = Exact<{ [key: string]: never; }>;


export type GetMyConsentStatusQuery = { myConsentStatus: { legalVersion: number, termsAccepted: boolean, personalizationConsented: boolean } };

export type GetDiscoveryQueryVariables = Exact<{
  input: DiscoveryInput;
  limit?: number | null | undefined;
  offset?: number | null | undefined;
  timezone?: string | null | undefined;
}>;


export type GetDiscoveryQuery = { events: { hasMore: boolean, totalCount: number, items: Array<{ id: string, eventName: string, slug: string, isFavorited: boolean, favoriteCount: number, imageUrl: string | null, durableImageUrl: string | null, durableThumbnailUrl: string | null, location: string | null, locationKeywords: Array<string> | null, types: Array<EventType> | null, categories: Array<EventCategory> | null, highlight: string | null, schedules: Array<{ stage: ScheduleStage, isDisplay: boolean, displayStartDate: string | null, displayEndDate: string | null, displayIsDummy: boolean, datePrecision: DatePrecision, id: string, isMainSchedule: boolean, eventStartDate: string, eventStartTime: string | null, eventEndDate: string | null, eventEndTime: string | null, ticketPrice: string | null, timezone: string | null, timezoneStatus: ScheduleTimezoneStatus | null, applicableDaysOfWeek: Array<DayOfWeek> | null, locationDetails: { coordinates: { lat: number, lng: number } } | null }> }>, discovery: { ids: Array<string>, generatedAt: string | null, stale: boolean, source: DiscoverySource } | null } };

export type NextDiscoveryBatchMutationVariables = Exact<{
  list: DiscoveryList;
  timezone?: string | null | undefined;
  excludeIds?: Array<string | number> | string | number | null | undefined;
  latitude?: number | null | undefined;
  longitude?: number | null | undefined;
}>;


export type NextDiscoveryBatchMutation = { nextDiscoveryBatch: Array<string> };

export type DiscoveryInfoFieldsFragment = { ids: Array<string>, generatedAt: string | null, stale: boolean, source: DiscoverySource };

export type RefreshDiscoveryBucketMutationVariables = Exact<{
  timezone?: string | null | undefined;
  latitude?: number | null | undefined;
  longitude?: number | null | undefined;
}>;


export type RefreshDiscoveryBucketMutation = { refreshDiscoveryBucket: { anytime: { ids: Array<string>, generatedAt: string | null, stale: boolean, source: DiscoverySource }, today: { ids: Array<string>, generatedAt: string | null, stale: boolean, source: DiscoverySource }, next7: { ids: Array<string>, generatedAt: string | null, stale: boolean, source: DiscoverySource } } };

export type SetNotInterestedMutationVariables = Exact<{
  eventId: string | number;
  value: boolean;
}>;


export type SetNotInterestedMutation = { setNotInterested: boolean };

export type SubmitCorrectionMutationVariables = Exact<{
  eventId: string | number;
  proposedData: ProposedEventCorrectionInput;
  source: CorrectionSource;
  guardianPermissionConfirmed?: boolean | null | undefined;
}>;


export type SubmitCorrectionMutation = { submitCorrection: { id: string, status: CorrectionStatus, guardianPermissionConfirmed: boolean, validationErrors: Array<{ field: string, message: string }> | null } };

export type ExtractEventDataFromUrlMutationVariables = Exact<{
  url: string;
}>;


export type ExtractEventDataFromUrlMutation = { extractEventDataFromUrl: { jobId: string | null, errorCode: ExtractionErrorCode | null, errorMessage: string | null, data: { eventName: string, types: Array<EventType>, categories: Array<EventCategory>, location: string, organizerName: string | null, contactInfo: string | null, description: string | null, schedules: Array<{ isMainSchedule: boolean, eventStartDate: string, eventEndDate: string | null, eventStartTime: string | null, eventEndTime: string | null, title: string | null, performers: Array<string> | null, location: string | null, ticketPrice: string | null }>, links: Array<{ url: string, label: string | null }> | null } | null } };

export type ExtractionJobQueryVariables = Exact<{
  id: string | number;
}>;


export type ExtractionJobQuery = { extractionJob: { status: ExtractionJobState, errorCode: ExtractionErrorCode | null, errorMessage: string | null, data: { eventName: string, types: Array<EventType>, categories: Array<EventCategory>, location: string, organizerName: string | null, contactInfo: string | null, description: string | null, schedules: Array<{ isMainSchedule: boolean, eventStartDate: string, eventEndDate: string | null, eventStartTime: string | null, eventEndTime: string | null, title: string | null, performers: Array<string> | null, location: string | null, ticketPrice: string | null }>, links: Array<{ url: string, label: string | null }> | null } | null } };

export type GetEventLinksForCorrectionQueryVariables = Exact<{
  eventId: string | number;
}>;


export type GetEventLinksForCorrectionQuery = { eventLinksForCorrection: Array<{ url: string, label: string | null }> };

export type ToggleFavoriteMutationVariables = Exact<{
  eventId: string | number;
}>;


export type ToggleFavoriteMutation = { toggleFavorite: { eventId: string, isFavorited: boolean, favoriteCount: number } };

export type ToggleCalendarAdditionMutationVariables = Exact<{
  eventId: string | number;
  scheduleId: string | number;
}>;


export type ToggleCalendarAdditionMutation = { toggleCalendarAddition: { eventId: string, scheduleId: string, isAddedToCalendar: boolean } };

export type SetCalendarAdditionsMutationVariables = Exact<{
  eventId: string | number;
  changes: Array<CalendarAdditionChangeInput> | CalendarAdditionChangeInput;
}>;


export type SetCalendarAdditionsMutation = { setCalendarAdditions: Array<{ eventId: string, scheduleId: string, isAddedToCalendar: boolean }> };

export type ResolveScheduleTimezoneMutationVariables = Exact<{
  scheduleId: string | number;
  timezone: string;
}>;


export type ResolveScheduleTimezoneMutation = { resolveScheduleTimezone: { scheduleId: string, timezone: string, timezoneStatus: ScheduleTimezoneStatus } };

export type ResolvePromptToEventFilterMutationVariables = Exact<{
  prompt: string;
}>;


export type ResolvePromptToEventFilterMutation = { resolvePromptToEventFilter: { caveats: Array<string>, resolvedFilter: { accountId: string | null, types: Array<EventType> | null, categories: Array<EventCategory> | null, keyword: string | null, dayOfWeek: Array<DayOfWeek> | null, venueType: string | null, isFree: boolean | null, temporalFilter: TemporalFilter | null, dateRange: { anchor: DateAnchor, offsetAmount: number, offsetUnit: DateOffsetUnit, spanAmount: number | null, spanUnit: DateOffsetUnit | null } | null, location: { radiusMeters: number | null, adminArea: string | null, coordinates: { lat: number, lng: number } | null } | null }, expression: { op: string | null, field: string | null, value: unknown, children: Array<{ op: string | null, field: string | null, value: unknown, children: Array<{ op: string | null, field: string | null, value: unknown }> | null, child: { op: string | null, field: string | null, value: unknown } | null }> | null, child: { op: string | null, field: string | null, value: unknown, children: Array<{ op: string | null, field: string | null, value: unknown }> | null, child: { op: string | null, field: string | null, value: unknown } | null } | null } } };

export type SaveAiEventFilterMutationVariables = Exact<{
  prompt: string;
  resolvedFilter?: EventFilterInput | null | undefined;
  expression?: FilterNodeInput | null | undefined;
}>;


export type SaveAiEventFilterMutation = { saveAIEventFilter: { id: string, ownerUserId: string, prompt: string, createdAt: string, updatedAt: string, deletedAt: string | null, resolvedFilter: { accountId: string | null, types: Array<EventType> | null, categories: Array<EventCategory> | null, keyword: string | null, dayOfWeek: Array<DayOfWeek> | null, venueType: string | null, isFree: boolean | null, temporalFilter: TemporalFilter | null, dateRange: { anchor: DateAnchor, offsetAmount: number, offsetUnit: DateOffsetUnit, spanAmount: number | null, spanUnit: DateOffsetUnit | null } | null, location: { radiusMeters: number | null, adminArea: string | null, coordinates: { lat: number, lng: number } | null } | null } | null } };

export type DeleteAiEventFilterMutationVariables = Exact<{
  id: string | number;
  action: SoftDeleteAction;
}>;


export type DeleteAiEventFilterMutation = { deleteAIEventFilter: { id: string, deletedAt: string | null } };

export type GetEventsQueryVariables = Exact<{
  limit?: number | null | undefined;
  offset?: number | null | undefined;
  query?: EventQueryConditionInput | null | undefined;
  timezone?: string | null | undefined;
}>;


export type GetEventsQuery = { events: { hasMore: boolean, totalCount: number, items: Array<{ id: string, eventName: string, slug: string, isFavorited: boolean, favoriteCount: number, imageUrl: string | null, durableImageUrl: string | null, durableThumbnailUrl: string | null, location: string | null, locationKeywords: Array<string> | null, types: Array<EventType> | null, categories: Array<EventCategory> | null, highlight: string | null, schedules: Array<{ stage: ScheduleStage, isDisplay: boolean, displayStartDate: string | null, displayEndDate: string | null, displayIsDummy: boolean, datePrecision: DatePrecision, id: string, isMainSchedule: boolean, eventStartDate: string, eventStartTime: string | null, eventEndDate: string | null, eventEndTime: string | null, ticketPrice: string | null, timezone: string | null, timezoneStatus: ScheduleTimezoneStatus | null, applicableDaysOfWeek: Array<DayOfWeek> | null, locationDetails: { coordinates: { lat: number, lng: number } } | null }> }> } };

export type GetFavoritedEventIdsQueryVariables = Exact<{
  query?: EventQueryConditionInput | null | undefined;
  timezone?: string | null | undefined;
}>;


export type GetFavoritedEventIdsQuery = { events: { totalCount: number, items: Array<{ id: string }> } };

export type GetEventBySlugQueryVariables = Exact<{
  slug: string;
}>;


export type GetEventBySlugQuery = { eventBySlug: { id: string, eventName: string, slug: string, description: string | null, highlight: string | null, highlightItems: Array<string>, location: string | null, locationKeywords: Array<string> | null, types: Array<EventType> | null, categories: Array<EventCategory> | null, imageUrl: string | null, durableImageUrl: string | null, durableThumbnailUrl: string | null, videoUrl: string | null, sourcePostUrl: string | null, originalPostUrl: string | null, publishedAt: string | null, hashtags: Array<string> | null, organizerName: string | null, contactInfo: string | null, fromPrice: number | null, hasPrivateContact: boolean, isFavorited: boolean, favoriteCount: number, isHiddenForCurrentUser: boolean, highlightEntries: Array<{ kind: HighlightKind, text: string }>, eventTiers: Array<{ label: string, kind: EventTierKind, audience: EventTierAudience, conditions: string | null, price: number | null, startDate: string | null, endDate: string | null, lowConfidence: boolean }>, links: Array<{ id: string, label: string | null, host: string | null }> | null, sourceSocialMediaAccountProfile: { accountId: string, platform: string, username: string, displayName: string, profileImageUrl: string | null, accountType: string | null, defaultLocation: { placeName: string | null, formattedAddress: string | null, city: string | null, confidence: number | null, matchType: string | null, coordinates: { lat: number, lng: number } } | null } | null, coauthors: Array<{ accountId: string, platform: string, username: string, displayName: string, profileImageUrl: string | null }>, sourcePosts: Array<{ postId: string, isPrimary: boolean, groupingReason: PostGroupingReason | null, extractedEventCount: number | null, title: string | null, postedAt: string | null, sourcePostUrl: string | null, originalPostUrl: string | null, platformPostId: string | null, postType: string | null, account: { accountId: string, platform: string, username: string, displayName: string, profileImageUrl: string | null } | null, coauthors: Array<{ accountId: string, platform: string, username: string, displayName: string, profileImageUrl: string | null }> }>, schedules: Array<{ stage: ScheduleStage, isDisplay: boolean, displayStartDate: string | null, displayEndDate: string | null, displayIsDummy: boolean, datePrecision: DatePrecision, id: string, isMainSchedule: boolean, title: string | null, eventStartDate: string, isAddedToCalendar: boolean, eventEndDate: string | null, eventStartTime: string | null, eventEndTime: string | null, timezone: string | null, timezoneStatus: ScheduleTimezoneStatus | null, performers: Array<string> | null, location: string | null, locationKeywords: Array<string> | null, ticketPrice: string | null, applicableDaysOfWeek: Array<DayOfWeek> | null, locationDetails: { placeName: string | null, placeId: string | null, formattedAddress: string | null, timezone: string | null, confidence: number | null, matchType: string | null, coordinates: { lat: number, lng: number } } | null }> } | null };

export type GetRelatedEventIdsQueryVariables = Exact<{
  eventId: string | number;
}>;


export type GetRelatedEventIdsQuery = { relatedEventIds: Array<{ postId: string, eventIds: Array<string>, extractionProgress: PostEventsCompleteness }> };

export type GetRelatedEventIdsByPostQueryVariables = Exact<{
  postId: string | number;
}>;


export type GetRelatedEventIdsByPostQuery = { relatedEventIds: Array<{ postId: string, eventIds: Array<string>, extractionProgress: PostEventsCompleteness }> };

export type GetPostByPlatformIdentifiersQueryVariables = Exact<{
  platform: string;
  postType: string;
  platformPostId: string;
}>;


export type GetPostByPlatformIdentifiersQuery = { postByPlatformIdentifiers: { postId: string, groupingReason: PostGroupingReason | null, extractedEventCount: number | null, account: { accountId: string, platform: string, username: string, displayName: string, profileImageUrl: string | null } | null } | null };

export type GetInstagramEmbedBySlugQueryVariables = Exact<{
  slug: string;
}>;


export type GetInstagramEmbedBySlugQuery = { instagramEmbedBySlug: { status: InstagramEmbedBySlugStatus, html: string | null, durableImageUrl: string | null } };

export type GetInstagramEmbedForEventQueryVariables = Exact<{
  eventId: string | number;
}>;


export type GetInstagramEmbedForEventQuery = { event: { instagramEmbed: { status: InstagramEmbedStatus, html: string | null, durableImageUrl: string | null } | null } | null };

export type GetEventForIcsExportQueryVariables = Exact<{
  id: string | number;
}>;


export type GetEventForIcsExportQuery = { event: { id: string, eventName: string, slug: string, description: string | null, highlight: string | null, organizerName: string | null, location: string | null, schedules: Array<{ id: string, title: string | null, stage: ScheduleStage, eventStartDate: string, eventEndDate: string | null, eventStartTime: string | null, eventEndTime: string | null, timezone: string | null, timezoneStatus: ScheduleTimezoneStatus | null, datePrecision: DatePrecision, displayIsDummy: boolean, performers: Array<string> | null, ticketPrice: string | null, applicableDaysOfWeek: Array<DayOfWeek> | null, location: string | null, locationDetails: { formattedAddress: string | null } | null }> } | null };

export type GetEventsForCalendarQueryVariables = Exact<{
  limit?: number | null | undefined;
  offset?: number | null | undefined;
  perDayLimit?: number | null | undefined;
  query?: EventQueryConditionInput | null | undefined;
  timezone?: string | null | undefined;
}>;


export type GetEventsForCalendarQuery = { events: { hasMore: boolean, totalCount: number, items: Array<{ id: string, eventName: string, slug: string, imageUrl: string | null, durableImageUrl: string | null, durableThumbnailUrl: string | null, location: string | null, locationKeywords: Array<string> | null, types: Array<EventType> | null, categories: Array<EventCategory> | null, isFavorited: boolean, favoriteCount: number, schedules: Array<{ stage: ScheduleStage, isDisplay: boolean, displayStartDate: string | null, displayEndDate: string | null, displayIsDummy: boolean, datePrecision: DatePrecision, id: string, isMainSchedule: boolean, eventStartDate: string, eventEndDate: string | null, eventStartTime: string | null, eventEndTime: string | null, ticketPrice: string | null, timezone: string | null, timezoneStatus: ScheduleTimezoneStatus | null, applicableDaysOfWeek: Array<DayOfWeek> | null, locationDetails: { coordinates: { lat: number, lng: number } } | null }> }> } };

export type GetEventsForMyCalendarQueryVariables = Exact<{
  limit?: number | null | undefined;
  offset?: number | null | undefined;
  query?: EventQueryConditionInput | null | undefined;
  timezone?: string | null | undefined;
}>;


export type GetEventsForMyCalendarQuery = { events: { hasMore: boolean, totalCount: number, items: Array<{ id: string, eventName: string, slug: string, imageUrl: string | null, durableImageUrl: string | null, durableThumbnailUrl: string | null, location: string | null, locationKeywords: Array<string> | null, types: Array<EventType> | null, categories: Array<EventCategory> | null, isFavorited: boolean, favoriteCount: number, schedules: Array<{ stage: ScheduleStage, isDisplay: boolean, displayStartDate: string | null, displayEndDate: string | null, displayIsDummy: boolean, datePrecision: DatePrecision, id: string, isMainSchedule: boolean, eventStartDate: string, eventEndDate: string | null, eventStartTime: string | null, eventEndTime: string | null, ticketPrice: string | null, isAddedToCalendar: boolean, timezone: string | null, timezoneStatus: ScheduleTimezoneStatus | null, applicableDaysOfWeek: Array<DayOfWeek> | null, locationDetails: { coordinates: { lat: number, lng: number } } | null }> }> } };

export type GetArchivedEventsQueryVariables = Exact<{
  limit?: number | null | undefined;
  offset?: number | null | undefined;
  timezone?: string | null | undefined;
}>;


export type GetArchivedEventsQuery = { events: { hasMore: boolean, totalCount: number, items: Array<{ id: string, slug: string, eventName: string, imageUrl: string | null, durableImageUrl: string | null, durableThumbnailUrl: string | null, location: string | null, locationKeywords: Array<string> | null, categories: Array<EventCategory> | null, highlight: string | null, types: Array<EventType> | null, deletedAt: string | null, isHiddenForCurrentUser: boolean, isExpiredForCurrentUser: boolean, schedules: Array<{ stage: ScheduleStage, isDisplay: boolean, displayStartDate: string | null, displayEndDate: string | null, displayIsDummy: boolean, datePrecision: DatePrecision, isMainSchedule: boolean, eventStartDate: string, ticketPrice: string | null, applicableDaysOfWeek: Array<DayOfWeek> | null }> }> } };

export type GetMyAiEventFiltersQueryVariables = Exact<{ [key: string]: never; }>;


export type GetMyAiEventFiltersQuery = { myAIEventFilters: Array<{ id: string, ownerUserId: string, prompt: string, createdAt: string, updatedAt: string, deletedAt: string | null, resolvedFilter: { accountId: string | null, types: Array<EventType> | null, categories: Array<EventCategory> | null, keyword: string | null, dayOfWeek: Array<DayOfWeek> | null, venueType: string | null, isFree: boolean | null, temporalFilter: TemporalFilter | null, dateRange: { anchor: DateAnchor, offsetAmount: number, offsetUnit: DateOffsetUnit, spanAmount: number | null, spanUnit: DateOffsetUnit | null } | null, location: { radiusMeters: number | null, adminArea: string | null, coordinates: { lat: number, lng: number } | null } | null } | null, expression: { op: string | null, field: string | null, value: unknown, children: Array<{ op: string | null, field: string | null, value: unknown, children: Array<{ op: string | null, field: string | null, value: unknown }> | null, child: { op: string | null, field: string | null, value: unknown } | null }> | null, child: { op: string | null, field: string | null, value: unknown, children: Array<{ op: string | null, field: string | null, value: unknown }> | null, child: { op: string | null, field: string | null, value: unknown } | null } | null } }> };

export type GetRegistrationContactOptionsQueryVariables = Exact<{
  eventId: string | number;
  locale?: RegistrationMessageLocale | null | undefined;
}>;


export type GetRegistrationContactOptionsQuery = { registrationOptions: Array<{ id: string, type: RegistrationOptionType, label: string | null, destinationHost: string | null, lowConfidence: boolean, maskedPhone: string | null, whatsAppMessage: string | null }> };

export type RevealRegistrationContactMutationVariables = Exact<{
  optionId: string | number;
}>;


export type RevealRegistrationContactMutation = { revealRegistrationContact: { outcome: RegistrationContactRevealOutcome, phoneE164: string | null, retryAfterSeconds: number | null } };

export type SubmitReportMutationVariables = Exact<{
  eventId: string | number;
  reason: ReportReason;
  details?: string | null | undefined;
}>;


export type SubmitReportMutation = { submitReport: { id: string, reason: ReportReason, status: ReportStatus, createdAt: string } };

export type ResolveOutboundLinkQueryVariables = Exact<{
  id: string | number;
  locale?: RegistrationMessageLocale | null | undefined;
}>;


export type ResolveOutboundLinkQuery = { resolveOutboundLink: { outcome: OutboundLinkOutcome, url: string | null, retryAfterSeconds: number | null } };

export type GetViewHistoryQueryVariables = Exact<{
  historyCursor?: string | null | undefined;
  limit?: number | null | undefined;
  timezone?: string | null | undefined;
}>;


export type GetViewHistoryQuery = { events: { hasMore: boolean, items: Array<{ id: string, eventName: string, slug: string, isFavorited: boolean, favoriteCount: number, imageUrl: string | null, durableImageUrl: string | null, durableThumbnailUrl: string | null, location: string | null, locationKeywords: Array<string> | null, types: Array<EventType> | null, categories: Array<EventCategory> | null, highlight: string | null, lastViewedAt: string | null, schedules: Array<{ stage: ScheduleStage, isDisplay: boolean, displayStartDate: string | null, displayEndDate: string | null, displayIsDummy: boolean, datePrecision: DatePrecision, id: string, isMainSchedule: boolean, eventStartDate: string, eventStartTime: string | null, eventEndDate: string | null, eventEndTime: string | null, ticketPrice: string | null, timezone: string | null, timezoneStatus: ScheduleTimezoneStatus | null, applicableDaysOfWeek: Array<DayOfWeek> | null, locationDetails: { coordinates: { lat: number, lng: number } } | null }> }> } };

export type RecordEventViewMutationVariables = Exact<{
  eventId: string | number;
  level: number;
}>;


export type RecordEventViewMutation = { recordEventView: boolean };

export type ClearViewHistoryMutationVariables = Exact<{ [key: string]: never; }>;


export type ClearViewHistoryMutation = { clearViewHistory: boolean };

export type JobsFinishedSinceLastOpenedQueryVariables = Exact<{ [key: string]: never; }>;


export type JobsFinishedSinceLastOpenedQuery = { jobsFinishedSinceLastOpened: number };

export type MarkJobsOpenedMutationVariables = Exact<{ [key: string]: never; }>;


export type MarkJobsOpenedMutation = { markJobsOpened: boolean };

export type AcknowledgeJobEndedMutationVariables = Exact<{
  jobId: string | number;
}>;


export type AcknowledgeJobEndedMutation = { acknowledgeJobEnded: boolean };

export type JobProgressFieldsFragment = { id: string, type: JobType, trigger: JobTrigger, status: JobStatus, isCancelled: boolean, reasonCode: JobReasonCode | null, reasonRetryAfter: unknown, reasonQueueMaxWaitMinutes: number | null, createdAt: unknown, startedAt: unknown, finishedAt: unknown, deadlineAt: unknown, completedAfterDeadline: boolean, canRetry: boolean, retryNotBefore: unknown, subject: { kind: JobSubjectKind, accountId: string | null, platform: string | null, username: string | null, displayName: string | null, profileImageUrl: string | null, postCount: number | null, postCode: string | null, postId: string | null }, steps: Array<{ key: string, state: JobStepState, done: number | null, total: number | null }>, queue: { position: number, maxConcurrent: number, expiresAt: unknown } | null, waiting: { waitingFor: JobWaitingFor, resumeAt: unknown, done: number | null, total: number | null } | null, outcome: { kind: JobOutcomeKind, eventCount: number | null, postCount: number | null, previewApplyUntil: unknown, previewApplied: boolean | null } | null };

export type JobListFieldsFragment = { id: string, type: JobType, trigger: JobTrigger, status: JobStatus, isCancelled: boolean, reasonCode: JobReasonCode | null, reasonRetryAfter: unknown, reasonQueueMaxWaitMinutes: number | null, createdAt: unknown, startedAt: unknown, finishedAt: unknown, deadlineAt: unknown, completedAfterDeadline: boolean, canRetry: boolean, retryNotBefore: unknown, owner: { displayName: string | null } | null, subject: { kind: JobSubjectKind, accountId: string | null, platform: string | null, username: string | null, displayName: string | null, profileImageUrl: string | null, postCount: number | null, postCode: string | null, postId: string | null }, steps: Array<{ key: string, state: JobStepState, done: number | null, total: number | null }>, queue: { position: number, maxConcurrent: number, expiresAt: unknown } | null, waiting: { waitingFor: JobWaitingFor, resumeAt: unknown, done: number | null, total: number | null } | null, outcome: { kind: JobOutcomeKind, eventCount: number | null, postCount: number | null, previewApplyUntil: unknown, previewApplied: boolean | null } | null };

export type JobByIdQueryVariables = Exact<{
  id: string | number;
}>;


export type JobByIdQuery = { job: { id: string, type: JobType, trigger: JobTrigger, status: JobStatus, isCancelled: boolean, reasonCode: JobReasonCode | null, reasonRetryAfter: unknown, reasonQueueMaxWaitMinutes: number | null, createdAt: unknown, startedAt: unknown, finishedAt: unknown, deadlineAt: unknown, completedAfterDeadline: boolean, canRetry: boolean, retryNotBefore: unknown, subject: { kind: JobSubjectKind, accountId: string | null, platform: string | null, username: string | null, displayName: string | null, profileImageUrl: string | null, postCount: number | null, postCode: string | null, postId: string | null }, steps: Array<{ key: string, state: JobStepState, done: number | null, total: number | null }>, queue: { position: number, maxConcurrent: number, expiresAt: unknown } | null, waiting: { waitingFor: JobWaitingFor, resumeAt: unknown, done: number | null, total: number | null } | null, outcome: { kind: JobOutcomeKind, eventCount: number | null, postCount: number | null, previewApplyUntil: unknown, previewApplied: boolean | null } | null } | null };

export type JobDetailQueryVariables = Exact<{
  id: string | number;
}>;


export type JobDetailQuery = { job: { id: string, type: JobType, trigger: JobTrigger, status: JobStatus, isCancelled: boolean, reasonCode: JobReasonCode | null, reasonRetryAfter: unknown, reasonQueueMaxWaitMinutes: number | null, createdAt: unknown, startedAt: unknown, finishedAt: unknown, deadlineAt: unknown, completedAfterDeadline: boolean, canRetry: boolean, retryNotBefore: unknown, owner: { displayName: string | null } | null, moderatorDetails: { engineReasonCode: string | null, engineMessage: string | null, attempts: Array<{ provider: JobProvider, outcome: JobAttemptOutcome, budgetMs: number, elapsedMs: number, reasonCode: JobReasonCode | null }> } | null, subject: { kind: JobSubjectKind, accountId: string | null, platform: string | null, username: string | null, displayName: string | null, profileImageUrl: string | null, postCount: number | null, postCode: string | null, postId: string | null }, steps: Array<{ key: string, state: JobStepState, done: number | null, total: number | null }>, queue: { position: number, maxConcurrent: number, expiresAt: unknown } | null, waiting: { waitingFor: JobWaitingFor, resumeAt: unknown, done: number | null, total: number | null } | null, outcome: { kind: JobOutcomeKind, eventCount: number | null, postCount: number | null, previewApplyUntil: unknown, previewApplied: boolean | null } | null } | null };

export type ActiveJobsQueryVariables = Exact<{
  filter?: JobsFilter | null | undefined;
  subject?: JobSubjectInput | null | undefined;
  endedWithinMinutes?: number | null | undefined;
}>;


export type ActiveJobsQuery = { activeJobs: Array<{ id: string, type: JobType, trigger: JobTrigger, status: JobStatus, isCancelled: boolean, reasonCode: JobReasonCode | null, reasonRetryAfter: unknown, reasonQueueMaxWaitMinutes: number | null, createdAt: unknown, startedAt: unknown, finishedAt: unknown, deadlineAt: unknown, completedAfterDeadline: boolean, canRetry: boolean, retryNotBefore: unknown, owner: { displayName: string | null } | null, subject: { kind: JobSubjectKind, accountId: string | null, platform: string | null, username: string | null, displayName: string | null, profileImageUrl: string | null, postCount: number | null, postCode: string | null, postId: string | null }, steps: Array<{ key: string, state: JobStepState, done: number | null, total: number | null }>, queue: { position: number, maxConcurrent: number, expiresAt: unknown } | null, waiting: { waitingFor: JobWaitingFor, resumeAt: unknown, done: number | null, total: number | null } | null, outcome: { kind: JobOutcomeKind, eventCount: number | null, postCount: number | null, previewApplyUntil: unknown, previewApplied: boolean | null } | null }> };

export type MyJobsQueryVariables = Exact<{
  filter?: JobsFilter | null | undefined;
  onlyEnded?: boolean | null | undefined;
  first?: number | null | undefined;
  after?: string | null | undefined;
}>;


export type MyJobsQuery = { myJobs: { edges: Array<{ cursor: string, node: { id: string, type: JobType, trigger: JobTrigger, status: JobStatus, isCancelled: boolean, reasonCode: JobReasonCode | null, reasonRetryAfter: unknown, reasonQueueMaxWaitMinutes: number | null, createdAt: unknown, startedAt: unknown, finishedAt: unknown, deadlineAt: unknown, completedAfterDeadline: boolean, canRetry: boolean, retryNotBefore: unknown, owner: { displayName: string | null } | null, subject: { kind: JobSubjectKind, accountId: string | null, platform: string | null, username: string | null, displayName: string | null, profileImageUrl: string | null, postCount: number | null, postCode: string | null, postId: string | null }, steps: Array<{ key: string, state: JobStepState, done: number | null, total: number | null }>, queue: { position: number, maxConcurrent: number, expiresAt: unknown } | null, waiting: { waitingFor: JobWaitingFor, resumeAt: unknown, done: number | null, total: number | null } | null, outcome: { kind: JobOutcomeKind, eventCount: number | null, postCount: number | null, previewApplyUntil: unknown, previewApplied: boolean | null } | null } }>, pageInfo: { hasNextPage: boolean, endCursor: string | null } } };

export type RetryJobMutationVariables = Exact<{
  jobId: string | number;
}>;


export type RetryJobMutation = { retryJob: { outcome: RetryJobOutcome, errorCode: JobStartErrorCode | null, activeCount: number | null, reservedCount: number | null, cap: number | null, maxQueued: number | null, retryNotBefore: unknown, job: { id: string, type: JobType, trigger: JobTrigger, status: JobStatus, isCancelled: boolean, reasonCode: JobReasonCode | null, reasonRetryAfter: unknown, reasonQueueMaxWaitMinutes: number | null, createdAt: unknown, startedAt: unknown, finishedAt: unknown, deadlineAt: unknown, completedAfterDeadline: boolean, canRetry: boolean, retryNotBefore: unknown, subject: { kind: JobSubjectKind, accountId: string | null, platform: string | null, username: string | null, displayName: string | null, profileImageUrl: string | null, postCount: number | null, postCode: string | null, postId: string | null }, steps: Array<{ key: string, state: JobStepState, done: number | null, total: number | null }>, queue: { position: number, maxConcurrent: number, expiresAt: unknown } | null, waiting: { waitingFor: JobWaitingFor, resumeAt: unknown, done: number | null, total: number | null } | null, outcome: { kind: JobOutcomeKind, eventCount: number | null, postCount: number | null, previewApplyUntil: unknown, previewApplied: boolean | null } | null } | null } };

export type CreateUserLocationMutationVariables = Exact<{
  input: CreateUserLocationInput;
}>;


export type CreateUserLocationMutation = { createUserLocation: { id: string, name: string, radius: number, createdAt: string, updatedAt: string, locationDetails: { formattedAddress: string | null, placeName: string | null, confidence: number | null, matchType: string | null, coordinates: { lat: number, lng: number } } } };

export type UpdateUserLocationMutationVariables = Exact<{
  id: string | number;
  input: UpdateUserLocationInput;
}>;


export type UpdateUserLocationMutation = { updateUserLocation: { id: string, name: string, radius: number, createdAt: string, updatedAt: string, locationDetails: { formattedAddress: string | null, placeName: string | null, confidence: number | null, matchType: string | null, coordinates: { lat: number, lng: number } } } };

export type DeleteUserLocationMutationVariables = Exact<{
  id: string | number;
  action: SoftDeleteAction;
}>;


export type DeleteUserLocationMutation = { deleteUserLocation: { id: string } };

export type GetMyLocationsQueryVariables = Exact<{ [key: string]: never; }>;


export type GetMyLocationsQuery = { myLocations: Array<{ id: string, name: string, radius: number, createdAt: string, updatedAt: string, locationDetails: { formattedAddress: string | null, placeName: string | null, coordinates: { lat: number, lng: number } } }> };

export type AddressAutocompleteQueryVariables = Exact<{
  input: string;
}>;


export type AddressAutocompleteQuery = { addressAutocomplete: Array<{ placeId: string, description: string }> };

export type PreviewLocationQueryVariables = Exact<{
  latitude?: number | null | undefined;
  longitude?: number | null | undefined;
  placeId?: string | null | undefined;
}>;


export type PreviewLocationQuery = { previewLocation: { formattedAddress: string | null, placeName: string | null, provider: GeolocationProvider | null, confidence: number | null, matchType: string | null, coordinates: { lat: number, lng: number } } };

export type GetReportedEventsQueryVariables = Exact<{
  status?: ReportStatus | null | undefined;
  reason?: ReportReason | null | undefined;
}>;


export type GetReportedEventsQuery = { reportedEvents: Array<{ id: string, eventId: string, reporterUserId: string, reason: ReportReason, details: string | null, status: ReportStatus, createdAt: string, moderatorIgnored: boolean, event: { id: string, slug: string, eventName: string, imageUrl: string | null, deletedAt: string | null } }> };

export type ResolveReportsForEventMutationVariables = Exact<{
  eventId: string | number;
}>;


export type ResolveReportsForEventMutation = { resolveReportsForEvent: Array<{ id: string, status: ReportStatus, resolvedAt: string | null }> };

export type DeleteEventPermanentlyMutationVariables = Exact<{
  id: string | number;
}>;


export type DeleteEventPermanentlyMutation = { deleteEventPermanently: boolean };

export type IgnoreSubsequentReportsMutationVariables = Exact<{
  reportId: string | number;
}>;


export type IgnoreSubsequentReportsMutation = { ignoreSubsequentReports: { id: string, moderatorIgnored: boolean } };

export type GetPendingDefaultLocationChangesQueryVariables = Exact<{ [key: string]: never; }>;


export type GetPendingDefaultLocationChangesQuery = { pendingDefaultLocationChanges: Array<{ id: string, accountId: string, status: DefaultLocationChangeRequestStatus, createdAt: string, account: { id: string, displayName: string, platform: string, username: string, profileImageUrl: string | null }, previousLocation: { placeName: string | null, formattedAddress: string | null, coordinates: { lat: number, lng: number } } | null, newLocation: { placeId: string | null, placeName: string | null, formattedAddress: string | null, coordinates: { lat: number, lng: number } } }> };

export type ResolveDefaultLocationChangeMutationVariables = Exact<{
  id: string | number;
  action: DefaultLocationChangeAction;
}>;


export type ResolveDefaultLocationChangeMutation = { resolveDefaultLocationChange: { id: string, status: DefaultLocationChangeRequestStatus } };

export type QueryUnprocessedPayloadsQueryVariables = Exact<{
  filters?: UnprocessedPayloadFilters | null | undefined;
  cursor?: string | null | undefined;
  limit?: number | null | undefined;
}>;


export type QueryUnprocessedPayloadsQuery = { queryUnprocessedPayloads: { totalCount: number, edges: Array<{ cursor: string, node: { id: string, rawPayload: unknown, createdAt: unknown, deletedAt: unknown, validationError: Array<{ message: string }>, context: { source: UnprocessedPayloadSource, scraperVendor: string | null, accountId: string | null, postUrl: string | null, timestamp: unknown, parserVersion: string } } }>, pageInfo: { hasNextPage: boolean, endCursor: string | null } } };

export type ReprocessPayloadMutationVariables = Exact<{
  payloadId: string | number;
  parserVersion: string;
}>;


export type ReprocessPayloadMutation = { reprocessPayload: { success: boolean, message: string } };

export type DeleteUnprocessedPayloadMutationVariables = Exact<{
  payloadId: string | number;
}>;


export type DeleteUnprocessedPayloadMutation = { deleteUnprocessedPayload: boolean };

export type GetPendingAccountTypeClassificationReviewsQueryVariables = Exact<{ [key: string]: never; }>;


export type GetPendingAccountTypeClassificationReviewsQuery = { pendingAccountTypeClassificationReviews: Array<{ id: string, accountId: string, proposedAccountType: AccountType | null, confidenceScore: number | null, failureReason: string | null, createdAt: string, account: { id: string, displayName: string, platform: string, username: string, profileImageUrl: string | null, description: string | null } }> };

export type ResolveAccountTypeClassificationReviewMutationVariables = Exact<{
  id: string | number;
  accountType: AccountType;
}>;


export type ResolveAccountTypeClassificationReviewMutation = { resolveAccountTypeClassificationReview: { id: string, resolvedAccountType: AccountType | null, reviewedAt: string | null } };

export type PreviewPostReextractionMutationVariables = Exact<{
  postId?: string | number | null | undefined;
  url?: string | null | undefined;
}>;


export type PreviewPostReextractionMutation = { previewPostReextraction: { jobId: string | null, errorCode: ExtractionErrorCode | null, errorMessage: string | null } };

export type ReextractJobReportQueryVariables = Exact<{
  id: string | number;
}>;


export type ReextractJobReportQuery = { job: { id: string, outcome: { previewApplyUntil: unknown, previewApplied: boolean | null } | null, refresh: { outcome: JobRefreshOutcome, saved: boolean, lateResultPending: boolean, retryAfter: unknown, expiredLinks: number, imagesAvailable: number, imagesRead: number, previewImageCap: number, images: Array<{ position: number, role: JobImageRole, state: JobImageState }> } | null } | null };

export type PostReextractionPreviewQueryVariables = Exact<{
  id: string | number;
}>;


export type PostReextractionPreviewQuery = { postReextractionPreview: { status: ExtractionJobState, errorCode: ExtractionErrorCode | null, errorMessage: string | null, preview: { applicable: boolean, groupingReason: PostGroupingReason | null, postStored: boolean, rescraped: boolean, imagesAvailable: number, imagesSent: number, applied: { groupingReason: PostGroupingReason | null, queuedForReview: number, skippedDeleted: number, reused: Array<{ slug: string, eventName: string, ordinal: number }>, created: Array<{ slug: string, eventName: string, ordinal: number }>, linkedToExisting: Array<{ slug: string, eventName: string }>, orphans: Array<{ slug: string, eventName: string }> } | null, events: Array<{ extractionOrdinal: number, eventName: string, alreadyRepresentedBySlug: string | null, isStub: boolean, highlight: string | null, highlightItems: Array<string> | null, links: Array<{ url: string, label: string | null }>, registrationOptions: Array<{ type: RegistrationOptionType, label: string | null, destinationHost: string | null, maskedPhone: string | null, lowConfidence: boolean }>, schedules: Array<{ title: string | null, startDate: string | null, endDate: string | null, isMain: boolean, isDisplay: boolean | null }>, dedup: { tier: ReextractionDedupTier, score: number | null, candidateSlug: string | null, candidateName: string | null } }> } | null } };

export type ApplyReextractionSummaryFieldsFragment = { groupingReason: PostGroupingReason | null, queuedForReview: number, skippedDeleted: number, reused: Array<{ slug: string, eventName: string, ordinal: number }>, created: Array<{ slug: string, eventName: string, ordinal: number }>, linkedToExisting: Array<{ slug: string, eventName: string }>, orphans: Array<{ slug: string, eventName: string }> };

export type ApplyPostReextractionMutationVariables = Exact<{
  jobId: string | number;
}>;


export type ApplyPostReextractionMutation = { applyPostReextraction: { errorCode: ExtractionErrorCode | null, errorMessage: string | null, summary: { groupingReason: PostGroupingReason | null, queuedForReview: number, skippedDeleted: number, reused: Array<{ slug: string, eventName: string, ordinal: number }>, created: Array<{ slug: string, eventName: string, ordinal: number }>, linkedToExisting: Array<{ slug: string, eventName: string }>, orphans: Array<{ slug: string, eventName: string }> } | null } };

export type CreateApiKeyMutationVariables = Exact<{
  input: CreateApiKeyInput;
}>;


export type CreateApiKeyMutation = { createApiKey: { id: string, provider: string, maskedKey: string, isValid: boolean, createdAt: string, updatedAt: string } };

export type SubscribeToAccountMutationVariables = Exact<{
  input: SubscribeToAccountInput;
}>;


export type SubscribeToAccountMutation = { subscribeToAccount: { alreadySubscribed: boolean, subscription: { id: string, accountId: string, isNewlyAdded: boolean, createdAt: string } } };

export type GetMyApiKeysQueryVariables = Exact<{ [key: string]: never; }>;


export type GetMyApiKeysQuery = { myApiKeys: Array<{ id: string, provider: string, maskedKey: string, isValid: boolean, createdAt: string, updatedAt: string }> };

export type MarkSubscriptionViewedMutationVariables = Exact<{
  subscriptionId: string | number;
}>;


export type MarkSubscriptionViewedMutation = { markSubscriptionViewed: { id: string, isNewlyAdded: boolean } };

export type SelectPostsForExtractionMutationVariables = Exact<{
  postIds: Array<string | number> | string | number;
}>;


export type SelectPostsForExtractionMutation = { selectPostsForExtraction: Array<{ id: string, isExtracted: boolean }> };

export type GetPostsByAccountQueryVariables = Exact<{
  accountId: string | number;
  cursor?: string | null | undefined;
  limit?: number | null | undefined;
  onlyUnextracted?: boolean | null | undefined;
  statuses?: Array<PostExtractionStatus> | PostExtractionStatus | null | undefined;
}>;


export type GetPostsByAccountQuery = { postsByAccount: { nextCursor: string | null, hasMore: boolean, items: Array<{ id: string, accountId: string, content: string | null, imageUrl: string | null, postUrl: string, originalPostUrl: string | null, isExtracted: boolean, extractionStatus: PostExtractionStatus, extractionFailureReason: string | null, extractionNextAttemptAt: string | null, publishedAt: string }> } };

export type GetMyExtractionQuotaQueryVariables = Exact<{ [key: string]: never; }>;


export type GetMyExtractionQuotaQuery = { myExtractionQuota: { limit: number, used: number, remaining: number } };

export type MyReportsQueryVariables = Exact<{ [key: string]: never; }>;


export type MyReportsQuery = { myReports: Array<{ id: string, reason: ReportReason, status: ReportStatus, createdAt: string, event: { id: string, slug: string, eventName: string, imageUrl: string | null } }> };

export type GetScoutEventIdsQueryVariables = Exact<{
  limit?: number | null | undefined;
  query?: EventQueryConditionInput | null | undefined;
  timezone?: string | null | undefined;
}>;


export type GetScoutEventIdsQuery = { events: { hasMore: boolean, catalogueVersion: string | null, items: Array<{ id: string }> } };

export type GetScoutEventsQueryVariables = Exact<{
  limit?: number | null | undefined;
  query?: EventQueryConditionInput | null | undefined;
  timezone?: string | null | undefined;
}>;


export type GetScoutEventsQuery = { events: { hasMore: boolean, catalogueVersion: string | null, items: Array<{ id: string, eventName: string, slug: string, isFavorited: boolean, favoriteCount: number, imageUrl: string | null, durableImageUrl: string | null, durableThumbnailUrl: string | null, location: string | null, locationKeywords: Array<string> | null, types: Array<EventType> | null, categories: Array<EventCategory> | null, highlight: string | null, schedules: Array<{ stage: ScheduleStage, isDisplay: boolean, displayStartDate: string | null, displayEndDate: string | null, displayIsDummy: boolean, datePrecision: DatePrecision, id: string, isMainSchedule: boolean, eventStartDate: string, eventStartTime: string | null, eventEndDate: string | null, eventEndTime: string | null, ticketPrice: string | null, timezone: string | null, timezoneStatus: ScheduleTimezoneStatus | null, applicableDaysOfWeek: Array<DayOfWeek> | null, locationDetails: { coordinates: { lat: number, lng: number } } | null }> }> } };

export type ScoutFilterFieldsFragment = { id: string, position: number, types: Array<EventType>, categories: Array<EventCategory>, keyword: string | null, time: ScoutTimeWindow | null, notificationRequested: boolean, createdAt: string, updatedAt: string, location: { kind: ScoutLocationKind, radiusMeters: number, locationPreferenceId: string | null, label: string | null, coordinates: { lat: number, lng: number } | null } | null };

export type GetMyScoutFiltersQueryVariables = Exact<{ [key: string]: never; }>;


export type GetMyScoutFiltersQuery = { myScoutFilters: { limit: number | null, items: Array<{ id: string, position: number, types: Array<EventType>, categories: Array<EventCategory>, keyword: string | null, time: ScoutTimeWindow | null, notificationRequested: boolean, createdAt: string, updatedAt: string, location: { kind: ScoutLocationKind, radiusMeters: number, locationPreferenceId: string | null, label: string | null, coordinates: { lat: number, lng: number } | null } | null }> } };

export type CreateScoutFilterMutationVariables = Exact<{
  input: ScoutFilterInput;
}>;


export type CreateScoutFilterMutation = { createScoutFilter: { id: string, position: number, types: Array<EventType>, categories: Array<EventCategory>, keyword: string | null, time: ScoutTimeWindow | null, notificationRequested: boolean, createdAt: string, updatedAt: string, location: { kind: ScoutLocationKind, radiusMeters: number, locationPreferenceId: string | null, label: string | null, coordinates: { lat: number, lng: number } | null } | null } };

export type UpdateScoutFilterMutationVariables = Exact<{
  id: string | number;
  input: ScoutFilterInput;
}>;


export type UpdateScoutFilterMutation = { updateScoutFilter: { id: string, position: number, types: Array<EventType>, categories: Array<EventCategory>, keyword: string | null, time: ScoutTimeWindow | null, notificationRequested: boolean, createdAt: string, updatedAt: string, location: { kind: ScoutLocationKind, radiusMeters: number, locationPreferenceId: string | null, label: string | null, coordinates: { lat: number, lng: number } | null } | null } };

export type DeleteScoutFilterMutationVariables = Exact<{
  id: string | number;
  action: SoftDeleteAction;
}>;


export type DeleteScoutFilterMutation = { deleteScoutFilter: { interestChange: FeatureInterestChange, filter: { id: string, position: number, types: Array<EventType>, categories: Array<EventCategory>, keyword: string | null, time: ScoutTimeWindow | null, notificationRequested: boolean, createdAt: string, updatedAt: string, location: { kind: ScoutLocationKind, radiusMeters: number, locationPreferenceId: string | null, label: string | null, coordinates: { lat: number, lng: number } | null } | null } } };

export type SetScoutFilterNotificationMutationVariables = Exact<{
  id: string | number;
  requested: boolean;
}>;


export type SetScoutFilterNotificationMutation = { setScoutFilterNotification: { interestChange: FeatureInterestChange, filter: { id: string, position: number, types: Array<EventType>, categories: Array<EventCategory>, keyword: string | null, time: ScoutTimeWindow | null, notificationRequested: boolean, createdAt: string, updatedAt: string, location: { kind: ScoutLocationKind, radiusMeters: number, locationPreferenceId: string | null, label: string | null, coordinates: { lat: number, lng: number } | null } | null } } };

export type DeleteApiKeyMutationVariables = Exact<{
  id: string | number;
  action: SoftDeleteAction;
}>;


export type DeleteApiKeyMutation = { deleteApiKey: { id: string, provider: string, maskedKey: string, isValid: boolean, createdAt: string, updatedAt: string } };

export type UpdateUserSettingsMutationVariables = Exact<{
  input: UpdateUserSettingsInput;
}>;


export type UpdateUserSettingsMutation = { updateUserSettings: { id: string, hidePastEventsAfterDays: number, pushNotificationsEnabled: boolean, keepViewHistory: boolean, personalizationEnabled: boolean, updatedAt: string } };

export type RegisterFcmTokenMutationVariables = Exact<{
  token: string;
}>;


export type RegisterFcmTokenMutation = { registerFcmToken: boolean };

export type GetMySettingsQueryVariables = Exact<{ [key: string]: never; }>;


export type GetMySettingsQuery = { mySettings: { id: string, hidePastEventsAfterDays: number, pushNotificationsEnabled: boolean, keepViewHistory: boolean, personalizationEnabled: boolean, personalizationAvailable: boolean, createdAt: string, updatedAt: string } };

export type ResetPersonalizationMutationVariables = Exact<{ [key: string]: never; }>;


export type ResetPersonalizationMutation = { resetPersonalization: boolean };

export type RemoveSubscriptionMutationVariables = Exact<{
  id: string | number;
  action: SoftDeleteAction;
}>;


export type RemoveSubscriptionMutation = { removeSubscription: { id: string } };

export type SetAccountDefaultLocationMutationVariables = Exact<{
  accountId: string | number;
  input: SetAccountDefaultLocationInput;
  asModeratorCorrection?: boolean | null | undefined;
}>;


export type SetAccountDefaultLocationMutation = { setAccountDefaultLocation: { id: string, defaultLocation: { formattedAddress: string | null, placeName: string | null, confidence: number | null, matchType: string | null, coordinates: { lat: number, lng: number } } | null } };

export type EditAccountDefaultLocationMutationVariables = Exact<{
  accountId: string | number;
  input: SetAccountDefaultLocationInput;
  asModeratorCorrection?: boolean | null | undefined;
}>;


export type EditAccountDefaultLocationMutation = { editAccountDefaultLocation: { id: string, hasPendingDefaultLocationReview: boolean, defaultLocation: { formattedAddress: string | null, placeName: string | null, confidence: number | null, matchType: string | null, coordinates: { lat: number, lng: number } } | null } };

export type TriggerAccountScrapeMutationVariables = Exact<{
  accountId: string | number;
}>;


export type TriggerAccountScrapeMutation = { triggerAccountScrape: { triggered: boolean, isInitialScrape: boolean } };

export type GetMySubscriptionsQueryVariables = Exact<{ [key: string]: never; }>;


export type GetMySubscriptionsQuery = { mySubscriptions: Array<{ id: string, accountId: string, isNewlyAdded: boolean, isInactive: boolean, activityState: SubscriptionActivityState, latestPostAt: string | null, createdAt: string, pendingExtractionCount: number, account: { id: string, accountId: string, platform: string, displayName: string, username: string, profileImageUrl: string | null, isScrapeInProgress: boolean, lastScrapedAt: string | null, accountType: string | null, accountTypeStatus: string | null, hasPendingDefaultLocationReview: boolean, defaultLocation: { formattedAddress: string | null, placeName: string | null, coordinates: { lat: number, lng: number } } | null } }> };

export type ReportSystemErrorMutationVariables = Exact<{
  input: ReportSystemErrorInput;
}>;


export type ReportSystemErrorMutation = { reportSystemError: boolean };

export type CastVoteMutationVariables = Exact<{
  input: CastVoteInput;
}>;


export type CastVoteMutation = { castVote: { id: string, userId: string, accountId: string, createdAt: string, deletedAt: string | null } };

export type WithdrawVoteMutationVariables = Exact<{
  id: string | number;
  action: SoftDeleteAction;
}>;


export type WithdrawVoteMutation = { withdrawVote: { id: string, deletedAt: string | null } };

export type RankedVoteAccountsQueryVariables = Exact<{
  nearMe?: boolean | null | undefined;
  locationPreferenceId?: string | number | null | undefined;
}>;


export type RankedVoteAccountsQuery = { rankedVoteAccounts: Array<{ voteCount: number, userVoteId: string | null, profile: { id: string, platform: string, accountId: string, username: string, displayName: string, profileImageUrl: string | null, description: string | null } }> };

export type VoteRegionBreakdownQueryVariables = Exact<{
  accountId: string | number;
}>;


export type VoteRegionBreakdownQuery = { voteRegionBreakdown: Array<{ label: string, voterCount: number }> };

export type VotedAccountSuggestionsQueryVariables = Exact<{
  query?: string | null | undefined;
}>;


export type VotedAccountSuggestionsQuery = { votedAccountSuggestions: Array<{ voteCount: number, userVoteId: string | null, profile: { id: string, platform: string, accountId: string, username: string, displayName: string, profileImageUrl: string | null, description: string | null } }> };

export type RegisterEmbedDomainMutationVariables = Exact<{
  widgetId: string | number;
  pattern: string;
}>;


export type RegisterEmbedDomainMutation = { registerEmbedDomain: { id: string, widgetId: string, pattern: string, createdAt: string } };

export type DeregisterEmbedDomainMutationVariables = Exact<{
  id: string | number;
  action: SoftDeleteAction;
}>;


export type DeregisterEmbedDomainMutation = { deregisterEmbedDomain: { id: string, deletedAt: string | null } };

export type EmbedDomainsForWidgetQueryVariables = Exact<{
  widgetId: string | number;
}>;


export type EmbedDomainsForWidgetQuery = { embedDomainsForWidget: Array<{ id: string, widgetId: string, pattern: string, createdAt: string }> };

export type CreateWidgetMutationVariables = Exact<{
  input: CreateWidgetInput;
}>;


export type CreateWidgetMutation = { createWidget: { id: string, ownerUserId: string, displayMode: WidgetDisplayMode, theme: WidgetTheme, createdAt: string, filters: { accountId: string | null, types: Array<EventType> | null, categories: Array<EventCategory> | null, keyword: string | null, dayOfWeek: Array<DayOfWeek> | null, venueType: string | null, isFree: boolean | null, temporalFilter: TemporalFilter | null, dateRange: { anchor: DateAnchor, offsetAmount: number, offsetUnit: DateOffsetUnit, spanAmount: number | null, spanUnit: DateOffsetUnit | null } | null, location: { radiusMeters: number | null, adminArea: string | null, coordinates: { lat: number, lng: number } | null } | null } | null } };

export type UpdateWidgetMutationVariables = Exact<{
  id: string | number;
  input: UpdateWidgetInput;
}>;


export type UpdateWidgetMutation = { updateWidget: { id: string, ownerUserId: string, displayMode: WidgetDisplayMode, theme: WidgetTheme, createdAt: string, filters: { accountId: string | null, types: Array<EventType> | null, categories: Array<EventCategory> | null, keyword: string | null, dayOfWeek: Array<DayOfWeek> | null, venueType: string | null, isFree: boolean | null, temporalFilter: TemporalFilter | null, dateRange: { anchor: DateAnchor, offsetAmount: number, offsetUnit: DateOffsetUnit, spanAmount: number | null, spanUnit: DateOffsetUnit | null } | null, location: { radiusMeters: number | null, adminArea: string | null, coordinates: { lat: number, lng: number } | null } | null } | null } };

export type DeleteWidgetMutationVariables = Exact<{
  id: string | number;
  action: SoftDeleteAction;
}>;


export type DeleteWidgetMutation = { deleteWidget: { id: string, deletedAt: string | null } };

export type MyWidgetsQueryVariables = Exact<{ [key: string]: never; }>;


export type MyWidgetsQuery = { myWidgets: Array<{ id: string, ownerUserId: string, displayMode: WidgetDisplayMode, theme: WidgetTheme, createdAt: string, filters: { accountId: string | null, types: Array<EventType> | null, categories: Array<EventCategory> | null, keyword: string | null, dayOfWeek: Array<DayOfWeek> | null, venueType: string | null, isFree: boolean | null, temporalFilter: TemporalFilter | null, dateRange: { anchor: DateAnchor, offsetAmount: number, offsetUnit: DateOffsetUnit, spanAmount: number | null, spanUnit: DateOffsetUnit | null } | null, location: { radiusMeters: number | null, adminArea: string | null, coordinates: { lat: number, lng: number } | null } | null } | null }> };

export type WidgetByIdQueryVariables = Exact<{
  id: string | number;
}>;


export type WidgetByIdQuery = { widgetById: { id: string, displayMode: WidgetDisplayMode, theme: WidgetTheme, createdAt: string, filters: { accountId: string | null, types: Array<EventType> | null, categories: Array<EventCategory> | null, keyword: string | null, dayOfWeek: Array<DayOfWeek> | null, venueType: string | null, isFree: boolean | null, temporalFilter: TemporalFilter | null, dateRange: { anchor: DateAnchor, offsetAmount: number, offsetUnit: DateOffsetUnit, spanAmount: number | null, spanUnit: DateOffsetUnit | null } | null, location: { radiusMeters: number | null, adminArea: string | null, coordinates: { lat: number, lng: number } | null } | null } | null } | null };


export class TypedDocumentString<TResult, TVariables>
  extends String
  implements DocumentTypeDecoration<TResult, TVariables>
{
  __apiType?: NonNullable<DocumentTypeDecoration<TResult, TVariables>['__apiType']>;
  private value: string;
  public __meta__?: Record<string, any> | undefined;

  constructor(value: string, __meta__?: Record<string, any> | undefined) {
    super(value);
    this.value = value;
    this.__meta__ = __meta__;
  }

  override toString(): string & DocumentTypeDecoration<TResult, TVariables> {
    return this.value;
  }
}
export const DiscoveryInfoFieldsFragmentDoc = new TypedDocumentString(`
    fragment DiscoveryInfoFields on DiscoveryInfo {
  ids
  generatedAt
  stale
  source
}
    `, {"fragmentName":"DiscoveryInfoFields"});
export const JobProgressFieldsFragmentDoc = new TypedDocumentString(`
    fragment JobProgressFields on Job {
  id
  type
  trigger
  status
  isCancelled
  reasonCode
  reasonRetryAfter
  reasonQueueMaxWaitMinutes
  createdAt
  startedAt
  finishedAt
  deadlineAt
  completedAfterDeadline
  subject {
    kind
    accountId
    platform
    username
    displayName
    profileImageUrl
    postCount
    postCode
    postId
  }
  steps {
    key
    state
    done
    total
  }
  queue {
    position
    maxConcurrent
    expiresAt
  }
  waiting {
    waitingFor
    resumeAt
    done
    total
  }
  outcome {
    kind
    eventCount
    postCount
    previewApplyUntil
    previewApplied
  }
  canRetry
  retryNotBefore
}
    `, {"fragmentName":"JobProgressFields"});
export const JobListFieldsFragmentDoc = new TypedDocumentString(`
    fragment JobListFields on Job {
  ...JobProgressFields
  owner {
    displayName
  }
}
    fragment JobProgressFields on Job {
  id
  type
  trigger
  status
  isCancelled
  reasonCode
  reasonRetryAfter
  reasonQueueMaxWaitMinutes
  createdAt
  startedAt
  finishedAt
  deadlineAt
  completedAfterDeadline
  subject {
    kind
    accountId
    platform
    username
    displayName
    profileImageUrl
    postCount
    postCode
    postId
  }
  steps {
    key
    state
    done
    total
  }
  queue {
    position
    maxConcurrent
    expiresAt
  }
  waiting {
    waitingFor
    resumeAt
    done
    total
  }
  outcome {
    kind
    eventCount
    postCount
    previewApplyUntil
    previewApplied
  }
  canRetry
  retryNotBefore
}`, {"fragmentName":"JobListFields"});
export const ApplyReextractionSummaryFieldsFragmentDoc = new TypedDocumentString(`
    fragment ApplyReextractionSummaryFields on ApplyReextractionSummary {
  groupingReason
  reused {
    slug
    eventName
    ordinal
  }
  created {
    slug
    eventName
    ordinal
  }
  linkedToExisting {
    slug
    eventName
  }
  queuedForReview
  skippedDeleted
  orphans {
    slug
    eventName
  }
}
    `, {"fragmentName":"ApplyReextractionSummaryFields"});
export const ScoutFilterFieldsFragmentDoc = new TypedDocumentString(`
    fragment ScoutFilterFields on ScoutFilter {
  id
  position
  types
  categories
  keyword
  time
  location {
    kind
    radiusMeters
    locationPreferenceId
    label
    coordinates {
      lat
      lng
    }
  }
  notificationRequested
  createdAt
  updatedAt
}
    `, {"fragmentName":"ScoutFilterFields"});
export const QueryActorRunsDocument = new TypedDocumentString(`
    query queryActorRuns($filters: ActorRunFilters, $first: Int, $after: String) {
  queryActorRuns(filters: $filters, first: $first, after: $after) {
    edges {
      node {
        id
        vendor
        triggerMode
        profileId
        runId
        status
        rawInput
        rawOutput
        itemCount
        errorMessage
        startedAt
        completedAt
      }
      cursor
    }
    pageInfo {
      hasNextPage
      endCursor
    }
    totalCount
  }
}
    `);

export const useQueryActorRunsQuery = <
      TData = QueryActorRunsQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: QueryActorRunsQueryVariables,
      options?: Omit<UseQueryOptions<QueryActorRunsQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<QueryActorRunsQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<QueryActorRunsQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['queryActorRuns'] : ['queryActorRuns', variables],
    queryFn: fetcher<QueryActorRunsQuery, QueryActorRunsQueryVariables>(client, QueryActorRunsDocument, variables, headers),
    ...options
  }
    )};

export const ReplayActorRunDocument = new TypedDocumentString(`
    mutation replayActorRun($actorRunId: ID!) {
  replayActorRun(actorRunId: $actorRunId) {
    success
    postsPersisted
    message
  }
}
    `);

export const useReplayActorRunMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<ReplayActorRunMutation, TError, ReplayActorRunMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<ReplayActorRunMutation, TError, ReplayActorRunMutationVariables, TContext>(
      {
    mutationKey: ['replayActorRun'],
    mutationFn: (variables?: ReplayActorRunMutationVariables) => fetcher<ReplayActorRunMutation, ReplayActorRunMutationVariables>(client, ReplayActorRunDocument, variables, headers)(),
    ...options
  }
    )};

export const QuerySuggestedEventMatchesDocument = new TypedDocumentString(`
    query QuerySuggestedEventMatches($first: Int, $after: String) {
  suggestedEventMatches(first: $first, after: $after) {
    edges {
      node {
        id
        score
        status
        event {
          id
          slug
          eventName
          location
          locationKeywords
          imageUrl
          durableImageUrl
          schedules {
            id
            isMainSchedule
            eventStartDate
            eventEndDate
            eventStartTime
            eventEndTime
            timezone
          }
        }
        candidateEvent {
          id
          slug
          eventName
          location
          locationKeywords
          imageUrl
          durableImageUrl
          schedules {
            id
            isMainSchedule
            eventStartDate
            eventEndDate
            eventStartTime
            eventEndTime
            timezone
          }
        }
      }
      cursor
    }
    pageInfo {
      hasNextPage
      endCursor
    }
  }
}
    `);

export const useQuerySuggestedEventMatchesQuery = <
      TData = QuerySuggestedEventMatchesQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: QuerySuggestedEventMatchesQueryVariables,
      options?: Omit<UseQueryOptions<QuerySuggestedEventMatchesQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<QuerySuggestedEventMatchesQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<QuerySuggestedEventMatchesQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['QuerySuggestedEventMatches'] : ['QuerySuggestedEventMatches', variables],
    queryFn: fetcher<QuerySuggestedEventMatchesQuery, QuerySuggestedEventMatchesQueryVariables>(client, QuerySuggestedEventMatchesDocument, variables, headers),
    ...options
  }
    )};

export const ResolveSuggestedEventMatchDocument = new TypedDocumentString(`
    mutation ResolveSuggestedEventMatch($id: ID!, $action: SuggestedEventMatchAction!, $clues: [String!], $note: String) {
  resolveSuggestedEventMatch(id: $id, action: $action, clues: $clues, note: $note) {
    mergeId
    suggestion {
      id
      status
    }
  }
}
    `);

export const useResolveSuggestedEventMatchMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<ResolveSuggestedEventMatchMutation, TError, ResolveSuggestedEventMatchMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<ResolveSuggestedEventMatchMutation, TError, ResolveSuggestedEventMatchMutationVariables, TContext>(
      {
    mutationKey: ['ResolveSuggestedEventMatch'],
    mutationFn: (variables?: ResolveSuggestedEventMatchMutationVariables) => fetcher<ResolveSuggestedEventMatchMutation, ResolveSuggestedEventMatchMutationVariables>(client, ResolveSuggestedEventMatchDocument, variables, headers)(),
    ...options
  }
    )};

export const UndoEventMergeDocument = new TypedDocumentString(`
    mutation UndoEventMerge($mergeId: ID!) {
  undoEventMerge(mergeId: $mergeId) {
    id
  }
}
    `);

export const useUndoEventMergeMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<UndoEventMergeMutation, TError, UndoEventMergeMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<UndoEventMergeMutation, TError, UndoEventMergeMutationVariables, TContext>(
      {
    mutationKey: ['UndoEventMerge'],
    mutationFn: (variables?: UndoEventMergeMutationVariables) => fetcher<UndoEventMergeMutation, UndoEventMergeMutationVariables>(client, UndoEventMergeDocument, variables, headers)(),
    ...options
  }
    )};

export const ModeratorEventGroupsDocument = new TypedDocumentString(`
    query ModeratorEventGroups($first: Int, $after: String) {
  moderatorEventGroups(first: $first, after: $after) {
    edges {
      node {
        id
        name
        kind
        source
        status
        needsReview
        memberCount
        windowStartDate
        windowEndDate
      }
      cursor
    }
    pageInfo {
      hasNextPage
      endCursor
    }
  }
}
    `);

export const useModeratorEventGroupsQuery = <
      TData = ModeratorEventGroupsQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: ModeratorEventGroupsQueryVariables,
      options?: Omit<UseQueryOptions<ModeratorEventGroupsQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<ModeratorEventGroupsQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<ModeratorEventGroupsQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['ModeratorEventGroups'] : ['ModeratorEventGroups', variables],
    queryFn: fetcher<ModeratorEventGroupsQuery, ModeratorEventGroupsQueryVariables>(client, ModeratorEventGroupsDocument, variables, headers),
    ...options
  }
    )};

export const ModeratorEventGroupDocument = new TypedDocumentString(`
    query ModeratorEventGroup($id: ID!) {
  moderatorEventGroup(id: $id) {
    id
    name
    kind
    source
    status
    needsReview
    memberCount
    windowStartDate
    windowEndDate
    anchorEvent {
      id
      slug
      eventName
    }
    members {
      id
      slug
      eventName
      location
      schedules {
        id
        isMainSchedule
        eventStartDate
        eventEndDate
      }
    }
  }
}
    `);

export const useModeratorEventGroupQuery = <
      TData = ModeratorEventGroupQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables: ModeratorEventGroupQueryVariables,
      options?: Omit<UseQueryOptions<ModeratorEventGroupQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<ModeratorEventGroupQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<ModeratorEventGroupQuery, TError, TData>(
      {
    queryKey: ['ModeratorEventGroup', variables],
    queryFn: fetcher<ModeratorEventGroupQuery, ModeratorEventGroupQueryVariables>(client, ModeratorEventGroupDocument, variables, headers),
    ...options
  }
    )};

export const DetachEventFromGroupDocument = new TypedDocumentString(`
    mutation DetachEventFromGroup($eventId: ID!) {
  detachEventFromGroup(eventId: $eventId) {
    id
    status
    memberCount
  }
}
    `);

export const useDetachEventFromGroupMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<DetachEventFromGroupMutation, TError, DetachEventFromGroupMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<DetachEventFromGroupMutation, TError, DetachEventFromGroupMutationVariables, TContext>(
      {
    mutationKey: ['DetachEventFromGroup'],
    mutationFn: (variables?: DetachEventFromGroupMutationVariables) => fetcher<DetachEventFromGroupMutation, DetachEventFromGroupMutationVariables>(client, DetachEventFromGroupDocument, variables, headers)(),
    ...options
  }
    )};

export const RenameEventGroupDocument = new TypedDocumentString(`
    mutation RenameEventGroup($id: ID!, $name: String!) {
  renameEventGroup(id: $id, name: $name) {
    id
    name
  }
}
    `);

export const useRenameEventGroupMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<RenameEventGroupMutation, TError, RenameEventGroupMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<RenameEventGroupMutation, TError, RenameEventGroupMutationVariables, TContext>(
      {
    mutationKey: ['RenameEventGroup'],
    mutationFn: (variables?: RenameEventGroupMutationVariables) => fetcher<RenameEventGroupMutation, RenameEventGroupMutationVariables>(client, RenameEventGroupDocument, variables, headers)(),
    ...options
  }
    )};

export const ChangeEventGroupKindDocument = new TypedDocumentString(`
    mutation ChangeEventGroupKind($id: ID!, $kind: EventGroupKind!) {
  changeEventGroupKind(id: $id, kind: $kind) {
    id
    kind
  }
}
    `);

export const useChangeEventGroupKindMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<ChangeEventGroupKindMutation, TError, ChangeEventGroupKindMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<ChangeEventGroupKindMutation, TError, ChangeEventGroupKindMutationVariables, TContext>(
      {
    mutationKey: ['ChangeEventGroupKind'],
    mutationFn: (variables?: ChangeEventGroupKindMutationVariables) => fetcher<ChangeEventGroupKindMutation, ChangeEventGroupKindMutationVariables>(client, ChangeEventGroupKindDocument, variables, headers)(),
    ...options
  }
    )};

export const DissolveEventGroupDocument = new TypedDocumentString(`
    mutation DissolveEventGroup($id: ID!) {
  dissolveEventGroup(id: $id) {
    id
    status
    memberCount
  }
}
    `);

export const useDissolveEventGroupMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<DissolveEventGroupMutation, TError, DissolveEventGroupMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<DissolveEventGroupMutation, TError, DissolveEventGroupMutationVariables, TContext>(
      {
    mutationKey: ['DissolveEventGroup'],
    mutationFn: (variables?: DissolveEventGroupMutationVariables) => fetcher<DissolveEventGroupMutation, DissolveEventGroupMutationVariables>(client, DissolveEventGroupDocument, variables, headers)(),
    ...options
  }
    )};

export const MarkEventGroupReviewedDocument = new TypedDocumentString(`
    mutation MarkEventGroupReviewed($id: ID!) {
  markEventGroupReviewed(id: $id) {
    id
    needsReview
  }
}
    `);

export const useMarkEventGroupReviewedMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<MarkEventGroupReviewedMutation, TError, MarkEventGroupReviewedMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<MarkEventGroupReviewedMutation, TError, MarkEventGroupReviewedMutationVariables, TContext>(
      {
    mutationKey: ['MarkEventGroupReviewed'],
    mutationFn: (variables?: MarkEventGroupReviewedMutationVariables) => fetcher<MarkEventGroupReviewedMutation, MarkEventGroupReviewedMutationVariables>(client, MarkEventGroupReviewedDocument, variables, headers)(),
    ...options
  }
    )};

export const OutboundLinkBlocksDocument = new TypedDocumentString(`
    query OutboundLinkBlocks($includeDeleted: Boolean) {
  outboundLinkBlocks(includeDeleted: $includeDeleted) {
    id
    kind
    host
    targetId
    reason
    createdByUserId
    createdAt
    deletedAt
  }
}
    `);

export const useOutboundLinkBlocksQuery = <
      TData = OutboundLinkBlocksQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: OutboundLinkBlocksQueryVariables,
      options?: Omit<UseQueryOptions<OutboundLinkBlocksQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<OutboundLinkBlocksQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<OutboundLinkBlocksQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['OutboundLinkBlocks'] : ['OutboundLinkBlocks', variables],
    queryFn: fetcher<OutboundLinkBlocksQuery, OutboundLinkBlocksQueryVariables>(client, OutboundLinkBlocksDocument, variables, headers),
    ...options
  }
    )};

export const AddOutboundLinkBlockDocument = new TypedDocumentString(`
    mutation AddOutboundLinkBlock($input: AddOutboundLinkBlockInput!) {
  addOutboundLinkBlock(input: $input) {
    id
    kind
    host
    targetId
    reason
    createdByUserId
    createdAt
    deletedAt
  }
}
    `);

export const useAddOutboundLinkBlockMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<AddOutboundLinkBlockMutation, TError, AddOutboundLinkBlockMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<AddOutboundLinkBlockMutation, TError, AddOutboundLinkBlockMutationVariables, TContext>(
      {
    mutationKey: ['AddOutboundLinkBlock'],
    mutationFn: (variables?: AddOutboundLinkBlockMutationVariables) => fetcher<AddOutboundLinkBlockMutation, AddOutboundLinkBlockMutationVariables>(client, AddOutboundLinkBlockDocument, variables, headers)(),
    ...options
  }
    )};

export const DeleteOutboundLinkBlockDocument = new TypedDocumentString(`
    mutation DeleteOutboundLinkBlock($id: ID!, $action: SoftDeleteAction!) {
  deleteOutboundLinkBlock(id: $id, action: $action) {
    id
    kind
    host
    targetId
    reason
    createdByUserId
    createdAt
    deletedAt
  }
}
    `);

export const useDeleteOutboundLinkBlockMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<DeleteOutboundLinkBlockMutation, TError, DeleteOutboundLinkBlockMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<DeleteOutboundLinkBlockMutation, TError, DeleteOutboundLinkBlockMutationVariables, TContext>(
      {
    mutationKey: ['DeleteOutboundLinkBlock'],
    mutationFn: (variables?: DeleteOutboundLinkBlockMutationVariables) => fetcher<DeleteOutboundLinkBlockMutation, DeleteOutboundLinkBlockMutationVariables>(client, DeleteOutboundLinkBlockDocument, variables, headers)(),
    ...options
  }
    )};

export const QueryModeratorAccountProfilesDocument = new TypedDocumentString(`
    query QueryModeratorAccountProfiles($filters: ModeratorAccountProfileFilters, $first: Int, $after: String) {
  queryModeratorAccountProfiles(filters: $filters, first: $first, after: $after) {
    edges {
      node {
        id
        accountId
        platform
        displayName
        username
        isImageStorageOptedIn
        defaultLocation {
          formattedAddress
          placeName
        }
        hasPendingDefaultLocationReview
      }
      cursor
    }
    pageInfo {
      hasNextPage
      endCursor
    }
    totalCount
  }
}
    `);

export const useQueryModeratorAccountProfilesQuery = <
      TData = QueryModeratorAccountProfilesQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: QueryModeratorAccountProfilesQueryVariables,
      options?: Omit<UseQueryOptions<QueryModeratorAccountProfilesQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<QueryModeratorAccountProfilesQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<QueryModeratorAccountProfilesQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['QueryModeratorAccountProfiles'] : ['QueryModeratorAccountProfiles', variables],
    queryFn: fetcher<QueryModeratorAccountProfilesQuery, QueryModeratorAccountProfilesQueryVariables>(client, QueryModeratorAccountProfilesDocument, variables, headers),
    ...options
  }
    )};

export const SetImageStorageOptInDocument = new TypedDocumentString(`
    mutation SetImageStorageOptIn($accountId: ID!, $optedIn: Boolean!) {
  setImageStorageOptIn(accountId: $accountId, optedIn: $optedIn) {
    id
    accountId
    isImageStorageOptedIn
    imageStorageOptInSource
  }
}
    `);

export const useSetImageStorageOptInMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<SetImageStorageOptInMutation, TError, SetImageStorageOptInMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<SetImageStorageOptInMutation, TError, SetImageStorageOptInMutationVariables, TContext>(
      {
    mutationKey: ['SetImageStorageOptIn'],
    mutationFn: (variables?: SetImageStorageOptInMutationVariables) => fetcher<SetImageStorageOptInMutation, SetImageStorageOptInMutationVariables>(client, SetImageStorageOptInDocument, variables, headers)(),
    ...options
  }
    )};

export const ClearAccountDefaultLocationDocument = new TypedDocumentString(`
    mutation ClearAccountDefaultLocation($accountId: ID!) {
  clearAccountDefaultLocation(accountId: $accountId) {
    id
    accountId
    defaultLocation {
      formattedAddress
      placeName
    }
  }
}
    `);

export const useClearAccountDefaultLocationMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<ClearAccountDefaultLocationMutation, TError, ClearAccountDefaultLocationMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<ClearAccountDefaultLocationMutation, TError, ClearAccountDefaultLocationMutationVariables, TContext>(
      {
    mutationKey: ['ClearAccountDefaultLocation'],
    mutationFn: (variables?: ClearAccountDefaultLocationMutationVariables) => fetcher<ClearAccountDefaultLocationMutation, ClearAccountDefaultLocationMutationVariables>(client, ClearAccountDefaultLocationDocument, variables, headers)(),
    ...options
  }
    )};

export const ModeratorPendingItemCountDocument = new TypedDocumentString(`
    query moderatorPendingItemCount {
  moderatorPendingItemCount
}
    `);

export const useModeratorPendingItemCountQuery = <
      TData = ModeratorPendingItemCountQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: ModeratorPendingItemCountQueryVariables,
      options?: Omit<UseQueryOptions<ModeratorPendingItemCountQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<ModeratorPendingItemCountQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<ModeratorPendingItemCountQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['moderatorPendingItemCount'] : ['moderatorPendingItemCount', variables],
    queryFn: fetcher<ModeratorPendingItemCountQuery, ModeratorPendingItemCountQueryVariables>(client, ModeratorPendingItemCountDocument, variables, headers),
    ...options
  }
    )};

export const GetSocialMediaAccountProfileByUsernameDocument = new TypedDocumentString(`
    query getSocialMediaAccountProfileByUsername($platform: String!, $username: String!) {
  socialMediaAccountProfileByUsername(platform: $platform, username: $username) {
    id
    accountId
    platform
    displayName
    username
    profileImageUrl
    description
  }
}
    `);

export const useGetSocialMediaAccountProfileByUsernameQuery = <
      TData = GetSocialMediaAccountProfileByUsernameQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables: GetSocialMediaAccountProfileByUsernameQueryVariables,
      options?: Omit<UseQueryOptions<GetSocialMediaAccountProfileByUsernameQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetSocialMediaAccountProfileByUsernameQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetSocialMediaAccountProfileByUsernameQuery, TError, TData>(
      {
    queryKey: ['getSocialMediaAccountProfileByUsername', variables],
    queryFn: fetcher<GetSocialMediaAccountProfileByUsernameQuery, GetSocialMediaAccountProfileByUsernameQueryVariables>(client, GetSocialMediaAccountProfileByUsernameDocument, variables, headers),
    ...options
  }
    )};

export const UpdateUserTimezoneDocument = new TypedDocumentString(`
    mutation updateUserTimezone($timezone: String!) {
  updateUserTimezone(timezone: $timezone)
}
    `);

export const useUpdateUserTimezoneMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<UpdateUserTimezoneMutation, TError, UpdateUserTimezoneMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<UpdateUserTimezoneMutation, TError, UpdateUserTimezoneMutationVariables, TContext>(
      {
    mutationKey: ['updateUserTimezone'],
    mutationFn: (variables?: UpdateUserTimezoneMutationVariables) => fetcher<UpdateUserTimezoneMutation, UpdateUserTimezoneMutationVariables>(client, UpdateUserTimezoneDocument, variables, headers)(),
    ...options
  }
    )};

export const MeDocument = new TypedDocumentString(`
    query me {
  me {
    id
    email
    role
    timezone
  }
}
    `);

export const useMeQuery = <
      TData = MeQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: MeQueryVariables,
      options?: Omit<UseQueryOptions<MeQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<MeQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<MeQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['me'] : ['me', variables],
    queryFn: fetcher<MeQuery, MeQueryVariables>(client, MeDocument, variables, headers),
    ...options
  }
    )};

export const GetMyFeatureInterestsDocument = new TypedDocumentString(`
    query getMyFeatureInterests {
  myFeatureInterests
}
    `);

export const useGetMyFeatureInterestsQuery = <
      TData = GetMyFeatureInterestsQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: GetMyFeatureInterestsQueryVariables,
      options?: Omit<UseQueryOptions<GetMyFeatureInterestsQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetMyFeatureInterestsQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetMyFeatureInterestsQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['getMyFeatureInterests'] : ['getMyFeatureInterests', variables],
    queryFn: fetcher<GetMyFeatureInterestsQuery, GetMyFeatureInterestsQueryVariables>(client, GetMyFeatureInterestsDocument, variables, headers),
    ...options
  }
    )};

export const SetFeatureInterestDocument = new TypedDocumentString(`
    mutation setFeatureInterest($featureId: String!, $interested: Boolean!) {
  setFeatureInterest(featureId: $featureId, interested: $interested) {
    featureId
    interested
    change
  }
}
    `);

export const useSetFeatureInterestMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<SetFeatureInterestMutation, TError, SetFeatureInterestMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<SetFeatureInterestMutation, TError, SetFeatureInterestMutationVariables, TContext>(
      {
    mutationKey: ['setFeatureInterest'],
    mutationFn: (variables?: SetFeatureInterestMutationVariables) => fetcher<SetFeatureInterestMutation, SetFeatureInterestMutationVariables>(client, SetFeatureInterestDocument, variables, headers)(),
    ...options
  }
    )};

export const AcceptConsentDocument = new TypedDocumentString(`
    mutation acceptConsent($input: AcceptConsentInput!) {
  acceptConsent(input: $input) {
    legalVersion
    termsAccepted
    personalizationConsented
  }
}
    `);

export const useAcceptConsentMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<AcceptConsentMutation, TError, AcceptConsentMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<AcceptConsentMutation, TError, AcceptConsentMutationVariables, TContext>(
      {
    mutationKey: ['acceptConsent'],
    mutationFn: (variables?: AcceptConsentMutationVariables) => fetcher<AcceptConsentMutation, AcceptConsentMutationVariables>(client, AcceptConsentDocument, variables, headers)(),
    ...options
  }
    )};

export const GetMyConsentStatusDocument = new TypedDocumentString(`
    query getMyConsentStatus {
  myConsentStatus {
    legalVersion
    termsAccepted
    personalizationConsented
  }
}
    `);

export const useGetMyConsentStatusQuery = <
      TData = GetMyConsentStatusQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: GetMyConsentStatusQueryVariables,
      options?: Omit<UseQueryOptions<GetMyConsentStatusQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetMyConsentStatusQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetMyConsentStatusQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['getMyConsentStatus'] : ['getMyConsentStatus', variables],
    queryFn: fetcher<GetMyConsentStatusQuery, GetMyConsentStatusQueryVariables>(client, GetMyConsentStatusDocument, variables, headers),
    ...options
  }
    )};

export const GetDiscoveryDocument = new TypedDocumentString(`
    query getDiscovery($input: DiscoveryInput!, $limit: Int, $offset: Int, $timezone: String) {
  events: discovery(
    input: $input
    limit: $limit
    offset: $offset
    timezone: $timezone
  ) {
    items {
      id
      eventName
      slug
      isFavorited
      favoriteCount
      imageUrl
      durableImageUrl
      durableThumbnailUrl
      location
      locationKeywords
      types
      categories
      highlight
      schedules {
        stage
        isDisplay
        displayStartDate
        displayEndDate
        displayIsDummy
        datePrecision
        id
        isMainSchedule
        eventStartDate
        eventStartTime
        eventEndDate
        eventEndTime
        ticketPrice
        timezone
        timezoneStatus
        applicableDaysOfWeek
        locationDetails {
          coordinates {
            lat
            lng
          }
        }
      }
    }
    hasMore
    totalCount
    discovery {
      ids
      generatedAt
      stale
      source
    }
  }
}
    `);

export const useGetDiscoveryQuery = <
      TData = GetDiscoveryQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables: GetDiscoveryQueryVariables,
      options?: Omit<UseQueryOptions<GetDiscoveryQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetDiscoveryQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetDiscoveryQuery, TError, TData>(
      {
    queryKey: ['getDiscovery', variables],
    queryFn: fetcher<GetDiscoveryQuery, GetDiscoveryQueryVariables>(client, GetDiscoveryDocument, variables, headers),
    ...options
  }
    )};

export const NextDiscoveryBatchDocument = new TypedDocumentString(`
    mutation nextDiscoveryBatch($list: DiscoveryList!, $timezone: String, $excludeIds: [ID!], $latitude: Float, $longitude: Float) {
  nextDiscoveryBatch(
    list: $list
    timezone: $timezone
    excludeIds: $excludeIds
    latitude: $latitude
    longitude: $longitude
  )
}
    `);

export const useNextDiscoveryBatchMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<NextDiscoveryBatchMutation, TError, NextDiscoveryBatchMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<NextDiscoveryBatchMutation, TError, NextDiscoveryBatchMutationVariables, TContext>(
      {
    mutationKey: ['nextDiscoveryBatch'],
    mutationFn: (variables?: NextDiscoveryBatchMutationVariables) => fetcher<NextDiscoveryBatchMutation, NextDiscoveryBatchMutationVariables>(client, NextDiscoveryBatchDocument, variables, headers)(),
    ...options
  }
    )};

export const RefreshDiscoveryBucketDocument = new TypedDocumentString(`
    mutation refreshDiscoveryBucket($timezone: String, $latitude: Float, $longitude: Float) {
  refreshDiscoveryBucket(
    timezone: $timezone
    latitude: $latitude
    longitude: $longitude
  ) {
    anytime: bucket(list: ANYTIME) {
      ...DiscoveryInfoFields
    }
    today: bucket(list: TODAY) {
      ...DiscoveryInfoFields
    }
    next7: bucket(list: NEXT_7_DAYS) {
      ...DiscoveryInfoFields
    }
  }
}
    fragment DiscoveryInfoFields on DiscoveryInfo {
  ids
  generatedAt
  stale
  source
}`);

export const useRefreshDiscoveryBucketMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<RefreshDiscoveryBucketMutation, TError, RefreshDiscoveryBucketMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<RefreshDiscoveryBucketMutation, TError, RefreshDiscoveryBucketMutationVariables, TContext>(
      {
    mutationKey: ['refreshDiscoveryBucket'],
    mutationFn: (variables?: RefreshDiscoveryBucketMutationVariables) => fetcher<RefreshDiscoveryBucketMutation, RefreshDiscoveryBucketMutationVariables>(client, RefreshDiscoveryBucketDocument, variables, headers)(),
    ...options
  }
    )};

export const SetNotInterestedDocument = new TypedDocumentString(`
    mutation setNotInterested($eventId: ID!, $value: Boolean!) {
  setNotInterested(eventId: $eventId, value: $value)
}
    `);

export const useSetNotInterestedMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<SetNotInterestedMutation, TError, SetNotInterestedMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<SetNotInterestedMutation, TError, SetNotInterestedMutationVariables, TContext>(
      {
    mutationKey: ['setNotInterested'],
    mutationFn: (variables?: SetNotInterestedMutationVariables) => fetcher<SetNotInterestedMutation, SetNotInterestedMutationVariables>(client, SetNotInterestedDocument, variables, headers)(),
    ...options
  }
    )};

export const SubmitCorrectionDocument = new TypedDocumentString(`
    mutation submitCorrection($eventId: ID!, $proposedData: ProposedEventCorrectionInput!, $source: CorrectionSource!, $guardianPermissionConfirmed: Boolean) {
  submitCorrection(
    eventId: $eventId
    proposedData: $proposedData
    source: $source
    guardianPermissionConfirmed: $guardianPermissionConfirmed
  ) {
    id
    status
    guardianPermissionConfirmed
    validationErrors {
      field
      message
    }
  }
}
    `);

export const useSubmitCorrectionMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<SubmitCorrectionMutation, TError, SubmitCorrectionMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<SubmitCorrectionMutation, TError, SubmitCorrectionMutationVariables, TContext>(
      {
    mutationKey: ['submitCorrection'],
    mutationFn: (variables?: SubmitCorrectionMutationVariables) => fetcher<SubmitCorrectionMutation, SubmitCorrectionMutationVariables>(client, SubmitCorrectionDocument, variables, headers)(),
    ...options
  }
    )};

export const ExtractEventDataFromUrlDocument = new TypedDocumentString(`
    mutation extractEventDataFromUrl($url: String!) {
  extractEventDataFromUrl(url: $url) {
    jobId
    data {
      eventName
      types
      categories
      location
      organizerName
      contactInfo
      description
      schedules {
        isMainSchedule
        eventStartDate
        eventEndDate
        eventStartTime
        eventEndTime
        title
        performers
        location
        ticketPrice
      }
      links {
        url
        label
      }
    }
    errorCode
    errorMessage
  }
}
    `);

export const useExtractEventDataFromUrlMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<ExtractEventDataFromUrlMutation, TError, ExtractEventDataFromUrlMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<ExtractEventDataFromUrlMutation, TError, ExtractEventDataFromUrlMutationVariables, TContext>(
      {
    mutationKey: ['extractEventDataFromUrl'],
    mutationFn: (variables?: ExtractEventDataFromUrlMutationVariables) => fetcher<ExtractEventDataFromUrlMutation, ExtractEventDataFromUrlMutationVariables>(client, ExtractEventDataFromUrlDocument, variables, headers)(),
    ...options
  }
    )};

export const ExtractionJobDocument = new TypedDocumentString(`
    query extractionJob($id: ID!) {
  extractionJob(id: $id) {
    status
    data {
      eventName
      types
      categories
      location
      organizerName
      contactInfo
      description
      schedules {
        isMainSchedule
        eventStartDate
        eventEndDate
        eventStartTime
        eventEndTime
        title
        performers
        location
        ticketPrice
      }
      links {
        url
        label
      }
    }
    errorCode
    errorMessage
  }
}
    `);

export const useExtractionJobQuery = <
      TData = ExtractionJobQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables: ExtractionJobQueryVariables,
      options?: Omit<UseQueryOptions<ExtractionJobQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<ExtractionJobQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<ExtractionJobQuery, TError, TData>(
      {
    queryKey: ['extractionJob', variables],
    queryFn: fetcher<ExtractionJobQuery, ExtractionJobQueryVariables>(client, ExtractionJobDocument, variables, headers),
    ...options
  }
    )};

export const GetEventLinksForCorrectionDocument = new TypedDocumentString(`
    query getEventLinksForCorrection($eventId: ID!) {
  eventLinksForCorrection(eventId: $eventId) {
    url
    label
  }
}
    `);

export const useGetEventLinksForCorrectionQuery = <
      TData = GetEventLinksForCorrectionQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables: GetEventLinksForCorrectionQueryVariables,
      options?: Omit<UseQueryOptions<GetEventLinksForCorrectionQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetEventLinksForCorrectionQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetEventLinksForCorrectionQuery, TError, TData>(
      {
    queryKey: ['getEventLinksForCorrection', variables],
    queryFn: fetcher<GetEventLinksForCorrectionQuery, GetEventLinksForCorrectionQueryVariables>(client, GetEventLinksForCorrectionDocument, variables, headers),
    ...options
  }
    )};

export const ToggleFavoriteDocument = new TypedDocumentString(`
    mutation toggleFavorite($eventId: ID!) {
  toggleFavorite(eventId: $eventId) {
    eventId
    isFavorited
    favoriteCount
  }
}
    `);

export const useToggleFavoriteMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<ToggleFavoriteMutation, TError, ToggleFavoriteMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<ToggleFavoriteMutation, TError, ToggleFavoriteMutationVariables, TContext>(
      {
    mutationKey: ['toggleFavorite'],
    mutationFn: (variables?: ToggleFavoriteMutationVariables) => fetcher<ToggleFavoriteMutation, ToggleFavoriteMutationVariables>(client, ToggleFavoriteDocument, variables, headers)(),
    ...options
  }
    )};

export const ToggleCalendarAdditionDocument = new TypedDocumentString(`
    mutation toggleCalendarAddition($eventId: ID!, $scheduleId: ID!) {
  toggleCalendarAddition(eventId: $eventId, scheduleId: $scheduleId) {
    eventId
    scheduleId
    isAddedToCalendar
  }
}
    `);

export const useToggleCalendarAdditionMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<ToggleCalendarAdditionMutation, TError, ToggleCalendarAdditionMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<ToggleCalendarAdditionMutation, TError, ToggleCalendarAdditionMutationVariables, TContext>(
      {
    mutationKey: ['toggleCalendarAddition'],
    mutationFn: (variables?: ToggleCalendarAdditionMutationVariables) => fetcher<ToggleCalendarAdditionMutation, ToggleCalendarAdditionMutationVariables>(client, ToggleCalendarAdditionDocument, variables, headers)(),
    ...options
  }
    )};

export const SetCalendarAdditionsDocument = new TypedDocumentString(`
    mutation setCalendarAdditions($eventId: ID!, $changes: [CalendarAdditionChangeInput!]!) {
  setCalendarAdditions(eventId: $eventId, changes: $changes) {
    eventId
    scheduleId
    isAddedToCalendar
  }
}
    `);

export const useSetCalendarAdditionsMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<SetCalendarAdditionsMutation, TError, SetCalendarAdditionsMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<SetCalendarAdditionsMutation, TError, SetCalendarAdditionsMutationVariables, TContext>(
      {
    mutationKey: ['setCalendarAdditions'],
    mutationFn: (variables?: SetCalendarAdditionsMutationVariables) => fetcher<SetCalendarAdditionsMutation, SetCalendarAdditionsMutationVariables>(client, SetCalendarAdditionsDocument, variables, headers)(),
    ...options
  }
    )};

export const ResolveScheduleTimezoneDocument = new TypedDocumentString(`
    mutation resolveScheduleTimezone($scheduleId: ID!, $timezone: String!) {
  resolveScheduleTimezone(scheduleId: $scheduleId, timezone: $timezone) {
    scheduleId
    timezone
    timezoneStatus
  }
}
    `);

export const useResolveScheduleTimezoneMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<ResolveScheduleTimezoneMutation, TError, ResolveScheduleTimezoneMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<ResolveScheduleTimezoneMutation, TError, ResolveScheduleTimezoneMutationVariables, TContext>(
      {
    mutationKey: ['resolveScheduleTimezone'],
    mutationFn: (variables?: ResolveScheduleTimezoneMutationVariables) => fetcher<ResolveScheduleTimezoneMutation, ResolveScheduleTimezoneMutationVariables>(client, ResolveScheduleTimezoneDocument, variables, headers)(),
    ...options
  }
    )};

export const ResolvePromptToEventFilterDocument = new TypedDocumentString(`
    mutation resolvePromptToEventFilter($prompt: String!) {
  resolvePromptToEventFilter(prompt: $prompt) {
    resolvedFilter {
      accountId
      types
      categories
      keyword
      dateRange {
        anchor
        offsetAmount
        offsetUnit
        spanAmount
        spanUnit
      }
      dayOfWeek
      location {
        coordinates {
          lat
          lng
        }
        radiusMeters
        adminArea
      }
      venueType
      isFree
      temporalFilter
    }
    expression {
      op
      field
      value
      children {
        op
        field
        value
        children {
          op
          field
          value
        }
        child {
          op
          field
          value
        }
      }
      child {
        op
        field
        value
        children {
          op
          field
          value
        }
        child {
          op
          field
          value
        }
      }
    }
    caveats
  }
}
    `);

export const useResolvePromptToEventFilterMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<ResolvePromptToEventFilterMutation, TError, ResolvePromptToEventFilterMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<ResolvePromptToEventFilterMutation, TError, ResolvePromptToEventFilterMutationVariables, TContext>(
      {
    mutationKey: ['resolvePromptToEventFilter'],
    mutationFn: (variables?: ResolvePromptToEventFilterMutationVariables) => fetcher<ResolvePromptToEventFilterMutation, ResolvePromptToEventFilterMutationVariables>(client, ResolvePromptToEventFilterDocument, variables, headers)(),
    ...options
  }
    )};

export const SaveAiEventFilterDocument = new TypedDocumentString(`
    mutation saveAIEventFilter($prompt: String!, $resolvedFilter: EventFilterInput, $expression: FilterNodeInput) {
  saveAIEventFilter(
    prompt: $prompt
    resolvedFilter: $resolvedFilter
    expression: $expression
  ) {
    id
    ownerUserId
    prompt
    resolvedFilter {
      accountId
      types
      categories
      keyword
      dateRange {
        anchor
        offsetAmount
        offsetUnit
        spanAmount
        spanUnit
      }
      dayOfWeek
      location {
        coordinates {
          lat
          lng
        }
        radiusMeters
        adminArea
      }
      venueType
      isFree
      temporalFilter
    }
    createdAt
    updatedAt
    deletedAt
  }
}
    `);

export const useSaveAiEventFilterMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<SaveAiEventFilterMutation, TError, SaveAiEventFilterMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<SaveAiEventFilterMutation, TError, SaveAiEventFilterMutationVariables, TContext>(
      {
    mutationKey: ['saveAIEventFilter'],
    mutationFn: (variables?: SaveAiEventFilterMutationVariables) => fetcher<SaveAiEventFilterMutation, SaveAiEventFilterMutationVariables>(client, SaveAiEventFilterDocument, variables, headers)(),
    ...options
  }
    )};

export const DeleteAiEventFilterDocument = new TypedDocumentString(`
    mutation deleteAIEventFilter($id: ID!, $action: SoftDeleteAction!) {
  deleteAIEventFilter(id: $id, action: $action) {
    id
    deletedAt
  }
}
    `);

export const useDeleteAiEventFilterMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<DeleteAiEventFilterMutation, TError, DeleteAiEventFilterMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<DeleteAiEventFilterMutation, TError, DeleteAiEventFilterMutationVariables, TContext>(
      {
    mutationKey: ['deleteAIEventFilter'],
    mutationFn: (variables?: DeleteAiEventFilterMutationVariables) => fetcher<DeleteAiEventFilterMutation, DeleteAiEventFilterMutationVariables>(client, DeleteAiEventFilterDocument, variables, headers)(),
    ...options
  }
    )};

export const GetEventsDocument = new TypedDocumentString(`
    query getEvents($limit: Int, $offset: Int, $query: EventQueryConditionInput, $timezone: String) {
  events(limit: $limit, offset: $offset, query: $query, timezone: $timezone) {
    items {
      id
      eventName
      slug
      isFavorited
      favoriteCount
      imageUrl
      durableImageUrl
      durableThumbnailUrl
      location
      locationKeywords
      types
      categories
      highlight
      schedules {
        stage
        isDisplay
        displayStartDate
        displayEndDate
        displayIsDummy
        datePrecision
        id
        isMainSchedule
        eventStartDate
        eventStartTime
        eventEndDate
        eventEndTime
        ticketPrice
        timezone
        timezoneStatus
        applicableDaysOfWeek
        locationDetails {
          coordinates {
            lat
            lng
          }
        }
      }
    }
    hasMore
    totalCount
  }
}
    `);

export const useGetEventsQuery = <
      TData = GetEventsQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: GetEventsQueryVariables,
      options?: Omit<UseQueryOptions<GetEventsQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetEventsQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetEventsQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['getEvents'] : ['getEvents', variables],
    queryFn: fetcher<GetEventsQuery, GetEventsQueryVariables>(client, GetEventsDocument, variables, headers),
    ...options
  }
    )};

export const GetFavoritedEventIdsDocument = new TypedDocumentString(`
    query getFavoritedEventIds($query: EventQueryConditionInput, $timezone: String) {
  events(query: $query, timezone: $timezone) {
    items {
      id
    }
    totalCount
  }
}
    `);

export const useGetFavoritedEventIdsQuery = <
      TData = GetFavoritedEventIdsQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: GetFavoritedEventIdsQueryVariables,
      options?: Omit<UseQueryOptions<GetFavoritedEventIdsQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetFavoritedEventIdsQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetFavoritedEventIdsQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['getFavoritedEventIds'] : ['getFavoritedEventIds', variables],
    queryFn: fetcher<GetFavoritedEventIdsQuery, GetFavoritedEventIdsQueryVariables>(client, GetFavoritedEventIdsDocument, variables, headers),
    ...options
  }
    )};

export const GetEventBySlugDocument = new TypedDocumentString(`
    query getEventBySlug($slug: String!) {
  eventBySlug(slug: $slug) {
    id
    eventName
    slug
    description
    highlight
    highlightItems
    highlightEntries {
      kind
      text
    }
    location
    locationKeywords
    types
    categories
    imageUrl
    durableImageUrl
    durableThumbnailUrl
    videoUrl
    sourcePostUrl
    originalPostUrl
    publishedAt
    hashtags
    organizerName
    contactInfo
    fromPrice
    eventTiers {
      label
      kind
      audience
      conditions
      price
      startDate
      endDate
      lowConfidence
    }
    hasPrivateContact
    links {
      id
      label
      host
    }
    isFavorited
    favoriteCount
    isHiddenForCurrentUser
    sourceSocialMediaAccountProfile {
      accountId
      platform
      username
      displayName
      profileImageUrl
      accountType
      defaultLocation {
        coordinates {
          lat
          lng
        }
        placeName
        formattedAddress
        city
        confidence
        matchType
      }
    }
    coauthors {
      accountId
      platform
      username
      displayName
      profileImageUrl
    }
    sourcePosts {
      postId
      isPrimary
      groupingReason
      extractedEventCount
      title
      postedAt
      sourcePostUrl
      originalPostUrl
      platformPostId
      postType
      account {
        accountId
        platform
        username
        displayName
        profileImageUrl
      }
      coauthors {
        accountId
        platform
        username
        displayName
        profileImageUrl
      }
    }
    schedules {
      stage
      isDisplay
      displayStartDate
      displayEndDate
      displayIsDummy
      datePrecision
      id
      isMainSchedule
      title
      eventStartDate
      isAddedToCalendar
      eventEndDate
      eventStartTime
      eventEndTime
      timezone
      timezoneStatus
      performers
      location
      locationKeywords
      locationDetails {
        coordinates {
          lat
          lng
        }
        placeName
        placeId
        formattedAddress
        timezone
        confidence
        matchType
      }
      ticketPrice
      applicableDaysOfWeek
    }
  }
}
    `);

export const useGetEventBySlugQuery = <
      TData = GetEventBySlugQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables: GetEventBySlugQueryVariables,
      options?: Omit<UseQueryOptions<GetEventBySlugQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetEventBySlugQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetEventBySlugQuery, TError, TData>(
      {
    queryKey: ['getEventBySlug', variables],
    queryFn: fetcher<GetEventBySlugQuery, GetEventBySlugQueryVariables>(client, GetEventBySlugDocument, variables, headers),
    ...options
  }
    )};

export const GetRelatedEventIdsDocument = new TypedDocumentString(`
    query getRelatedEventIds($eventId: ID!) {
  relatedEventIds(eventId: $eventId) {
    postId
    eventIds
    extractionProgress
  }
}
    `);

export const useGetRelatedEventIdsQuery = <
      TData = GetRelatedEventIdsQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables: GetRelatedEventIdsQueryVariables,
      options?: Omit<UseQueryOptions<GetRelatedEventIdsQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetRelatedEventIdsQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetRelatedEventIdsQuery, TError, TData>(
      {
    queryKey: ['getRelatedEventIds', variables],
    queryFn: fetcher<GetRelatedEventIdsQuery, GetRelatedEventIdsQueryVariables>(client, GetRelatedEventIdsDocument, variables, headers),
    ...options
  }
    )};

export const GetRelatedEventIdsByPostDocument = new TypedDocumentString(`
    query getRelatedEventIdsByPost($postId: ID!) {
  relatedEventIds(postId: $postId) {
    postId
    eventIds
    extractionProgress
  }
}
    `);

export const useGetRelatedEventIdsByPostQuery = <
      TData = GetRelatedEventIdsByPostQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables: GetRelatedEventIdsByPostQueryVariables,
      options?: Omit<UseQueryOptions<GetRelatedEventIdsByPostQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetRelatedEventIdsByPostQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetRelatedEventIdsByPostQuery, TError, TData>(
      {
    queryKey: ['getRelatedEventIdsByPost', variables],
    queryFn: fetcher<GetRelatedEventIdsByPostQuery, GetRelatedEventIdsByPostQueryVariables>(client, GetRelatedEventIdsByPostDocument, variables, headers),
    ...options
  }
    )};

export const GetPostByPlatformIdentifiersDocument = new TypedDocumentString(`
    query getPostByPlatformIdentifiers($platform: String!, $postType: String!, $platformPostId: String!) {
  postByPlatformIdentifiers(
    platform: $platform
    postType: $postType
    platformPostId: $platformPostId
  ) {
    postId
    account {
      accountId
      platform
      username
      displayName
      profileImageUrl
    }
    groupingReason
    extractedEventCount
  }
}
    `);

export const useGetPostByPlatformIdentifiersQuery = <
      TData = GetPostByPlatformIdentifiersQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables: GetPostByPlatformIdentifiersQueryVariables,
      options?: Omit<UseQueryOptions<GetPostByPlatformIdentifiersQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetPostByPlatformIdentifiersQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetPostByPlatformIdentifiersQuery, TError, TData>(
      {
    queryKey: ['getPostByPlatformIdentifiers', variables],
    queryFn: fetcher<GetPostByPlatformIdentifiersQuery, GetPostByPlatformIdentifiersQueryVariables>(client, GetPostByPlatformIdentifiersDocument, variables, headers),
    ...options
  }
    )};

export const GetInstagramEmbedBySlugDocument = new TypedDocumentString(`
    query getInstagramEmbedBySlug($slug: String!) {
  instagramEmbedBySlug(slug: $slug) {
    status
    html
    durableImageUrl
  }
}
    `);

export const useGetInstagramEmbedBySlugQuery = <
      TData = GetInstagramEmbedBySlugQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables: GetInstagramEmbedBySlugQueryVariables,
      options?: Omit<UseQueryOptions<GetInstagramEmbedBySlugQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetInstagramEmbedBySlugQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetInstagramEmbedBySlugQuery, TError, TData>(
      {
    queryKey: ['getInstagramEmbedBySlug', variables],
    queryFn: fetcher<GetInstagramEmbedBySlugQuery, GetInstagramEmbedBySlugQueryVariables>(client, GetInstagramEmbedBySlugDocument, variables, headers),
    ...options
  }
    )};

export const GetInstagramEmbedForEventDocument = new TypedDocumentString(`
    query getInstagramEmbedForEvent($eventId: ID!) {
  event(id: $eventId) {
    instagramEmbed {
      status
      html
      durableImageUrl
    }
  }
}
    `);

export const useGetInstagramEmbedForEventQuery = <
      TData = GetInstagramEmbedForEventQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables: GetInstagramEmbedForEventQueryVariables,
      options?: Omit<UseQueryOptions<GetInstagramEmbedForEventQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetInstagramEmbedForEventQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetInstagramEmbedForEventQuery, TError, TData>(
      {
    queryKey: ['getInstagramEmbedForEvent', variables],
    queryFn: fetcher<GetInstagramEmbedForEventQuery, GetInstagramEmbedForEventQueryVariables>(client, GetInstagramEmbedForEventDocument, variables, headers),
    ...options
  }
    )};

export const GetEventForIcsExportDocument = new TypedDocumentString(`
    query getEventForIcsExport($id: ID!) {
  event(id: $id) {
    id
    eventName
    slug
    description
    highlight
    organizerName
    location
    schedules {
      id
      title
      stage
      eventStartDate
      eventEndDate
      eventStartTime
      eventEndTime
      timezone
      timezoneStatus
      datePrecision
      displayIsDummy
      performers
      ticketPrice
      applicableDaysOfWeek
      location
      locationDetails {
        formattedAddress
      }
    }
  }
}
    `);

export const useGetEventForIcsExportQuery = <
      TData = GetEventForIcsExportQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables: GetEventForIcsExportQueryVariables,
      options?: Omit<UseQueryOptions<GetEventForIcsExportQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetEventForIcsExportQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetEventForIcsExportQuery, TError, TData>(
      {
    queryKey: ['getEventForIcsExport', variables],
    queryFn: fetcher<GetEventForIcsExportQuery, GetEventForIcsExportQueryVariables>(client, GetEventForIcsExportDocument, variables, headers),
    ...options
  }
    )};

export const GetEventsForCalendarDocument = new TypedDocumentString(`
    query getEventsForCalendar($limit: Int, $offset: Int, $perDayLimit: Int, $query: EventQueryConditionInput, $timezone: String) {
  events(
    limit: $limit
    offset: $offset
    perDayLimit: $perDayLimit
    query: $query
    timezone: $timezone
  ) {
    items {
      id
      eventName
      slug
      imageUrl
      durableImageUrl
      durableThumbnailUrl
      location
      locationKeywords
      types
      categories
      isFavorited
      favoriteCount
      schedules {
        stage
        isDisplay
        displayStartDate
        displayEndDate
        displayIsDummy
        datePrecision
        id
        isMainSchedule
        eventStartDate
        eventEndDate
        eventStartTime
        eventEndTime
        ticketPrice
        timezone
        timezoneStatus
        applicableDaysOfWeek
        locationDetails {
          coordinates {
            lat
            lng
          }
        }
      }
    }
    hasMore
    totalCount
  }
}
    `);

export const useGetEventsForCalendarQuery = <
      TData = GetEventsForCalendarQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: GetEventsForCalendarQueryVariables,
      options?: Omit<UseQueryOptions<GetEventsForCalendarQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetEventsForCalendarQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetEventsForCalendarQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['getEventsForCalendar'] : ['getEventsForCalendar', variables],
    queryFn: fetcher<GetEventsForCalendarQuery, GetEventsForCalendarQueryVariables>(client, GetEventsForCalendarDocument, variables, headers),
    ...options
  }
    )};

export const GetEventsForMyCalendarDocument = new TypedDocumentString(`
    query getEventsForMyCalendar($limit: Int, $offset: Int, $query: EventQueryConditionInput, $timezone: String) {
  events(limit: $limit, offset: $offset, query: $query, timezone: $timezone) {
    items {
      id
      eventName
      slug
      imageUrl
      durableImageUrl
      durableThumbnailUrl
      location
      locationKeywords
      types
      categories
      isFavorited
      favoriteCount
      schedules {
        stage
        isDisplay
        displayStartDate
        displayEndDate
        displayIsDummy
        datePrecision
        id
        isMainSchedule
        eventStartDate
        eventEndDate
        eventStartTime
        eventEndTime
        ticketPrice
        isAddedToCalendar
        timezone
        timezoneStatus
        applicableDaysOfWeek
        locationDetails {
          coordinates {
            lat
            lng
          }
        }
      }
    }
    hasMore
    totalCount
  }
}
    `);

export const useGetEventsForMyCalendarQuery = <
      TData = GetEventsForMyCalendarQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: GetEventsForMyCalendarQueryVariables,
      options?: Omit<UseQueryOptions<GetEventsForMyCalendarQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetEventsForMyCalendarQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetEventsForMyCalendarQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['getEventsForMyCalendar'] : ['getEventsForMyCalendar', variables],
    queryFn: fetcher<GetEventsForMyCalendarQuery, GetEventsForMyCalendarQueryVariables>(client, GetEventsForMyCalendarDocument, variables, headers),
    ...options
  }
    )};

export const GetArchivedEventsDocument = new TypedDocumentString(`
    query getArchivedEvents($limit: Int, $offset: Int, $timezone: String) {
  events(
    limit: $limit
    offset: $offset
    includeMyArchived: true
    timezone: $timezone
  ) {
    items {
      id
      slug
      eventName
      imageUrl
      durableImageUrl
      durableThumbnailUrl
      location
      locationKeywords
      categories
      highlight
      types
      schedules {
        stage
        isDisplay
        displayStartDate
        displayEndDate
        displayIsDummy
        datePrecision
        isMainSchedule
        eventStartDate
        ticketPrice
        applicableDaysOfWeek
      }
      deletedAt
      isHiddenForCurrentUser
      isExpiredForCurrentUser
    }
    hasMore
    totalCount
  }
}
    `);

export const useGetArchivedEventsQuery = <
      TData = GetArchivedEventsQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: GetArchivedEventsQueryVariables,
      options?: Omit<UseQueryOptions<GetArchivedEventsQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetArchivedEventsQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetArchivedEventsQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['getArchivedEvents'] : ['getArchivedEvents', variables],
    queryFn: fetcher<GetArchivedEventsQuery, GetArchivedEventsQueryVariables>(client, GetArchivedEventsDocument, variables, headers),
    ...options
  }
    )};

export const GetMyAiEventFiltersDocument = new TypedDocumentString(`
    query getMyAIEventFilters {
  myAIEventFilters {
    id
    ownerUserId
    prompt
    resolvedFilter {
      accountId
      types
      categories
      keyword
      dateRange {
        anchor
        offsetAmount
        offsetUnit
        spanAmount
        spanUnit
      }
      dayOfWeek
      location {
        coordinates {
          lat
          lng
        }
        radiusMeters
        adminArea
      }
      venueType
      isFree
      temporalFilter
    }
    expression {
      op
      field
      value
      children {
        op
        field
        value
        children {
          op
          field
          value
        }
        child {
          op
          field
          value
        }
      }
      child {
        op
        field
        value
        children {
          op
          field
          value
        }
        child {
          op
          field
          value
        }
      }
    }
    createdAt
    updatedAt
    deletedAt
  }
}
    `);

export const useGetMyAiEventFiltersQuery = <
      TData = GetMyAiEventFiltersQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: GetMyAiEventFiltersQueryVariables,
      options?: Omit<UseQueryOptions<GetMyAiEventFiltersQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetMyAiEventFiltersQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetMyAiEventFiltersQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['getMyAIEventFilters'] : ['getMyAIEventFilters', variables],
    queryFn: fetcher<GetMyAiEventFiltersQuery, GetMyAiEventFiltersQueryVariables>(client, GetMyAiEventFiltersDocument, variables, headers),
    ...options
  }
    )};

export const GetRegistrationContactOptionsDocument = new TypedDocumentString(`
    query GetRegistrationContactOptions($eventId: ID!, $locale: RegistrationMessageLocale = ID) {
  registrationOptions(eventId: $eventId) {
    id
    type
    label
    destinationHost
    lowConfidence
    maskedPhone
    whatsAppMessage(locale: $locale)
  }
}
    `);

export const useGetRegistrationContactOptionsQuery = <
      TData = GetRegistrationContactOptionsQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables: GetRegistrationContactOptionsQueryVariables,
      options?: Omit<UseQueryOptions<GetRegistrationContactOptionsQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetRegistrationContactOptionsQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetRegistrationContactOptionsQuery, TError, TData>(
      {
    queryKey: ['GetRegistrationContactOptions', variables],
    queryFn: fetcher<GetRegistrationContactOptionsQuery, GetRegistrationContactOptionsQueryVariables>(client, GetRegistrationContactOptionsDocument, variables, headers),
    ...options
  }
    )};

export const RevealRegistrationContactDocument = new TypedDocumentString(`
    mutation RevealRegistrationContact($optionId: ID!) {
  revealRegistrationContact(optionId: $optionId) {
    outcome
    phoneE164
    retryAfterSeconds
  }
}
    `);

export const useRevealRegistrationContactMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<RevealRegistrationContactMutation, TError, RevealRegistrationContactMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<RevealRegistrationContactMutation, TError, RevealRegistrationContactMutationVariables, TContext>(
      {
    mutationKey: ['RevealRegistrationContact'],
    mutationFn: (variables?: RevealRegistrationContactMutationVariables) => fetcher<RevealRegistrationContactMutation, RevealRegistrationContactMutationVariables>(client, RevealRegistrationContactDocument, variables, headers)(),
    ...options
  }
    )};

export const SubmitReportDocument = new TypedDocumentString(`
    mutation submitReport($eventId: ID!, $reason: ReportReason!, $details: String) {
  submitReport(eventId: $eventId, reason: $reason, details: $details) {
    id
    reason
    status
    createdAt
  }
}
    `);

export const useSubmitReportMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<SubmitReportMutation, TError, SubmitReportMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<SubmitReportMutation, TError, SubmitReportMutationVariables, TContext>(
      {
    mutationKey: ['submitReport'],
    mutationFn: (variables?: SubmitReportMutationVariables) => fetcher<SubmitReportMutation, SubmitReportMutationVariables>(client, SubmitReportDocument, variables, headers)(),
    ...options
  }
    )};

export const ResolveOutboundLinkDocument = new TypedDocumentString(`
    query ResolveOutboundLink($id: ID!, $locale: RegistrationMessageLocale = ID) {
  resolveOutboundLink(id: $id, locale: $locale) {
    outcome
    url
    retryAfterSeconds
  }
}
    `);

export const useResolveOutboundLinkQuery = <
      TData = ResolveOutboundLinkQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables: ResolveOutboundLinkQueryVariables,
      options?: Omit<UseQueryOptions<ResolveOutboundLinkQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<ResolveOutboundLinkQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<ResolveOutboundLinkQuery, TError, TData>(
      {
    queryKey: ['ResolveOutboundLink', variables],
    queryFn: fetcher<ResolveOutboundLinkQuery, ResolveOutboundLinkQueryVariables>(client, ResolveOutboundLinkDocument, variables, headers),
    ...options
  }
    )};

export const GetViewHistoryDocument = new TypedDocumentString(`
    query getViewHistory($historyCursor: String, $limit: Int, $timezone: String) {
  events(
    history: true
    historyCursor: $historyCursor
    limit: $limit
    timezone: $timezone
  ) {
    items {
      id
      eventName
      slug
      isFavorited
      favoriteCount
      imageUrl
      durableImageUrl
      durableThumbnailUrl
      location
      locationKeywords
      types
      categories
      highlight
      lastViewedAt
      schedules {
        stage
        isDisplay
        displayStartDate
        displayEndDate
        displayIsDummy
        datePrecision
        id
        isMainSchedule
        eventStartDate
        eventStartTime
        eventEndDate
        eventEndTime
        ticketPrice
        timezone
        timezoneStatus
        applicableDaysOfWeek
        locationDetails {
          coordinates {
            lat
            lng
          }
        }
      }
    }
    hasMore
  }
}
    `);

export const useGetViewHistoryQuery = <
      TData = GetViewHistoryQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: GetViewHistoryQueryVariables,
      options?: Omit<UseQueryOptions<GetViewHistoryQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetViewHistoryQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetViewHistoryQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['getViewHistory'] : ['getViewHistory', variables],
    queryFn: fetcher<GetViewHistoryQuery, GetViewHistoryQueryVariables>(client, GetViewHistoryDocument, variables, headers),
    ...options
  }
    )};

export const RecordEventViewDocument = new TypedDocumentString(`
    mutation recordEventView($eventId: ID!, $level: Int!) {
  recordEventView(eventId: $eventId, level: $level)
}
    `);

export const useRecordEventViewMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<RecordEventViewMutation, TError, RecordEventViewMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<RecordEventViewMutation, TError, RecordEventViewMutationVariables, TContext>(
      {
    mutationKey: ['recordEventView'],
    mutationFn: (variables?: RecordEventViewMutationVariables) => fetcher<RecordEventViewMutation, RecordEventViewMutationVariables>(client, RecordEventViewDocument, variables, headers)(),
    ...options
  }
    )};

export const ClearViewHistoryDocument = new TypedDocumentString(`
    mutation clearViewHistory {
  clearViewHistory
}
    `);

export const useClearViewHistoryMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<ClearViewHistoryMutation, TError, ClearViewHistoryMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<ClearViewHistoryMutation, TError, ClearViewHistoryMutationVariables, TContext>(
      {
    mutationKey: ['clearViewHistory'],
    mutationFn: (variables?: ClearViewHistoryMutationVariables) => fetcher<ClearViewHistoryMutation, ClearViewHistoryMutationVariables>(client, ClearViewHistoryDocument, variables, headers)(),
    ...options
  }
    )};

export const JobsFinishedSinceLastOpenedDocument = new TypedDocumentString(`
    query jobsFinishedSinceLastOpened {
  jobsFinishedSinceLastOpened
}
    `);

export const useJobsFinishedSinceLastOpenedQuery = <
      TData = JobsFinishedSinceLastOpenedQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: JobsFinishedSinceLastOpenedQueryVariables,
      options?: Omit<UseQueryOptions<JobsFinishedSinceLastOpenedQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<JobsFinishedSinceLastOpenedQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<JobsFinishedSinceLastOpenedQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['jobsFinishedSinceLastOpened'] : ['jobsFinishedSinceLastOpened', variables],
    queryFn: fetcher<JobsFinishedSinceLastOpenedQuery, JobsFinishedSinceLastOpenedQueryVariables>(client, JobsFinishedSinceLastOpenedDocument, variables, headers),
    ...options
  }
    )};

export const MarkJobsOpenedDocument = new TypedDocumentString(`
    mutation markJobsOpened {
  markJobsOpened
}
    `);

export const useMarkJobsOpenedMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<MarkJobsOpenedMutation, TError, MarkJobsOpenedMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<MarkJobsOpenedMutation, TError, MarkJobsOpenedMutationVariables, TContext>(
      {
    mutationKey: ['markJobsOpened'],
    mutationFn: (variables?: MarkJobsOpenedMutationVariables) => fetcher<MarkJobsOpenedMutation, MarkJobsOpenedMutationVariables>(client, MarkJobsOpenedDocument, variables, headers)(),
    ...options
  }
    )};

export const AcknowledgeJobEndedDocument = new TypedDocumentString(`
    mutation acknowledgeJobEnded($jobId: ID!) {
  acknowledgeJobEnded(jobId: $jobId)
}
    `);

export const useAcknowledgeJobEndedMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<AcknowledgeJobEndedMutation, TError, AcknowledgeJobEndedMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<AcknowledgeJobEndedMutation, TError, AcknowledgeJobEndedMutationVariables, TContext>(
      {
    mutationKey: ['acknowledgeJobEnded'],
    mutationFn: (variables?: AcknowledgeJobEndedMutationVariables) => fetcher<AcknowledgeJobEndedMutation, AcknowledgeJobEndedMutationVariables>(client, AcknowledgeJobEndedDocument, variables, headers)(),
    ...options
  }
    )};

export const JobByIdDocument = new TypedDocumentString(`
    query JobById($id: ID!) {
  job(id: $id) {
    ...JobProgressFields
  }
}
    fragment JobProgressFields on Job {
  id
  type
  trigger
  status
  isCancelled
  reasonCode
  reasonRetryAfter
  reasonQueueMaxWaitMinutes
  createdAt
  startedAt
  finishedAt
  deadlineAt
  completedAfterDeadline
  subject {
    kind
    accountId
    platform
    username
    displayName
    profileImageUrl
    postCount
    postCode
    postId
  }
  steps {
    key
    state
    done
    total
  }
  queue {
    position
    maxConcurrent
    expiresAt
  }
  waiting {
    waitingFor
    resumeAt
    done
    total
  }
  outcome {
    kind
    eventCount
    postCount
    previewApplyUntil
    previewApplied
  }
  canRetry
  retryNotBefore
}`);

export const useJobByIdQuery = <
      TData = JobByIdQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables: JobByIdQueryVariables,
      options?: Omit<UseQueryOptions<JobByIdQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<JobByIdQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<JobByIdQuery, TError, TData>(
      {
    queryKey: ['JobById', variables],
    queryFn: fetcher<JobByIdQuery, JobByIdQueryVariables>(client, JobByIdDocument, variables, headers),
    ...options
  }
    )};

export const JobDetailDocument = new TypedDocumentString(`
    query JobDetail($id: ID!) {
  job(id: $id) {
    ...JobProgressFields
    owner {
      displayName
    }
    moderatorDetails {
      attempts {
        provider
        outcome
        budgetMs
        elapsedMs
        reasonCode
      }
      engineReasonCode
      engineMessage
    }
  }
}
    fragment JobProgressFields on Job {
  id
  type
  trigger
  status
  isCancelled
  reasonCode
  reasonRetryAfter
  reasonQueueMaxWaitMinutes
  createdAt
  startedAt
  finishedAt
  deadlineAt
  completedAfterDeadline
  subject {
    kind
    accountId
    platform
    username
    displayName
    profileImageUrl
    postCount
    postCode
    postId
  }
  steps {
    key
    state
    done
    total
  }
  queue {
    position
    maxConcurrent
    expiresAt
  }
  waiting {
    waitingFor
    resumeAt
    done
    total
  }
  outcome {
    kind
    eventCount
    postCount
    previewApplyUntil
    previewApplied
  }
  canRetry
  retryNotBefore
}`);

export const useJobDetailQuery = <
      TData = JobDetailQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables: JobDetailQueryVariables,
      options?: Omit<UseQueryOptions<JobDetailQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<JobDetailQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<JobDetailQuery, TError, TData>(
      {
    queryKey: ['JobDetail', variables],
    queryFn: fetcher<JobDetailQuery, JobDetailQueryVariables>(client, JobDetailDocument, variables, headers),
    ...options
  }
    )};

export const ActiveJobsDocument = new TypedDocumentString(`
    query ActiveJobs($filter: JobsFilter, $subject: JobSubjectInput, $endedWithinMinutes: Int) {
  activeJobs(
    filter: $filter
    subject: $subject
    endedWithinMinutes: $endedWithinMinutes
  ) {
    ...JobListFields
  }
}
    fragment JobProgressFields on Job {
  id
  type
  trigger
  status
  isCancelled
  reasonCode
  reasonRetryAfter
  reasonQueueMaxWaitMinutes
  createdAt
  startedAt
  finishedAt
  deadlineAt
  completedAfterDeadline
  subject {
    kind
    accountId
    platform
    username
    displayName
    profileImageUrl
    postCount
    postCode
    postId
  }
  steps {
    key
    state
    done
    total
  }
  queue {
    position
    maxConcurrent
    expiresAt
  }
  waiting {
    waitingFor
    resumeAt
    done
    total
  }
  outcome {
    kind
    eventCount
    postCount
    previewApplyUntil
    previewApplied
  }
  canRetry
  retryNotBefore
}
fragment JobListFields on Job {
  ...JobProgressFields
  owner {
    displayName
  }
}`);

export const useActiveJobsQuery = <
      TData = ActiveJobsQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: ActiveJobsQueryVariables,
      options?: Omit<UseQueryOptions<ActiveJobsQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<ActiveJobsQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<ActiveJobsQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['ActiveJobs'] : ['ActiveJobs', variables],
    queryFn: fetcher<ActiveJobsQuery, ActiveJobsQueryVariables>(client, ActiveJobsDocument, variables, headers),
    ...options
  }
    )};

export const MyJobsDocument = new TypedDocumentString(`
    query MyJobs($filter: JobsFilter, $onlyEnded: Boolean, $first: Int, $after: String) {
  myJobs(filter: $filter, onlyEnded: $onlyEnded, first: $first, after: $after) {
    edges {
      cursor
      node {
        ...JobListFields
      }
    }
    pageInfo {
      hasNextPage
      endCursor
    }
  }
}
    fragment JobProgressFields on Job {
  id
  type
  trigger
  status
  isCancelled
  reasonCode
  reasonRetryAfter
  reasonQueueMaxWaitMinutes
  createdAt
  startedAt
  finishedAt
  deadlineAt
  completedAfterDeadline
  subject {
    kind
    accountId
    platform
    username
    displayName
    profileImageUrl
    postCount
    postCode
    postId
  }
  steps {
    key
    state
    done
    total
  }
  queue {
    position
    maxConcurrent
    expiresAt
  }
  waiting {
    waitingFor
    resumeAt
    done
    total
  }
  outcome {
    kind
    eventCount
    postCount
    previewApplyUntil
    previewApplied
  }
  canRetry
  retryNotBefore
}
fragment JobListFields on Job {
  ...JobProgressFields
  owner {
    displayName
  }
}`);

export const useMyJobsQuery = <
      TData = MyJobsQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: MyJobsQueryVariables,
      options?: Omit<UseQueryOptions<MyJobsQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<MyJobsQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<MyJobsQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['MyJobs'] : ['MyJobs', variables],
    queryFn: fetcher<MyJobsQuery, MyJobsQueryVariables>(client, MyJobsDocument, variables, headers),
    ...options
  }
    )};

export const RetryJobDocument = new TypedDocumentString(`
    mutation RetryJob($jobId: ID!) {
  retryJob(jobId: $jobId) {
    outcome
    errorCode
    activeCount
    reservedCount
    cap
    maxQueued
    retryNotBefore
    job {
      ...JobProgressFields
    }
  }
}
    fragment JobProgressFields on Job {
  id
  type
  trigger
  status
  isCancelled
  reasonCode
  reasonRetryAfter
  reasonQueueMaxWaitMinutes
  createdAt
  startedAt
  finishedAt
  deadlineAt
  completedAfterDeadline
  subject {
    kind
    accountId
    platform
    username
    displayName
    profileImageUrl
    postCount
    postCode
    postId
  }
  steps {
    key
    state
    done
    total
  }
  queue {
    position
    maxConcurrent
    expiresAt
  }
  waiting {
    waitingFor
    resumeAt
    done
    total
  }
  outcome {
    kind
    eventCount
    postCount
    previewApplyUntil
    previewApplied
  }
  canRetry
  retryNotBefore
}`);

export const useRetryJobMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<RetryJobMutation, TError, RetryJobMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<RetryJobMutation, TError, RetryJobMutationVariables, TContext>(
      {
    mutationKey: ['RetryJob'],
    mutationFn: (variables?: RetryJobMutationVariables) => fetcher<RetryJobMutation, RetryJobMutationVariables>(client, RetryJobDocument, variables, headers)(),
    ...options
  }
    )};

export const CreateUserLocationDocument = new TypedDocumentString(`
    mutation createUserLocation($input: CreateUserLocationInput!) {
  createUserLocation(input: $input) {
    id
    name
    locationDetails {
      formattedAddress
      placeName
      coordinates {
        lat
        lng
      }
      confidence
      matchType
    }
    radius
    createdAt
    updatedAt
  }
}
    `);

export const useCreateUserLocationMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<CreateUserLocationMutation, TError, CreateUserLocationMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<CreateUserLocationMutation, TError, CreateUserLocationMutationVariables, TContext>(
      {
    mutationKey: ['createUserLocation'],
    mutationFn: (variables?: CreateUserLocationMutationVariables) => fetcher<CreateUserLocationMutation, CreateUserLocationMutationVariables>(client, CreateUserLocationDocument, variables, headers)(),
    ...options
  }
    )};

export const UpdateUserLocationDocument = new TypedDocumentString(`
    mutation updateUserLocation($id: ID!, $input: UpdateUserLocationInput!) {
  updateUserLocation(id: $id, input: $input) {
    id
    name
    locationDetails {
      formattedAddress
      placeName
      coordinates {
        lat
        lng
      }
      confidence
      matchType
    }
    radius
    createdAt
    updatedAt
  }
}
    `);

export const useUpdateUserLocationMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<UpdateUserLocationMutation, TError, UpdateUserLocationMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<UpdateUserLocationMutation, TError, UpdateUserLocationMutationVariables, TContext>(
      {
    mutationKey: ['updateUserLocation'],
    mutationFn: (variables?: UpdateUserLocationMutationVariables) => fetcher<UpdateUserLocationMutation, UpdateUserLocationMutationVariables>(client, UpdateUserLocationDocument, variables, headers)(),
    ...options
  }
    )};

export const DeleteUserLocationDocument = new TypedDocumentString(`
    mutation deleteUserLocation($id: ID!, $action: SoftDeleteAction!) {
  deleteUserLocation(id: $id, action: $action) {
    id
  }
}
    `);

export const useDeleteUserLocationMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<DeleteUserLocationMutation, TError, DeleteUserLocationMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<DeleteUserLocationMutation, TError, DeleteUserLocationMutationVariables, TContext>(
      {
    mutationKey: ['deleteUserLocation'],
    mutationFn: (variables?: DeleteUserLocationMutationVariables) => fetcher<DeleteUserLocationMutation, DeleteUserLocationMutationVariables>(client, DeleteUserLocationDocument, variables, headers)(),
    ...options
  }
    )};

export const GetMyLocationsDocument = new TypedDocumentString(`
    query getMyLocations {
  myLocations {
    id
    name
    locationDetails {
      formattedAddress
      placeName
      coordinates {
        lat
        lng
      }
    }
    radius
    createdAt
    updatedAt
  }
}
    `);

export const useGetMyLocationsQuery = <
      TData = GetMyLocationsQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: GetMyLocationsQueryVariables,
      options?: Omit<UseQueryOptions<GetMyLocationsQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetMyLocationsQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetMyLocationsQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['getMyLocations'] : ['getMyLocations', variables],
    queryFn: fetcher<GetMyLocationsQuery, GetMyLocationsQueryVariables>(client, GetMyLocationsDocument, variables, headers),
    ...options
  }
    )};

export const AddressAutocompleteDocument = new TypedDocumentString(`
    query addressAutocomplete($input: String!) {
  addressAutocomplete(input: $input) {
    placeId
    description
  }
}
    `);

export const useAddressAutocompleteQuery = <
      TData = AddressAutocompleteQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables: AddressAutocompleteQueryVariables,
      options?: Omit<UseQueryOptions<AddressAutocompleteQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<AddressAutocompleteQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<AddressAutocompleteQuery, TError, TData>(
      {
    queryKey: ['addressAutocomplete', variables],
    queryFn: fetcher<AddressAutocompleteQuery, AddressAutocompleteQueryVariables>(client, AddressAutocompleteDocument, variables, headers),
    ...options
  }
    )};

export const PreviewLocationDocument = new TypedDocumentString(`
    query previewLocation($latitude: Float, $longitude: Float, $placeId: String) {
  previewLocation(latitude: $latitude, longitude: $longitude, placeId: $placeId) {
    formattedAddress
    placeName
    coordinates {
      lat
      lng
    }
    provider
    confidence
    matchType
  }
}
    `);

export const usePreviewLocationQuery = <
      TData = PreviewLocationQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: PreviewLocationQueryVariables,
      options?: Omit<UseQueryOptions<PreviewLocationQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<PreviewLocationQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<PreviewLocationQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['previewLocation'] : ['previewLocation', variables],
    queryFn: fetcher<PreviewLocationQuery, PreviewLocationQueryVariables>(client, PreviewLocationDocument, variables, headers),
    ...options
  }
    )};

export const GetReportedEventsDocument = new TypedDocumentString(`
    query getReportedEvents($status: ReportStatus, $reason: ReportReason) {
  reportedEvents(status: $status, reason: $reason) {
    id
    eventId
    reporterUserId
    reason
    details
    status
    createdAt
    moderatorIgnored
    event {
      id
      slug
      eventName
      imageUrl
      deletedAt
    }
  }
}
    `);

export const useGetReportedEventsQuery = <
      TData = GetReportedEventsQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: GetReportedEventsQueryVariables,
      options?: Omit<UseQueryOptions<GetReportedEventsQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetReportedEventsQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetReportedEventsQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['getReportedEvents'] : ['getReportedEvents', variables],
    queryFn: fetcher<GetReportedEventsQuery, GetReportedEventsQueryVariables>(client, GetReportedEventsDocument, variables, headers),
    ...options
  }
    )};

export const ResolveReportsForEventDocument = new TypedDocumentString(`
    mutation resolveReportsForEvent($eventId: ID!) {
  resolveReportsForEvent(eventId: $eventId) {
    id
    status
    resolvedAt
  }
}
    `);

export const useResolveReportsForEventMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<ResolveReportsForEventMutation, TError, ResolveReportsForEventMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<ResolveReportsForEventMutation, TError, ResolveReportsForEventMutationVariables, TContext>(
      {
    mutationKey: ['resolveReportsForEvent'],
    mutationFn: (variables?: ResolveReportsForEventMutationVariables) => fetcher<ResolveReportsForEventMutation, ResolveReportsForEventMutationVariables>(client, ResolveReportsForEventDocument, variables, headers)(),
    ...options
  }
    )};

export const DeleteEventPermanentlyDocument = new TypedDocumentString(`
    mutation deleteEventPermanently($id: ID!) {
  deleteEventPermanently(id: $id)
}
    `);

export const useDeleteEventPermanentlyMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<DeleteEventPermanentlyMutation, TError, DeleteEventPermanentlyMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<DeleteEventPermanentlyMutation, TError, DeleteEventPermanentlyMutationVariables, TContext>(
      {
    mutationKey: ['deleteEventPermanently'],
    mutationFn: (variables?: DeleteEventPermanentlyMutationVariables) => fetcher<DeleteEventPermanentlyMutation, DeleteEventPermanentlyMutationVariables>(client, DeleteEventPermanentlyDocument, variables, headers)(),
    ...options
  }
    )};

export const IgnoreSubsequentReportsDocument = new TypedDocumentString(`
    mutation ignoreSubsequentReports($reportId: ID!) {
  ignoreSubsequentReports(reportId: $reportId) {
    id
    moderatorIgnored
  }
}
    `);

export const useIgnoreSubsequentReportsMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<IgnoreSubsequentReportsMutation, TError, IgnoreSubsequentReportsMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<IgnoreSubsequentReportsMutation, TError, IgnoreSubsequentReportsMutationVariables, TContext>(
      {
    mutationKey: ['ignoreSubsequentReports'],
    mutationFn: (variables?: IgnoreSubsequentReportsMutationVariables) => fetcher<IgnoreSubsequentReportsMutation, IgnoreSubsequentReportsMutationVariables>(client, IgnoreSubsequentReportsDocument, variables, headers)(),
    ...options
  }
    )};

export const GetPendingDefaultLocationChangesDocument = new TypedDocumentString(`
    query getPendingDefaultLocationChanges {
  pendingDefaultLocationChanges {
    id
    accountId
    status
    createdAt
    account {
      id
      displayName
      platform
      username
      profileImageUrl
    }
    previousLocation {
      placeName
      formattedAddress
      coordinates {
        lat
        lng
      }
    }
    newLocation {
      placeId
      placeName
      formattedAddress
      coordinates {
        lat
        lng
      }
    }
  }
}
    `);

export const useGetPendingDefaultLocationChangesQuery = <
      TData = GetPendingDefaultLocationChangesQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: GetPendingDefaultLocationChangesQueryVariables,
      options?: Omit<UseQueryOptions<GetPendingDefaultLocationChangesQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetPendingDefaultLocationChangesQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetPendingDefaultLocationChangesQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['getPendingDefaultLocationChanges'] : ['getPendingDefaultLocationChanges', variables],
    queryFn: fetcher<GetPendingDefaultLocationChangesQuery, GetPendingDefaultLocationChangesQueryVariables>(client, GetPendingDefaultLocationChangesDocument, variables, headers),
    ...options
  }
    )};

export const ResolveDefaultLocationChangeDocument = new TypedDocumentString(`
    mutation resolveDefaultLocationChange($id: ID!, $action: DefaultLocationChangeAction!) {
  resolveDefaultLocationChange(id: $id, action: $action) {
    id
    status
  }
}
    `);

export const useResolveDefaultLocationChangeMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<ResolveDefaultLocationChangeMutation, TError, ResolveDefaultLocationChangeMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<ResolveDefaultLocationChangeMutation, TError, ResolveDefaultLocationChangeMutationVariables, TContext>(
      {
    mutationKey: ['resolveDefaultLocationChange'],
    mutationFn: (variables?: ResolveDefaultLocationChangeMutationVariables) => fetcher<ResolveDefaultLocationChangeMutation, ResolveDefaultLocationChangeMutationVariables>(client, ResolveDefaultLocationChangeDocument, variables, headers)(),
    ...options
  }
    )};

export const QueryUnprocessedPayloadsDocument = new TypedDocumentString(`
    query queryUnprocessedPayloads($filters: UnprocessedPayloadFilters, $cursor: String, $limit: Int) {
  queryUnprocessedPayloads(filters: $filters, after: $cursor, first: $limit) {
    edges {
      node {
        id
        rawPayload
        validationError {
          message
        }
        context {
          source
          scraperVendor
          accountId
          postUrl
          timestamp
          parserVersion
        }
        createdAt
        deletedAt
      }
      cursor
    }
    pageInfo {
      hasNextPage
      endCursor
    }
    totalCount
  }
}
    `);

export const useQueryUnprocessedPayloadsQuery = <
      TData = QueryUnprocessedPayloadsQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: QueryUnprocessedPayloadsQueryVariables,
      options?: Omit<UseQueryOptions<QueryUnprocessedPayloadsQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<QueryUnprocessedPayloadsQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<QueryUnprocessedPayloadsQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['queryUnprocessedPayloads'] : ['queryUnprocessedPayloads', variables],
    queryFn: fetcher<QueryUnprocessedPayloadsQuery, QueryUnprocessedPayloadsQueryVariables>(client, QueryUnprocessedPayloadsDocument, variables, headers),
    ...options
  }
    )};

export const ReprocessPayloadDocument = new TypedDocumentString(`
    mutation reprocessPayload($payloadId: ID!, $parserVersion: String!) {
  reprocessPayload(payloadId: $payloadId, parserVersion: $parserVersion) {
    success
    message
  }
}
    `);

export const useReprocessPayloadMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<ReprocessPayloadMutation, TError, ReprocessPayloadMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<ReprocessPayloadMutation, TError, ReprocessPayloadMutationVariables, TContext>(
      {
    mutationKey: ['reprocessPayload'],
    mutationFn: (variables?: ReprocessPayloadMutationVariables) => fetcher<ReprocessPayloadMutation, ReprocessPayloadMutationVariables>(client, ReprocessPayloadDocument, variables, headers)(),
    ...options
  }
    )};

export const DeleteUnprocessedPayloadDocument = new TypedDocumentString(`
    mutation deleteUnprocessedPayload($payloadId: ID!) {
  deleteUnprocessedPayload(payloadId: $payloadId)
}
    `);

export const useDeleteUnprocessedPayloadMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<DeleteUnprocessedPayloadMutation, TError, DeleteUnprocessedPayloadMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<DeleteUnprocessedPayloadMutation, TError, DeleteUnprocessedPayloadMutationVariables, TContext>(
      {
    mutationKey: ['deleteUnprocessedPayload'],
    mutationFn: (variables?: DeleteUnprocessedPayloadMutationVariables) => fetcher<DeleteUnprocessedPayloadMutation, DeleteUnprocessedPayloadMutationVariables>(client, DeleteUnprocessedPayloadDocument, variables, headers)(),
    ...options
  }
    )};

export const GetPendingAccountTypeClassificationReviewsDocument = new TypedDocumentString(`
    query getPendingAccountTypeClassificationReviews {
  pendingAccountTypeClassificationReviews {
    id
    accountId
    proposedAccountType
    confidenceScore
    failureReason
    createdAt
    account {
      id
      displayName
      platform
      username
      profileImageUrl
      description
    }
  }
}
    `);

export const useGetPendingAccountTypeClassificationReviewsQuery = <
      TData = GetPendingAccountTypeClassificationReviewsQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: GetPendingAccountTypeClassificationReviewsQueryVariables,
      options?: Omit<UseQueryOptions<GetPendingAccountTypeClassificationReviewsQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetPendingAccountTypeClassificationReviewsQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetPendingAccountTypeClassificationReviewsQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['getPendingAccountTypeClassificationReviews'] : ['getPendingAccountTypeClassificationReviews', variables],
    queryFn: fetcher<GetPendingAccountTypeClassificationReviewsQuery, GetPendingAccountTypeClassificationReviewsQueryVariables>(client, GetPendingAccountTypeClassificationReviewsDocument, variables, headers),
    ...options
  }
    )};

export const ResolveAccountTypeClassificationReviewDocument = new TypedDocumentString(`
    mutation resolveAccountTypeClassificationReview($id: ID!, $accountType: AccountType!) {
  resolveAccountTypeClassificationReview(id: $id, accountType: $accountType) {
    id
    resolvedAccountType
    reviewedAt
  }
}
    `);

export const useResolveAccountTypeClassificationReviewMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<ResolveAccountTypeClassificationReviewMutation, TError, ResolveAccountTypeClassificationReviewMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<ResolveAccountTypeClassificationReviewMutation, TError, ResolveAccountTypeClassificationReviewMutationVariables, TContext>(
      {
    mutationKey: ['resolveAccountTypeClassificationReview'],
    mutationFn: (variables?: ResolveAccountTypeClassificationReviewMutationVariables) => fetcher<ResolveAccountTypeClassificationReviewMutation, ResolveAccountTypeClassificationReviewMutationVariables>(client, ResolveAccountTypeClassificationReviewDocument, variables, headers)(),
    ...options
  }
    )};

export const PreviewPostReextractionDocument = new TypedDocumentString(`
    mutation PreviewPostReextraction($postId: ID, $url: String) {
  previewPostReextraction(postId: $postId, url: $url) {
    jobId
    errorCode
    errorMessage
  }
}
    `);

export const usePreviewPostReextractionMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<PreviewPostReextractionMutation, TError, PreviewPostReextractionMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<PreviewPostReextractionMutation, TError, PreviewPostReextractionMutationVariables, TContext>(
      {
    mutationKey: ['PreviewPostReextraction'],
    mutationFn: (variables?: PreviewPostReextractionMutationVariables) => fetcher<PreviewPostReextractionMutation, PreviewPostReextractionMutationVariables>(client, PreviewPostReextractionDocument, variables, headers)(),
    ...options
  }
    )};

export const ReextractJobReportDocument = new TypedDocumentString(`
    query ReextractJobReport($id: ID!) {
  job(id: $id) {
    id
    outcome {
      previewApplyUntil
      previewApplied
    }
    refresh {
      outcome
      saved
      lateResultPending
      retryAfter
      expiredLinks
      images {
        position
        role
        state
      }
      imagesAvailable
      imagesRead
      previewImageCap
    }
  }
}
    `);

export const useReextractJobReportQuery = <
      TData = ReextractJobReportQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables: ReextractJobReportQueryVariables,
      options?: Omit<UseQueryOptions<ReextractJobReportQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<ReextractJobReportQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<ReextractJobReportQuery, TError, TData>(
      {
    queryKey: ['ReextractJobReport', variables],
    queryFn: fetcher<ReextractJobReportQuery, ReextractJobReportQueryVariables>(client, ReextractJobReportDocument, variables, headers),
    ...options
  }
    )};

export const PostReextractionPreviewDocument = new TypedDocumentString(`
    query PostReextractionPreview($id: ID!) {
  postReextractionPreview(id: $id) {
    status
    errorCode
    errorMessage
    preview {
      applicable
      applied {
        ...ApplyReextractionSummaryFields
      }
      groupingReason
      postStored
      rescraped
      imagesAvailable
      imagesSent
      events {
        extractionOrdinal
        eventName
        alreadyRepresentedBySlug
        isStub
        links {
          url
          label
        }
        registrationOptions {
          type
          label
          destinationHost
          maskedPhone
          lowConfidence
        }
        schedules {
          title
          startDate
          endDate
          isMain
          isDisplay
        }
        highlight
        highlightItems
        dedup {
          tier
          score
          candidateSlug
          candidateName
        }
      }
    }
  }
}
    fragment ApplyReextractionSummaryFields on ApplyReextractionSummary {
  groupingReason
  reused {
    slug
    eventName
    ordinal
  }
  created {
    slug
    eventName
    ordinal
  }
  linkedToExisting {
    slug
    eventName
  }
  queuedForReview
  skippedDeleted
  orphans {
    slug
    eventName
  }
}`);

export const usePostReextractionPreviewQuery = <
      TData = PostReextractionPreviewQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables: PostReextractionPreviewQueryVariables,
      options?: Omit<UseQueryOptions<PostReextractionPreviewQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<PostReextractionPreviewQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<PostReextractionPreviewQuery, TError, TData>(
      {
    queryKey: ['PostReextractionPreview', variables],
    queryFn: fetcher<PostReextractionPreviewQuery, PostReextractionPreviewQueryVariables>(client, PostReextractionPreviewDocument, variables, headers),
    ...options
  }
    )};

export const ApplyPostReextractionDocument = new TypedDocumentString(`
    mutation ApplyPostReextraction($jobId: ID!) {
  applyPostReextraction(jobId: $jobId) {
    errorCode
    errorMessage
    summary {
      ...ApplyReextractionSummaryFields
    }
  }
}
    fragment ApplyReextractionSummaryFields on ApplyReextractionSummary {
  groupingReason
  reused {
    slug
    eventName
    ordinal
  }
  created {
    slug
    eventName
    ordinal
  }
  linkedToExisting {
    slug
    eventName
  }
  queuedForReview
  skippedDeleted
  orphans {
    slug
    eventName
  }
}`);

export const useApplyPostReextractionMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<ApplyPostReextractionMutation, TError, ApplyPostReextractionMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<ApplyPostReextractionMutation, TError, ApplyPostReextractionMutationVariables, TContext>(
      {
    mutationKey: ['ApplyPostReextraction'],
    mutationFn: (variables?: ApplyPostReextractionMutationVariables) => fetcher<ApplyPostReextractionMutation, ApplyPostReextractionMutationVariables>(client, ApplyPostReextractionDocument, variables, headers)(),
    ...options
  }
    )};

export const CreateApiKeyDocument = new TypedDocumentString(`
    mutation CreateApiKey($input: CreateApiKeyInput!) {
  createApiKey(input: $input) {
    id
    provider
    maskedKey
    isValid
    createdAt
    updatedAt
  }
}
    `);

export const useCreateApiKeyMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<CreateApiKeyMutation, TError, CreateApiKeyMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<CreateApiKeyMutation, TError, CreateApiKeyMutationVariables, TContext>(
      {
    mutationKey: ['CreateApiKey'],
    mutationFn: (variables?: CreateApiKeyMutationVariables) => fetcher<CreateApiKeyMutation, CreateApiKeyMutationVariables>(client, CreateApiKeyDocument, variables, headers)(),
    ...options
  }
    )};

export const SubscribeToAccountDocument = new TypedDocumentString(`
    mutation SubscribeToAccount($input: SubscribeToAccountInput!) {
  subscribeToAccount(input: $input) {
    subscription {
      id
      accountId
      isNewlyAdded
      createdAt
    }
    alreadySubscribed
  }
}
    `);

export const useSubscribeToAccountMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<SubscribeToAccountMutation, TError, SubscribeToAccountMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<SubscribeToAccountMutation, TError, SubscribeToAccountMutationVariables, TContext>(
      {
    mutationKey: ['SubscribeToAccount'],
    mutationFn: (variables?: SubscribeToAccountMutationVariables) => fetcher<SubscribeToAccountMutation, SubscribeToAccountMutationVariables>(client, SubscribeToAccountDocument, variables, headers)(),
    ...options
  }
    )};

export const GetMyApiKeysDocument = new TypedDocumentString(`
    query GetMyApiKeys {
  myApiKeys {
    id
    provider
    maskedKey
    isValid
    createdAt
    updatedAt
  }
}
    `);

export const useGetMyApiKeysQuery = <
      TData = GetMyApiKeysQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: GetMyApiKeysQueryVariables,
      options?: Omit<UseQueryOptions<GetMyApiKeysQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetMyApiKeysQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetMyApiKeysQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['GetMyApiKeys'] : ['GetMyApiKeys', variables],
    queryFn: fetcher<GetMyApiKeysQuery, GetMyApiKeysQueryVariables>(client, GetMyApiKeysDocument, variables, headers),
    ...options
  }
    )};

export const MarkSubscriptionViewedDocument = new TypedDocumentString(`
    mutation markSubscriptionViewed($subscriptionId: ID!) {
  markSubscriptionViewed(subscriptionId: $subscriptionId) {
    id
    isNewlyAdded
  }
}
    `);

export const useMarkSubscriptionViewedMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<MarkSubscriptionViewedMutation, TError, MarkSubscriptionViewedMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<MarkSubscriptionViewedMutation, TError, MarkSubscriptionViewedMutationVariables, TContext>(
      {
    mutationKey: ['markSubscriptionViewed'],
    mutationFn: (variables?: MarkSubscriptionViewedMutationVariables) => fetcher<MarkSubscriptionViewedMutation, MarkSubscriptionViewedMutationVariables>(client, MarkSubscriptionViewedDocument, variables, headers)(),
    ...options
  }
    )};

export const SelectPostsForExtractionDocument = new TypedDocumentString(`
    mutation selectPostsForExtraction($postIds: [ID!]!) {
  selectPostsForExtraction(postIds: $postIds) {
    id
    isExtracted
  }
}
    `);

export const useSelectPostsForExtractionMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<SelectPostsForExtractionMutation, TError, SelectPostsForExtractionMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<SelectPostsForExtractionMutation, TError, SelectPostsForExtractionMutationVariables, TContext>(
      {
    mutationKey: ['selectPostsForExtraction'],
    mutationFn: (variables?: SelectPostsForExtractionMutationVariables) => fetcher<SelectPostsForExtractionMutation, SelectPostsForExtractionMutationVariables>(client, SelectPostsForExtractionDocument, variables, headers)(),
    ...options
  }
    )};

export const GetPostsByAccountDocument = new TypedDocumentString(`
    query getPostsByAccount($accountId: ID!, $cursor: String, $limit: Int, $onlyUnextracted: Boolean, $statuses: [PostExtractionStatus!]) {
  postsByAccount(
    accountId: $accountId
    cursor: $cursor
    limit: $limit
    onlyUnextracted: $onlyUnextracted
    statuses: $statuses
  ) {
    items {
      id
      accountId
      content
      imageUrl
      postUrl
      originalPostUrl
      isExtracted
      extractionStatus
      extractionFailureReason
      extractionNextAttemptAt
      publishedAt
    }
    nextCursor
    hasMore
  }
}
    `);

export const useGetPostsByAccountQuery = <
      TData = GetPostsByAccountQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables: GetPostsByAccountQueryVariables,
      options?: Omit<UseQueryOptions<GetPostsByAccountQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetPostsByAccountQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetPostsByAccountQuery, TError, TData>(
      {
    queryKey: ['getPostsByAccount', variables],
    queryFn: fetcher<GetPostsByAccountQuery, GetPostsByAccountQueryVariables>(client, GetPostsByAccountDocument, variables, headers),
    ...options
  }
    )};

export const GetMyExtractionQuotaDocument = new TypedDocumentString(`
    query getMyExtractionQuota {
  myExtractionQuota {
    limit
    used
    remaining
  }
}
    `);

export const useGetMyExtractionQuotaQuery = <
      TData = GetMyExtractionQuotaQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: GetMyExtractionQuotaQueryVariables,
      options?: Omit<UseQueryOptions<GetMyExtractionQuotaQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetMyExtractionQuotaQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetMyExtractionQuotaQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['getMyExtractionQuota'] : ['getMyExtractionQuota', variables],
    queryFn: fetcher<GetMyExtractionQuotaQuery, GetMyExtractionQuotaQueryVariables>(client, GetMyExtractionQuotaDocument, variables, headers),
    ...options
  }
    )};

export const MyReportsDocument = new TypedDocumentString(`
    query myReports {
  myReports {
    id
    reason
    status
    createdAt
    event {
      id
      slug
      eventName
      imageUrl
    }
  }
}
    `);

export const useMyReportsQuery = <
      TData = MyReportsQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: MyReportsQueryVariables,
      options?: Omit<UseQueryOptions<MyReportsQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<MyReportsQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<MyReportsQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['myReports'] : ['myReports', variables],
    queryFn: fetcher<MyReportsQuery, MyReportsQueryVariables>(client, MyReportsDocument, variables, headers),
    ...options
  }
    )};

export const GetScoutEventIdsDocument = new TypedDocumentString(`
    query getScoutEventIds($limit: Int, $query: EventQueryConditionInput, $timezone: String) {
  events(limit: $limit, query: $query, timezone: $timezone) {
    items {
      id
    }
    hasMore
    catalogueVersion
  }
}
    `);

export const useGetScoutEventIdsQuery = <
      TData = GetScoutEventIdsQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: GetScoutEventIdsQueryVariables,
      options?: Omit<UseQueryOptions<GetScoutEventIdsQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetScoutEventIdsQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetScoutEventIdsQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['getScoutEventIds'] : ['getScoutEventIds', variables],
    queryFn: fetcher<GetScoutEventIdsQuery, GetScoutEventIdsQueryVariables>(client, GetScoutEventIdsDocument, variables, headers),
    ...options
  }
    )};

export const GetScoutEventsDocument = new TypedDocumentString(`
    query getScoutEvents($limit: Int, $query: EventQueryConditionInput, $timezone: String) {
  events(limit: $limit, query: $query, timezone: $timezone) {
    items {
      id
      eventName
      slug
      isFavorited
      favoriteCount
      imageUrl
      durableImageUrl
      durableThumbnailUrl
      location
      locationKeywords
      types
      categories
      highlight
      schedules {
        stage
        isDisplay
        displayStartDate
        displayEndDate
        displayIsDummy
        datePrecision
        id
        isMainSchedule
        eventStartDate
        eventStartTime
        eventEndDate
        eventEndTime
        ticketPrice
        timezone
        timezoneStatus
        applicableDaysOfWeek
        locationDetails {
          coordinates {
            lat
            lng
          }
        }
      }
    }
    hasMore
    catalogueVersion
  }
}
    `);

export const useGetScoutEventsQuery = <
      TData = GetScoutEventsQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: GetScoutEventsQueryVariables,
      options?: Omit<UseQueryOptions<GetScoutEventsQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetScoutEventsQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetScoutEventsQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['getScoutEvents'] : ['getScoutEvents', variables],
    queryFn: fetcher<GetScoutEventsQuery, GetScoutEventsQueryVariables>(client, GetScoutEventsDocument, variables, headers),
    ...options
  }
    )};

export const GetMyScoutFiltersDocument = new TypedDocumentString(`
    query getMyScoutFilters {
  myScoutFilters {
    items {
      ...ScoutFilterFields
    }
    limit
  }
}
    fragment ScoutFilterFields on ScoutFilter {
  id
  position
  types
  categories
  keyword
  time
  location {
    kind
    radiusMeters
    locationPreferenceId
    label
    coordinates {
      lat
      lng
    }
  }
  notificationRequested
  createdAt
  updatedAt
}`);

export const useGetMyScoutFiltersQuery = <
      TData = GetMyScoutFiltersQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: GetMyScoutFiltersQueryVariables,
      options?: Omit<UseQueryOptions<GetMyScoutFiltersQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetMyScoutFiltersQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetMyScoutFiltersQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['getMyScoutFilters'] : ['getMyScoutFilters', variables],
    queryFn: fetcher<GetMyScoutFiltersQuery, GetMyScoutFiltersQueryVariables>(client, GetMyScoutFiltersDocument, variables, headers),
    ...options
  }
    )};

export const CreateScoutFilterDocument = new TypedDocumentString(`
    mutation createScoutFilter($input: ScoutFilterInput!) {
  createScoutFilter(input: $input) {
    ...ScoutFilterFields
  }
}
    fragment ScoutFilterFields on ScoutFilter {
  id
  position
  types
  categories
  keyword
  time
  location {
    kind
    radiusMeters
    locationPreferenceId
    label
    coordinates {
      lat
      lng
    }
  }
  notificationRequested
  createdAt
  updatedAt
}`);

export const useCreateScoutFilterMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<CreateScoutFilterMutation, TError, CreateScoutFilterMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<CreateScoutFilterMutation, TError, CreateScoutFilterMutationVariables, TContext>(
      {
    mutationKey: ['createScoutFilter'],
    mutationFn: (variables?: CreateScoutFilterMutationVariables) => fetcher<CreateScoutFilterMutation, CreateScoutFilterMutationVariables>(client, CreateScoutFilterDocument, variables, headers)(),
    ...options
  }
    )};

export const UpdateScoutFilterDocument = new TypedDocumentString(`
    mutation updateScoutFilter($id: ID!, $input: ScoutFilterInput!) {
  updateScoutFilter(id: $id, input: $input) {
    ...ScoutFilterFields
  }
}
    fragment ScoutFilterFields on ScoutFilter {
  id
  position
  types
  categories
  keyword
  time
  location {
    kind
    radiusMeters
    locationPreferenceId
    label
    coordinates {
      lat
      lng
    }
  }
  notificationRequested
  createdAt
  updatedAt
}`);

export const useUpdateScoutFilterMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<UpdateScoutFilterMutation, TError, UpdateScoutFilterMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<UpdateScoutFilterMutation, TError, UpdateScoutFilterMutationVariables, TContext>(
      {
    mutationKey: ['updateScoutFilter'],
    mutationFn: (variables?: UpdateScoutFilterMutationVariables) => fetcher<UpdateScoutFilterMutation, UpdateScoutFilterMutationVariables>(client, UpdateScoutFilterDocument, variables, headers)(),
    ...options
  }
    )};

export const DeleteScoutFilterDocument = new TypedDocumentString(`
    mutation deleteScoutFilter($id: ID!, $action: SoftDeleteAction!) {
  deleteScoutFilter(id: $id, action: $action) {
    filter {
      ...ScoutFilterFields
    }
    interestChange
  }
}
    fragment ScoutFilterFields on ScoutFilter {
  id
  position
  types
  categories
  keyword
  time
  location {
    kind
    radiusMeters
    locationPreferenceId
    label
    coordinates {
      lat
      lng
    }
  }
  notificationRequested
  createdAt
  updatedAt
}`);

export const useDeleteScoutFilterMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<DeleteScoutFilterMutation, TError, DeleteScoutFilterMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<DeleteScoutFilterMutation, TError, DeleteScoutFilterMutationVariables, TContext>(
      {
    mutationKey: ['deleteScoutFilter'],
    mutationFn: (variables?: DeleteScoutFilterMutationVariables) => fetcher<DeleteScoutFilterMutation, DeleteScoutFilterMutationVariables>(client, DeleteScoutFilterDocument, variables, headers)(),
    ...options
  }
    )};

export const SetScoutFilterNotificationDocument = new TypedDocumentString(`
    mutation setScoutFilterNotification($id: ID!, $requested: Boolean!) {
  setScoutFilterNotification(id: $id, requested: $requested) {
    filter {
      ...ScoutFilterFields
    }
    interestChange
  }
}
    fragment ScoutFilterFields on ScoutFilter {
  id
  position
  types
  categories
  keyword
  time
  location {
    kind
    radiusMeters
    locationPreferenceId
    label
    coordinates {
      lat
      lng
    }
  }
  notificationRequested
  createdAt
  updatedAt
}`);

export const useSetScoutFilterNotificationMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<SetScoutFilterNotificationMutation, TError, SetScoutFilterNotificationMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<SetScoutFilterNotificationMutation, TError, SetScoutFilterNotificationMutationVariables, TContext>(
      {
    mutationKey: ['setScoutFilterNotification'],
    mutationFn: (variables?: SetScoutFilterNotificationMutationVariables) => fetcher<SetScoutFilterNotificationMutation, SetScoutFilterNotificationMutationVariables>(client, SetScoutFilterNotificationDocument, variables, headers)(),
    ...options
  }
    )};

export const DeleteApiKeyDocument = new TypedDocumentString(`
    mutation deleteApiKey($id: ID!, $action: SoftDeleteAction!) {
  deleteApiKey(id: $id, action: $action) {
    id
    provider
    maskedKey
    isValid
    createdAt
    updatedAt
  }
}
    `);

export const useDeleteApiKeyMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<DeleteApiKeyMutation, TError, DeleteApiKeyMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<DeleteApiKeyMutation, TError, DeleteApiKeyMutationVariables, TContext>(
      {
    mutationKey: ['deleteApiKey'],
    mutationFn: (variables?: DeleteApiKeyMutationVariables) => fetcher<DeleteApiKeyMutation, DeleteApiKeyMutationVariables>(client, DeleteApiKeyDocument, variables, headers)(),
    ...options
  }
    )};

export const UpdateUserSettingsDocument = new TypedDocumentString(`
    mutation updateUserSettings($input: UpdateUserSettingsInput!) {
  updateUserSettings(input: $input) {
    id
    hidePastEventsAfterDays
    pushNotificationsEnabled
    keepViewHistory
    personalizationEnabled
    updatedAt
  }
}
    `);

export const useUpdateUserSettingsMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<UpdateUserSettingsMutation, TError, UpdateUserSettingsMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<UpdateUserSettingsMutation, TError, UpdateUserSettingsMutationVariables, TContext>(
      {
    mutationKey: ['updateUserSettings'],
    mutationFn: (variables?: UpdateUserSettingsMutationVariables) => fetcher<UpdateUserSettingsMutation, UpdateUserSettingsMutationVariables>(client, UpdateUserSettingsDocument, variables, headers)(),
    ...options
  }
    )};

export const RegisterFcmTokenDocument = new TypedDocumentString(`
    mutation registerFcmToken($token: String!) {
  registerFcmToken(token: $token)
}
    `);

export const useRegisterFcmTokenMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<RegisterFcmTokenMutation, TError, RegisterFcmTokenMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<RegisterFcmTokenMutation, TError, RegisterFcmTokenMutationVariables, TContext>(
      {
    mutationKey: ['registerFcmToken'],
    mutationFn: (variables?: RegisterFcmTokenMutationVariables) => fetcher<RegisterFcmTokenMutation, RegisterFcmTokenMutationVariables>(client, RegisterFcmTokenDocument, variables, headers)(),
    ...options
  }
    )};

export const GetMySettingsDocument = new TypedDocumentString(`
    query getMySettings {
  mySettings {
    id
    hidePastEventsAfterDays
    pushNotificationsEnabled
    keepViewHistory
    personalizationEnabled
    personalizationAvailable
    createdAt
    updatedAt
  }
}
    `);

export const useGetMySettingsQuery = <
      TData = GetMySettingsQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: GetMySettingsQueryVariables,
      options?: Omit<UseQueryOptions<GetMySettingsQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetMySettingsQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetMySettingsQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['getMySettings'] : ['getMySettings', variables],
    queryFn: fetcher<GetMySettingsQuery, GetMySettingsQueryVariables>(client, GetMySettingsDocument, variables, headers),
    ...options
  }
    )};

export const ResetPersonalizationDocument = new TypedDocumentString(`
    mutation resetPersonalization {
  resetPersonalization
}
    `);

export const useResetPersonalizationMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<ResetPersonalizationMutation, TError, ResetPersonalizationMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<ResetPersonalizationMutation, TError, ResetPersonalizationMutationVariables, TContext>(
      {
    mutationKey: ['resetPersonalization'],
    mutationFn: (variables?: ResetPersonalizationMutationVariables) => fetcher<ResetPersonalizationMutation, ResetPersonalizationMutationVariables>(client, ResetPersonalizationDocument, variables, headers)(),
    ...options
  }
    )};

export const RemoveSubscriptionDocument = new TypedDocumentString(`
    mutation removeSubscription($id: ID!, $action: SoftDeleteAction!) {
  removeSubscription(id: $id, action: $action) {
    id
  }
}
    `);

export const useRemoveSubscriptionMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<RemoveSubscriptionMutation, TError, RemoveSubscriptionMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<RemoveSubscriptionMutation, TError, RemoveSubscriptionMutationVariables, TContext>(
      {
    mutationKey: ['removeSubscription'],
    mutationFn: (variables?: RemoveSubscriptionMutationVariables) => fetcher<RemoveSubscriptionMutation, RemoveSubscriptionMutationVariables>(client, RemoveSubscriptionDocument, variables, headers)(),
    ...options
  }
    )};

export const SetAccountDefaultLocationDocument = new TypedDocumentString(`
    mutation setAccountDefaultLocation($accountId: ID!, $input: SetAccountDefaultLocationInput!, $asModeratorCorrection: Boolean) {
  setAccountDefaultLocation(
    accountId: $accountId
    input: $input
    asModeratorCorrection: $asModeratorCorrection
  ) {
    id
    defaultLocation {
      coordinates {
        lat
        lng
      }
      formattedAddress
      placeName
      confidence
      matchType
    }
  }
}
    `);

export const useSetAccountDefaultLocationMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<SetAccountDefaultLocationMutation, TError, SetAccountDefaultLocationMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<SetAccountDefaultLocationMutation, TError, SetAccountDefaultLocationMutationVariables, TContext>(
      {
    mutationKey: ['setAccountDefaultLocation'],
    mutationFn: (variables?: SetAccountDefaultLocationMutationVariables) => fetcher<SetAccountDefaultLocationMutation, SetAccountDefaultLocationMutationVariables>(client, SetAccountDefaultLocationDocument, variables, headers)(),
    ...options
  }
    )};

export const EditAccountDefaultLocationDocument = new TypedDocumentString(`
    mutation editAccountDefaultLocation($accountId: ID!, $input: SetAccountDefaultLocationInput!, $asModeratorCorrection: Boolean) {
  editAccountDefaultLocation(
    accountId: $accountId
    input: $input
    asModeratorCorrection: $asModeratorCorrection
  ) {
    id
    defaultLocation {
      coordinates {
        lat
        lng
      }
      formattedAddress
      placeName
      confidence
      matchType
    }
    hasPendingDefaultLocationReview
  }
}
    `);

export const useEditAccountDefaultLocationMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<EditAccountDefaultLocationMutation, TError, EditAccountDefaultLocationMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<EditAccountDefaultLocationMutation, TError, EditAccountDefaultLocationMutationVariables, TContext>(
      {
    mutationKey: ['editAccountDefaultLocation'],
    mutationFn: (variables?: EditAccountDefaultLocationMutationVariables) => fetcher<EditAccountDefaultLocationMutation, EditAccountDefaultLocationMutationVariables>(client, EditAccountDefaultLocationDocument, variables, headers)(),
    ...options
  }
    )};

export const TriggerAccountScrapeDocument = new TypedDocumentString(`
    mutation triggerAccountScrape($accountId: ID!) {
  triggerAccountScrape(accountId: $accountId) {
    triggered
    isInitialScrape
  }
}
    `);

export const useTriggerAccountScrapeMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<TriggerAccountScrapeMutation, TError, TriggerAccountScrapeMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<TriggerAccountScrapeMutation, TError, TriggerAccountScrapeMutationVariables, TContext>(
      {
    mutationKey: ['triggerAccountScrape'],
    mutationFn: (variables?: TriggerAccountScrapeMutationVariables) => fetcher<TriggerAccountScrapeMutation, TriggerAccountScrapeMutationVariables>(client, TriggerAccountScrapeDocument, variables, headers)(),
    ...options
  }
    )};

export const GetMySubscriptionsDocument = new TypedDocumentString(`
    query getMySubscriptions {
  mySubscriptions {
    id
    accountId
    isNewlyAdded
    isInactive
    activityState
    latestPostAt
    createdAt
    pendingExtractionCount
    account {
      id
      accountId
      platform
      displayName
      username
      profileImageUrl
      isScrapeInProgress
      lastScrapedAt
      accountType
      accountTypeStatus
      defaultLocation {
        coordinates {
          lat
          lng
        }
        formattedAddress
        placeName
      }
      hasPendingDefaultLocationReview
    }
  }
}
    `);

export const useGetMySubscriptionsQuery = <
      TData = GetMySubscriptionsQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: GetMySubscriptionsQueryVariables,
      options?: Omit<UseQueryOptions<GetMySubscriptionsQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<GetMySubscriptionsQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<GetMySubscriptionsQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['getMySubscriptions'] : ['getMySubscriptions', variables],
    queryFn: fetcher<GetMySubscriptionsQuery, GetMySubscriptionsQueryVariables>(client, GetMySubscriptionsDocument, variables, headers),
    ...options
  }
    )};

export const ReportSystemErrorDocument = new TypedDocumentString(`
    mutation ReportSystemError($input: ReportSystemErrorInput!) {
  reportSystemError(input: $input)
}
    `);

export const useReportSystemErrorMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<ReportSystemErrorMutation, TError, ReportSystemErrorMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<ReportSystemErrorMutation, TError, ReportSystemErrorMutationVariables, TContext>(
      {
    mutationKey: ['ReportSystemError'],
    mutationFn: (variables?: ReportSystemErrorMutationVariables) => fetcher<ReportSystemErrorMutation, ReportSystemErrorMutationVariables>(client, ReportSystemErrorDocument, variables, headers)(),
    ...options
  }
    )};

export const CastVoteDocument = new TypedDocumentString(`
    mutation castVote($input: CastVoteInput!) {
  castVote(input: $input) {
    id
    userId
    accountId
    createdAt
    deletedAt
  }
}
    `);

export const useCastVoteMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<CastVoteMutation, TError, CastVoteMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<CastVoteMutation, TError, CastVoteMutationVariables, TContext>(
      {
    mutationKey: ['castVote'],
    mutationFn: (variables?: CastVoteMutationVariables) => fetcher<CastVoteMutation, CastVoteMutationVariables>(client, CastVoteDocument, variables, headers)(),
    ...options
  }
    )};

export const WithdrawVoteDocument = new TypedDocumentString(`
    mutation withdrawVote($id: ID!, $action: SoftDeleteAction!) {
  withdrawVote(id: $id, action: $action) {
    id
    deletedAt
  }
}
    `);

export const useWithdrawVoteMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<WithdrawVoteMutation, TError, WithdrawVoteMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<WithdrawVoteMutation, TError, WithdrawVoteMutationVariables, TContext>(
      {
    mutationKey: ['withdrawVote'],
    mutationFn: (variables?: WithdrawVoteMutationVariables) => fetcher<WithdrawVoteMutation, WithdrawVoteMutationVariables>(client, WithdrawVoteDocument, variables, headers)(),
    ...options
  }
    )};

export const RankedVoteAccountsDocument = new TypedDocumentString(`
    query rankedVoteAccounts($nearMe: Boolean, $locationPreferenceId: ID) {
  rankedVoteAccounts(nearMe: $nearMe, locationPreferenceId: $locationPreferenceId) {
    voteCount
    userVoteId
    profile {
      id
      platform
      accountId
      username
      displayName
      profileImageUrl
      description
    }
  }
}
    `);

export const useRankedVoteAccountsQuery = <
      TData = RankedVoteAccountsQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: RankedVoteAccountsQueryVariables,
      options?: Omit<UseQueryOptions<RankedVoteAccountsQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<RankedVoteAccountsQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<RankedVoteAccountsQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['rankedVoteAccounts'] : ['rankedVoteAccounts', variables],
    queryFn: fetcher<RankedVoteAccountsQuery, RankedVoteAccountsQueryVariables>(client, RankedVoteAccountsDocument, variables, headers),
    ...options
  }
    )};

export const VoteRegionBreakdownDocument = new TypedDocumentString(`
    query voteRegionBreakdown($accountId: ID!) {
  voteRegionBreakdown(accountId: $accountId) {
    label
    voterCount
  }
}
    `);

export const useVoteRegionBreakdownQuery = <
      TData = VoteRegionBreakdownQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables: VoteRegionBreakdownQueryVariables,
      options?: Omit<UseQueryOptions<VoteRegionBreakdownQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<VoteRegionBreakdownQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<VoteRegionBreakdownQuery, TError, TData>(
      {
    queryKey: ['voteRegionBreakdown', variables],
    queryFn: fetcher<VoteRegionBreakdownQuery, VoteRegionBreakdownQueryVariables>(client, VoteRegionBreakdownDocument, variables, headers),
    ...options
  }
    )};

export const VotedAccountSuggestionsDocument = new TypedDocumentString(`
    query votedAccountSuggestions($query: String) {
  votedAccountSuggestions(query: $query) {
    voteCount
    userVoteId
    profile {
      id
      platform
      accountId
      username
      displayName
      profileImageUrl
      description
    }
  }
}
    `);

export const useVotedAccountSuggestionsQuery = <
      TData = VotedAccountSuggestionsQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: VotedAccountSuggestionsQueryVariables,
      options?: Omit<UseQueryOptions<VotedAccountSuggestionsQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<VotedAccountSuggestionsQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<VotedAccountSuggestionsQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['votedAccountSuggestions'] : ['votedAccountSuggestions', variables],
    queryFn: fetcher<VotedAccountSuggestionsQuery, VotedAccountSuggestionsQueryVariables>(client, VotedAccountSuggestionsDocument, variables, headers),
    ...options
  }
    )};

export const RegisterEmbedDomainDocument = new TypedDocumentString(`
    mutation registerEmbedDomain($widgetId: ID!, $pattern: String!) {
  registerEmbedDomain(widgetId: $widgetId, pattern: $pattern) {
    id
    widgetId
    pattern
    createdAt
  }
}
    `);

export const useRegisterEmbedDomainMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<RegisterEmbedDomainMutation, TError, RegisterEmbedDomainMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<RegisterEmbedDomainMutation, TError, RegisterEmbedDomainMutationVariables, TContext>(
      {
    mutationKey: ['registerEmbedDomain'],
    mutationFn: (variables?: RegisterEmbedDomainMutationVariables) => fetcher<RegisterEmbedDomainMutation, RegisterEmbedDomainMutationVariables>(client, RegisterEmbedDomainDocument, variables, headers)(),
    ...options
  }
    )};

export const DeregisterEmbedDomainDocument = new TypedDocumentString(`
    mutation deregisterEmbedDomain($id: ID!, $action: SoftDeleteAction!) {
  deregisterEmbedDomain(id: $id, action: $action) {
    id
    deletedAt
  }
}
    `);

export const useDeregisterEmbedDomainMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<DeregisterEmbedDomainMutation, TError, DeregisterEmbedDomainMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<DeregisterEmbedDomainMutation, TError, DeregisterEmbedDomainMutationVariables, TContext>(
      {
    mutationKey: ['deregisterEmbedDomain'],
    mutationFn: (variables?: DeregisterEmbedDomainMutationVariables) => fetcher<DeregisterEmbedDomainMutation, DeregisterEmbedDomainMutationVariables>(client, DeregisterEmbedDomainDocument, variables, headers)(),
    ...options
  }
    )};

export const EmbedDomainsForWidgetDocument = new TypedDocumentString(`
    query embedDomainsForWidget($widgetId: ID!) {
  embedDomainsForWidget(widgetId: $widgetId) {
    id
    widgetId
    pattern
    createdAt
  }
}
    `);

export const useEmbedDomainsForWidgetQuery = <
      TData = EmbedDomainsForWidgetQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables: EmbedDomainsForWidgetQueryVariables,
      options?: Omit<UseQueryOptions<EmbedDomainsForWidgetQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<EmbedDomainsForWidgetQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<EmbedDomainsForWidgetQuery, TError, TData>(
      {
    queryKey: ['embedDomainsForWidget', variables],
    queryFn: fetcher<EmbedDomainsForWidgetQuery, EmbedDomainsForWidgetQueryVariables>(client, EmbedDomainsForWidgetDocument, variables, headers),
    ...options
  }
    )};

export const CreateWidgetDocument = new TypedDocumentString(`
    mutation createWidget($input: CreateWidgetInput!) {
  createWidget(input: $input) {
    id
    ownerUserId
    filters {
      accountId
      types
      categories
      keyword
      dateRange {
        anchor
        offsetAmount
        offsetUnit
        spanAmount
        spanUnit
      }
      dayOfWeek
      location {
        coordinates {
          lat
          lng
        }
        radiusMeters
        adminArea
      }
      venueType
      isFree
      temporalFilter
    }
    displayMode
    theme
    createdAt
  }
}
    `);

export const useCreateWidgetMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<CreateWidgetMutation, TError, CreateWidgetMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<CreateWidgetMutation, TError, CreateWidgetMutationVariables, TContext>(
      {
    mutationKey: ['createWidget'],
    mutationFn: (variables?: CreateWidgetMutationVariables) => fetcher<CreateWidgetMutation, CreateWidgetMutationVariables>(client, CreateWidgetDocument, variables, headers)(),
    ...options
  }
    )};

export const UpdateWidgetDocument = new TypedDocumentString(`
    mutation updateWidget($id: ID!, $input: UpdateWidgetInput!) {
  updateWidget(id: $id, input: $input) {
    id
    ownerUserId
    filters {
      accountId
      types
      categories
      keyword
      dateRange {
        anchor
        offsetAmount
        offsetUnit
        spanAmount
        spanUnit
      }
      dayOfWeek
      location {
        coordinates {
          lat
          lng
        }
        radiusMeters
        adminArea
      }
      venueType
      isFree
      temporalFilter
    }
    displayMode
    theme
    createdAt
  }
}
    `);

export const useUpdateWidgetMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<UpdateWidgetMutation, TError, UpdateWidgetMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<UpdateWidgetMutation, TError, UpdateWidgetMutationVariables, TContext>(
      {
    mutationKey: ['updateWidget'],
    mutationFn: (variables?: UpdateWidgetMutationVariables) => fetcher<UpdateWidgetMutation, UpdateWidgetMutationVariables>(client, UpdateWidgetDocument, variables, headers)(),
    ...options
  }
    )};

export const DeleteWidgetDocument = new TypedDocumentString(`
    mutation deleteWidget($id: ID!, $action: SoftDeleteAction!) {
  deleteWidget(id: $id, action: $action) {
    id
    deletedAt
  }
}
    `);

export const useDeleteWidgetMutation = <
      TError = unknown,
      TContext = unknown
    >(
      client: GraphQLClient,
      options?: UseMutationOptions<DeleteWidgetMutation, TError, DeleteWidgetMutationVariables, TContext>,
      headers?: RequestInit['headers']
    ) => {
    
    return useMutation<DeleteWidgetMutation, TError, DeleteWidgetMutationVariables, TContext>(
      {
    mutationKey: ['deleteWidget'],
    mutationFn: (variables?: DeleteWidgetMutationVariables) => fetcher<DeleteWidgetMutation, DeleteWidgetMutationVariables>(client, DeleteWidgetDocument, variables, headers)(),
    ...options
  }
    )};

export const MyWidgetsDocument = new TypedDocumentString(`
    query myWidgets {
  myWidgets {
    id
    ownerUserId
    filters {
      accountId
      types
      categories
      keyword
      dateRange {
        anchor
        offsetAmount
        offsetUnit
        spanAmount
        spanUnit
      }
      dayOfWeek
      location {
        coordinates {
          lat
          lng
        }
        radiusMeters
        adminArea
      }
      venueType
      isFree
      temporalFilter
    }
    displayMode
    theme
    createdAt
  }
}
    `);

export const useMyWidgetsQuery = <
      TData = MyWidgetsQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables?: MyWidgetsQueryVariables,
      options?: Omit<UseQueryOptions<MyWidgetsQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<MyWidgetsQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<MyWidgetsQuery, TError, TData>(
      {
    queryKey: variables === undefined ? ['myWidgets'] : ['myWidgets', variables],
    queryFn: fetcher<MyWidgetsQuery, MyWidgetsQueryVariables>(client, MyWidgetsDocument, variables, headers),
    ...options
  }
    )};

export const WidgetByIdDocument = new TypedDocumentString(`
    query widgetById($id: ID!) {
  widgetById(id: $id) {
    id
    filters {
      accountId
      types
      categories
      keyword
      dateRange {
        anchor
        offsetAmount
        offsetUnit
        spanAmount
        spanUnit
      }
      dayOfWeek
      location {
        coordinates {
          lat
          lng
        }
        radiusMeters
        adminArea
      }
      venueType
      isFree
      temporalFilter
    }
    displayMode
    theme
    createdAt
  }
}
    `);

export const useWidgetByIdQuery = <
      TData = WidgetByIdQuery,
      TError = unknown
    >(
      client: GraphQLClient,
      variables: WidgetByIdQueryVariables,
      options?: Omit<UseQueryOptions<WidgetByIdQuery, TError, TData>, 'queryKey'> & { queryKey?: UseQueryOptions<WidgetByIdQuery, TError, TData>['queryKey'] },
      headers?: RequestInit['headers']
    ) => {
    
    return useQuery<WidgetByIdQuery, TError, TData>(
      {
    queryKey: ['widgetById', variables],
    queryFn: fetcher<WidgetByIdQuery, WidgetByIdQueryVariables>(client, WidgetByIdDocument, variables, headers),
    ...options
  }
    )};
