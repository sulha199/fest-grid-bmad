/* eslint-disable */
import { GraphQLResolveInfo, GraphQLScalarType, GraphQLScalarTypeConfig } from 'graphql';
import { SocialMediaAccountProfileParent, SubscriptionParent, EventParent, EventLinkDescriptorParent, RegistrationOptionDescriptorParent, ReportParent, UserSettingsParent, WidgetParent, PublicWidgetParent, AIEventFilterParent, AccountVoteParent, EmbedDomainParent, RankedAccountVoteParent, CoordinatesParent, ScheduleParent, UnprocessedScraperPayloadParent, PayloadContextParent, EventGroupParent } from '../lib/graphql-mappers.js';
import { DiscoveryRefreshHandle } from '../lib/discovery/refresh-discovery-bucket.js';
import { GraphQLContext } from '../lib/auth/context.js';
export type Maybe<T> = T | null;
export type InputMaybe<T> = Maybe<T>;
export type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
export type MakeOptional<T, K extends keyof T> = Omit<T, K> & { [SubKey in K]?: Maybe<T[SubKey]> };
export type MakeMaybe<T, K extends keyof T> = Omit<T, K> & { [SubKey in K]: Maybe<T[SubKey]> };
export type MakeEmpty<T extends { [key: string]: unknown }, K extends keyof T> = { [_ in K]?: never };
export type Incremental<T> = T | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };
export type Omit<T, K extends keyof T> = Pick<T, Exclude<keyof T, K>>;
export type RequireFields<T, K extends keyof T> = Omit<T, K> & { [P in K]-?: NonNullable<T[P]> };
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

export type AccountType =
  | 'CURATOR_GUIDE'
  | 'ORGANIZER_VENUE_EVENT'
  | 'PERSONAL';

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

export type ActorRunStatus =
  | 'ABORTED'
  | 'FAILED'
  | 'PENDING'
  | 'SUCCEEDED'
  | 'TIMED_OUT';

export type ActorRunTriggerMode =
  | 'ASYNC'
  | 'SYNC';

export type ActorRunVendor =
  | 'APIFY'
  | 'BRIGHTDATA';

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

export type CorrectionSource =
  | 'ai_assisted'
  | 'manual';

export type CorrectionStatus =
  | 'applied'
  | 'awaiting_verification'
  | 'pending'
  | 'rejected';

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

export type DateAnchor =
  | 'THIS_MONTH'
  | 'THIS_WEEK'
  | 'TODAY';

export type DateOffsetUnit =
  | 'DAY'
  | 'MONTH'
  | 'WEEK';

export type DatePrecision =
  | 'day'
  | 'month';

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

export type DayOfWeek =
  | 'FRI'
  | 'MON'
  | 'SAT'
  | 'SUN'
  | 'THU'
  | 'TUE'
  | 'WED';

export type DefaultLocationChangeAction =
  | 'ACCEPT'
  | 'APPROVE'
  | 'REJECT'
  | 'REVERT';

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

export type DefaultLocationChangeRequestStatus =
  | 'ACCEPTED'
  | 'AWAITING_APPROVAL'
  | 'PENDING_REVIEW'
  | 'REJECTED'
  | 'REVERTED'
  | 'SUPERSEDED';

export type DefaultLocationChangeSource =
  | 'AI_INFERENCE'
  | 'MODERATOR'
  | 'USER';

export type DestinationKind =
  | 'DIRECT'
  | 'LINK_HUB'
  | 'SHORTENER';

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

export type DiscoveryList =
  | 'ANYTIME'
  | 'NEXT_7_DAYS'
  | 'TODAY';

export type DiscoveryRefresh = {
  __typename?: 'DiscoveryRefresh';
  bucket: DiscoveryInfo;
};


export type DiscoveryRefreshBucketArgs = {
  list: DiscoveryList;
};

export type DiscoverySource =
  | 'ANONYMOUS'
  | 'DATE'
  | 'MERGED'
  | 'OWN';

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

export type EventCategory =
  | 'ARTS_AND_CULTURE'
  | 'AUTOMOTIVE'
  | 'BUSINESS_AND_NETWORKING'
  | 'CAREER'
  | 'CHARITY_AND_CAUSES'
  | 'CIVIC_AND_COMMUNITY'
  | 'EDUCATION'
  | 'FAMILY_AND_KIDS'
  | 'FASHION_AND_BEAUTY'
  | 'FINANCE_AND_INVESTMENT'
  | 'FOOD_AND_DRINK'
  | 'GADGETS_AND_DEVICES'
  | 'HEALTH_AND_WELLNESS'
  | 'HOBBIES_AND_INTERESTS'
  | 'HOLIDAY'
  | 'HOME_AND_LIVING'
  | 'MUSIC'
  | 'NATURE_AND_ADVENTURE'
  | 'OTHER'
  | 'PARENTING'
  | 'RELIGION_AND_SPIRITUALITY'
  | 'SCIENCE_AND_ENGINEERING'
  | 'SPORTS_AND_FITNESS'
  | 'TECHNOLOGY'
  | 'TRAVEL_AND_TOURISM';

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

export type EventGroupKind =
  | 'ACTIVITY'
  | 'PROGRAMME'
  | 'SERIES';

export type EventGroupSource =
  | 'ACTIVITY_TYPE'
  | 'PROGRAMME_TITLE'
  | 'SERIES_CONTAINMENT'
  | 'SERIES_CROSS_ACCOUNT'
  | 'SERIES_EXACT';

export type EventGroupStatus =
  | 'ACTIVE'
  | 'DISSOLVED';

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

export type EventQueryConditionInput = {
  conditions?: InputMaybe<Array<EventQueryConditionInput>>;
  field?: InputMaybe<Scalars['String']['input']>;
  operator?: InputMaybe<Scalars['String']['input']>;
  value?: InputMaybe<Scalars['JSON']['input']>;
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

export type EventTierAudience =
  | 'CHILD'
  | 'GROUP'
  | 'LOCAL_RESIDENT'
  | 'MEMBER'
  | 'OTHER'
  | 'PUBLIC'
  | 'SPONSOR'
  | 'STUDENT'
  | 'VENDOR';

export type EventTierKind =
  | 'OTHER'
  | 'TIME_WINDOW'
  | 'VARIANT';

export type EventType =
  | 'ACTIVITY'
  | 'CIVIC'
  | 'COMPETITION'
  | 'EXHIBITION'
  | 'FESTIVAL'
  | 'FUNDRAISER'
  | 'GATHERING'
  | 'MARKET'
  | 'OTHER'
  | 'PERFORMANCE'
  | 'PROMOTION'
  | 'PUBLIC_SERVICE'
  | 'SEMINAR'
  | 'WORKSHOP';

export type ExtractEventDataFromUrlResult = {
  __typename?: 'ExtractEventDataFromUrlResult';
  data?: Maybe<ProposedEventCorrectionData>;
  errorCode?: Maybe<ExtractionErrorCode>;
  errorMessage?: Maybe<Scalars['String']['output']>;
  jobId?: Maybe<Scalars['ID']['output']>;
};

export type ExtractionErrorCode =
  | 'ACCOUNT_NOT_SCRAPABLE'
  | 'APPLY_FAILED'
  | 'CHAIN_IN_FLIGHT'
  | 'EXPIRED'
  | 'EXTRACTION_FAILED'
  | 'NOTHING_TO_APPLY'
  | 'NOT_FOUND'
  | 'NOT_STORED'
  | 'NO_API_KEY'
  | 'QUOTA_EXHAUSTED'
  | 'RATE_LIMITED'
  | 'SCRAPE_FAILED'
  | 'SCRAPE_IN_PROGRESS'
  | 'UNSUPPORTED_PLATFORM';

export type ExtractionJobState =
  | 'FAILED'
  | 'PENDING'
  | 'PROCESSING'
  | 'SUCCEEDED';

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

export type FeatureInterestChange =
  | 'CREATED'
  | 'REMOVED'
  | 'UNCHANGED';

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

export type FilterNodeInput = {
  child?: InputMaybe<FilterNodeInput>;
  children?: InputMaybe<Array<FilterNodeInput>>;
  field?: InputMaybe<Scalars['String']['input']>;
  op?: InputMaybe<Scalars['String']['input']>;
  value?: InputMaybe<Scalars['JSON']['input']>;
};

export type GeolocationProvider =
  | 'GEOAPIFY';

export type HighlightEntry = {
  __typename?: 'HighlightEntry';
  kind: HighlightKind;
  text: Scalars['String']['output'];
};

export type HighlightKind =
  | 'FREE'
  | 'INCLUSIONS'
  | 'PERFORMERS'
  | 'PRICE_HOOK'
  | 'PRIZE'
  | 'PROGRAMME'
  | 'PROMO'
  | 'TIERS';

export type ImageStorageOptInSource =
  | 'ACCOUNT_OWNER'
  | 'MODERATOR';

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

export type InstagramEmbedBySlugStatus =
  | 'AVAILABLE'
  | 'NOT_RESOLVABLE_FROM_SLUG'
  | 'UNAVAILABLE';

export type InstagramEmbedStatus =
  | 'AVAILABLE'
  | 'UNAVAILABLE';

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

export type JobAttemptOutcome =
  | 'EMPTY'
  | 'FAILED'
  | 'OVER_QUOTA'
  | 'SKIPPED'
  | 'SUCCEEDED'
  | 'TIMED_OUT';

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

export type JobImageRole =
  | 'COVER'
  | 'SLIDE';

export type JobImageState =
  | 'NOT_READ_EXPIRED'
  | 'NOT_READ_UNAVAILABLE'
  | 'NOT_SENT_OVER_CAP'
  | 'READ';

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

export type JobOutcomeKind =
  | 'ACCOUNT'
  | 'EVENTS'
  | 'NONE'
  | 'PREVIEW';

export type JobOwner = {
  __typename?: 'JobOwner';
  displayName?: Maybe<Scalars['String']['output']>;
};

export type JobProvider =
  | 'APIFY'
  | 'BRIGHT_DATA';

export type JobQueueInfo = {
  __typename?: 'JobQueueInfo';
  expiresAt: Scalars['DateTime']['output'];
  maxConcurrent: Scalars['Int']['output'];
  position: Scalars['Int']['output'];
};

export type JobReasonCode =
  | 'ACCOUNT_NOT_FOUND'
  | 'ACCOUNT_PRIVATE'
  | 'ACCOUNT_TYPE_NOT_SCRAPED'
  | 'CANCELLED'
  | 'CHAIN_IN_FLIGHT'
  | 'COOLDOWN'
  | 'EXTRACTION_FAILED'
  | 'GENERIC'
  | 'NO_PROVIDER_REACHABLE'
  | 'POST_NOT_FOUND'
  | 'POST_UNAVAILABLE'
  | 'PROVIDER_OVER_QUOTA'
  | 'QUOTA_EXHAUSTED'
  | 'REFRESH_DID_NOT_HEAL_IMAGES'
  | 'REFRESH_IN_PROGRESS'
  | 'SOME_POSTS_NOT_EXTRACTED'
  | 'TIMED_OUT'
  | 'VENDOR_RUN_FAILED'
  | 'WAITED_TOO_LONG';

export type JobRefreshOutcome =
  | 'COOLDOWN'
  | 'IN_FLIGHT'
  | 'NOT_NEEDED'
  | 'NOT_SCRAPED'
  | 'NO_PROVIDER_REACHABLE'
  | 'POST_UNAVAILABLE'
  | 'PROVIDER_OVER_QUOTA'
  | 'REFRESHED'
  | 'TIMED_OUT';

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

export type JobStartErrorCode =
  | 'COOLDOWN'
  | 'JOB_QUEUE_FULL'
  | 'JOB_START_FAILED'
  | 'SUBSCRIPTION_CAP_REACHED';

export type JobStatus =
  | 'EXPIRED'
  | 'FAILED'
  | 'QUEUED'
  | 'RUNNING'
  | 'SUCCEEDED'
  | 'SUCCEEDED_WITH_LIMITS'
  | 'WAITING';

export type JobStep = {
  __typename?: 'JobStep';
  done?: Maybe<Scalars['Int']['output']>;
  key: Scalars['String']['output'];
  state: JobStepState;
  total?: Maybe<Scalars['Int']['output']>;
};

export type JobStepState =
  | 'CURRENT'
  | 'DONE'
  | 'PENDING'
  | 'SKIPPED';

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

export type JobSubjectKind =
  | 'ACCOUNT'
  | 'NONE'
  | 'POST'
  | 'POSTS';

export type JobTrigger =
  | 'SYSTEM'
  | 'USER';

export type JobType =
  | 'ACCOUNT_REFRESH'
  | 'ADMIN_OPERATION'
  | 'CORRECTION'
  | 'EXTRACT_FROM_URL'
  | 'EXTRACT_SELECTED_POSTS'
  | 'OTHER'
  | 'PROFILE_LOOKUP'
  | 'REEXTRACT_REFRESH'
  | 'SUBSCRIBE';

export type JobWaitingFor =
  | 'EXTRACTION_QUEUE'
  | 'RESULT_FROM_PROVIDER'
  | 'RETRY_AT';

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

export type JobsScope =
  | 'ALL_USERS'
  | 'MINE';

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

export type OutboundLinkBlockKind =
  | 'HOST'
  | 'LINK';

export type OutboundLinkOutcome =
  | 'RATE_LIMITED'
  | 'REDIRECT'
  | 'UNAVAILABLE';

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
export type PostEventsCompleteness =
  | 'COMPLETE'
  | 'IN_PROGRESS'
  | 'PARTIAL';

/**
 * Where a post is in extraction (PRD 3.10). Derived from the post's state, never edited. Only PENDING and
 * ATTEMPT_FAILED posts can be selected for extraction. ATTEMPT_FAILED (AD-52): an extraction attempt failed and no
 * job is running; `extractionNextAttemptAt` says when the automatic retry is due, and is null once retries are spent
 * or cannot help.
 */
export type PostExtractionStatus =
  | 'ATTEMPT_FAILED'
  | 'EXTRACTING'
  | 'NOT_EVENT'
  | 'PENDING'
  | 'PROMOTED'
  | 'QUEUED';

export type PostGroupingReason =
  | 'DEPENDENT_STAGES'
  | 'PROGRAM_LINEUP'
  | 'ROUNDUP'
  | 'SEPARATE_EVENTS'
  | 'SINGLE_EVENT';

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

export type ReextractionDedupTier =
  | 'HIGH'
  | 'LOW'
  | 'MID'
  | 'NONE';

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

export type RegistrationContactRevealOutcome =
  | 'RATE_LIMITED'
  | 'REVEALED'
  | 'UNAVAILABLE';

export type RegistrationMessageLocale =
  | 'EN'
  | 'ID';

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

export type RegistrationOptionSource =
  | 'CAPTION'
  | 'IMAGE'
  | 'QR';

export type RegistrationOptionType =
  | 'CONTACT'
  | 'FILE'
  | 'LINK'
  | 'PHONE'
  | 'WHATSAPP';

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

export type ReportOutcome =
  | 'dismissed'
  | 'upheld';

export type ReportReason =
  | 'cancelled'
  | 'dangerous'
  | 'personal';

export type ReportStatus =
  | 'dismissed'
  | 'pending'
  | 'upheld';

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

export type RetryJobOutcome =
  | 'REFUSED'
  | 'REUSED'
  | 'STARTED';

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

export type ScheduleStage =
  | 'announcement'
  | 'event'
  | 'other'
  | 'preparation'
  | 'registration'
  | 'submission';

export type ScheduleTimezoneStatus =
  | 'NEEDS_CLARIFICATION'
  | 'RESOLVED';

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

export type ScoutLocationKind =
  | 'CURRENT_POSITION'
  | 'PICKED_PLACE'
  | 'SAVED_LOCATION';

export type ScoutTimeWindow =
  | 'NEXT_7_DAYS'
  | 'THIS_MONTH'
  | 'THIS_WEEKEND'
  | 'TODAY';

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

export type SoftDeleteAction =
  | 'DELETE'
  | 'RESTORE';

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

export type SubscriptionActivityState =
  | 'ACTIVE'
  | 'INACTIVE'
  | 'NEVER_SCRAPED'
  | 'SCRAPE_IN_PROGRESS'
  | 'SCRAPE_STALE';

export type SuggestedEventMatch = {
  __typename?: 'SuggestedEventMatch';
  candidateEvent: Event;
  createdAt: Scalars['String']['output'];
  event: Event;
  id: Scalars['ID']['output'];
  score: Scalars['Float']['output'];
  status: SuggestedEventMatchStatus;
};

export type SuggestedEventMatchAction =
  | 'ACCEPT'
  | 'REJECT';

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

export type SuggestedEventMatchStatus =
  | 'accepted'
  | 'expired'
  | 'pending'
  | 'rejected';

export type TemporalFilter =
  | 'NEXT_7_DAYS'
  | 'TODAY'
  | 'UPCOMING';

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

export type UnprocessedPayloadSource =
  | 'APIFY'
  | 'BRIGHTDATA'
  | 'GEMINI';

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

export type WidgetDisplayMode =
  | 'CALENDAR'
  | 'CARD';

export type WidgetTheme =
  | 'DARK'
  | 'LIGHT';

export type WithIndex<TObject> = TObject & Record<string, any>;
export type ResolversObject<TObject> = WithIndex<TObject>;

export type ResolverTypeWrapper<T> = Promise<T> | T;


export type ResolverWithResolve<TResult, TParent, TContext, TArgs> = {
  resolve: ResolverFn<TResult, TParent, TContext, TArgs>;
};
export type Resolver<TResult, TParent = {}, TContext = {}, TArgs = {}> = ResolverFn<TResult, TParent, TContext, TArgs> | ResolverWithResolve<TResult, TParent, TContext, TArgs>;

export type ResolverFn<TResult, TParent, TContext, TArgs> = (
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => Promise<TResult> | TResult;

export type SubscriptionSubscribeFn<TResult, TParent, TContext, TArgs> = (
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => AsyncIterable<TResult> | Promise<AsyncIterable<TResult>>;

export type SubscriptionResolveFn<TResult, TParent, TContext, TArgs> = (
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => TResult | Promise<TResult>;

export interface SubscriptionSubscriberObject<TResult, TKey extends string, TParent, TContext, TArgs> {
  subscribe: SubscriptionSubscribeFn<{ [key in TKey]: TResult }, TParent, TContext, TArgs>;
  resolve?: SubscriptionResolveFn<TResult, { [key in TKey]: TResult }, TContext, TArgs>;
}

export interface SubscriptionResolverObject<TResult, TParent, TContext, TArgs> {
  subscribe: SubscriptionSubscribeFn<any, TParent, TContext, TArgs>;
  resolve: SubscriptionResolveFn<TResult, any, TContext, TArgs>;
}

export type SubscriptionObject<TResult, TKey extends string, TParent, TContext, TArgs> =
  | SubscriptionSubscriberObject<TResult, TKey, TParent, TContext, TArgs>
  | SubscriptionResolverObject<TResult, TParent, TContext, TArgs>;

export type SubscriptionResolver<TResult, TKey extends string, TParent = {}, TContext = {}, TArgs = {}> =
  | ((...args: any[]) => SubscriptionObject<TResult, TKey, TParent, TContext, TArgs>)
  | SubscriptionObject<TResult, TKey, TParent, TContext, TArgs>;

export type TypeResolveFn<TTypes, TParent = {}, TContext = {}> = (
  parent: TParent,
  context: TContext,
  info: GraphQLResolveInfo
) => Maybe<TTypes> | Promise<Maybe<TTypes>>;

export type IsTypeOfResolverFn<T = {}, TContext = {}> = (obj: T, context: TContext, info: GraphQLResolveInfo) => boolean | Promise<boolean>;

export type NextResolverFn<T> = () => Promise<T>;

export type DirectiveResolverFn<TResult = {}, TParent = {}, TContext = {}, TArgs = {}> = (
  next: NextResolverFn<TResult>,
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => TResult | Promise<TResult>;



/** Mapping between all available schema types and the resolvers types */
export type ResolversTypes = ResolversObject<{
  AIEventFilter: ResolverTypeWrapper<AIEventFilterParent>;
  AcceptConsentInput: AcceptConsentInput;
  AccountType: AccountType;
  AccountTypeClassificationReview: ResolverTypeWrapper<Omit<AccountTypeClassificationReview, 'account'> & { account: ResolversTypes['SocialMediaAccountProfile'] }>;
  AccountVote: ResolverTypeWrapper<AccountVoteParent>;
  ActorRunConnection: ResolverTypeWrapper<ActorRunConnection>;
  ActorRunEdge: ResolverTypeWrapper<ActorRunEdge>;
  ActorRunFilters: ActorRunFilters;
  ActorRunStatus: ActorRunStatus;
  ActorRunTriggerMode: ActorRunTriggerMode;
  ActorRunVendor: ActorRunVendor;
  AddOutboundLinkBlockInput: AddOutboundLinkBlockInput;
  AddressSuggestion: ResolverTypeWrapper<AddressSuggestion>;
  ApiKey: ResolverTypeWrapper<ApiKey>;
  ApplyPostReextractionResult: ResolverTypeWrapper<ApplyPostReextractionResult>;
  ApplyReextractionEventRef: ResolverTypeWrapper<ApplyReextractionEventRef>;
  ApplyReextractionPlacedEvent: ResolverTypeWrapper<ApplyReextractionPlacedEvent>;
  ApplyReextractionSummary: ResolverTypeWrapper<ApplyReextractionSummary>;
  Boolean: ResolverTypeWrapper<Scalars['Boolean']['output']>;
  CalendarAdditionChangeInput: CalendarAdditionChangeInput;
  CastVoteInput: CastVoteInput;
  ConsentStatus: ResolverTypeWrapper<ConsentStatus>;
  Coordinates: ResolverTypeWrapper<CoordinatesParent>;
  CoordinatesInput: CoordinatesInput;
  Correction: ResolverTypeWrapper<Correction>;
  CorrectionSource: CorrectionSource;
  CorrectionStatus: CorrectionStatus;
  CreateApiKeyInput: CreateApiKeyInput;
  CreateUserLocationInput: CreateUserLocationInput;
  CreateWidgetInput: CreateWidgetInput;
  DateAnchor: DateAnchor;
  DateOffsetUnit: DateOffsetUnit;
  DatePrecision: DatePrecision;
  DateRangeFilter: ResolverTypeWrapper<DateRangeFilter>;
  DateRangeFilterInput: DateRangeFilterInput;
  DateTime: ResolverTypeWrapper<Scalars['DateTime']['output']>;
  DayOfWeek: DayOfWeek;
  DefaultLocationChangeAction: DefaultLocationChangeAction;
  DefaultLocationChangeRequest: ResolverTypeWrapper<Omit<DefaultLocationChangeRequest, 'account' | 'newLocation' | 'previousLocation'> & { account: ResolversTypes['SocialMediaAccountProfile'], newLocation: ResolversTypes['LocationDetails'], previousLocation?: Maybe<ResolversTypes['LocationDetails']> }>;
  DefaultLocationChangeRequestStatus: DefaultLocationChangeRequestStatus;
  DefaultLocationChangeSource: DefaultLocationChangeSource;
  DestinationKind: DestinationKind;
  DiscoveryInfo: ResolverTypeWrapper<DiscoveryInfo>;
  DiscoveryInput: DiscoveryInput;
  DiscoveryList: DiscoveryList;
  DiscoveryRefresh: ResolverTypeWrapper<DiscoveryRefreshHandle>;
  DiscoverySource: DiscoverySource;
  EmbedDomain: ResolverTypeWrapper<EmbedDomainParent>;
  Event: ResolverTypeWrapper<EventParent>;
  EventCategory: EventCategory;
  EventConnection: ResolverTypeWrapper<Omit<EventConnection, 'items'> & { items: Array<ResolversTypes['Event']> }>;
  EventFilter: ResolverTypeWrapper<Omit<EventFilter, 'location'> & { location?: Maybe<ResolversTypes['LocationFilter']> }>;
  EventFilterInput: EventFilterInput;
  EventGroup: ResolverTypeWrapper<EventGroupParent>;
  EventGroupConnection: ResolverTypeWrapper<Omit<EventGroupConnection, 'edges'> & { edges: Array<ResolversTypes['EventGroupEdge']> }>;
  EventGroupEdge: ResolverTypeWrapper<Omit<EventGroupEdge, 'node'> & { node: ResolversTypes['EventGroup'] }>;
  EventGroupKind: EventGroupKind;
  EventGroupSource: EventGroupSource;
  EventGroupStatus: EventGroupStatus;
  EventLink: ResolverTypeWrapper<EventLink>;
  EventLinkDescriptor: ResolverTypeWrapper<EventLinkDescriptorParent>;
  EventLinkInput: EventLinkInput;
  EventQueryConditionInput: EventQueryConditionInput;
  EventSourcePost: ResolverTypeWrapper<Omit<EventSourcePost, 'account' | 'coauthors'> & { account?: Maybe<ResolversTypes['SocialMediaAccountProfile']>, coauthors: Array<ResolversTypes['SocialMediaAccountProfile']> }>;
  EventTier: ResolverTypeWrapper<EventTier>;
  EventTierAudience: EventTierAudience;
  EventTierKind: EventTierKind;
  EventType: EventType;
  ExtractEventDataFromUrlResult: ResolverTypeWrapper<ExtractEventDataFromUrlResult>;
  ExtractionErrorCode: ExtractionErrorCode;
  ExtractionJobState: ExtractionJobState;
  ExtractionJobStatus: ResolverTypeWrapper<ExtractionJobStatus>;
  ExtractionQuota: ResolverTypeWrapper<ExtractionQuota>;
  FeatureInterestChange: FeatureInterestChange;
  FeatureInterestResult: ResolverTypeWrapper<FeatureInterestResult>;
  FilterNode: ResolverTypeWrapper<FilterNode>;
  FilterNodeInput: FilterNodeInput;
  Float: ResolverTypeWrapper<Scalars['Float']['output']>;
  GeolocationProvider: GeolocationProvider;
  HighlightEntry: ResolverTypeWrapper<HighlightEntry>;
  HighlightKind: HighlightKind;
  ID: ResolverTypeWrapper<Scalars['ID']['output']>;
  ImageStorageOptInSource: ImageStorageOptInSource;
  InstagramEmbed: ResolverTypeWrapper<InstagramEmbed>;
  InstagramEmbedBySlug: ResolverTypeWrapper<InstagramEmbedBySlug>;
  InstagramEmbedBySlugStatus: InstagramEmbedBySlugStatus;
  InstagramEmbedStatus: InstagramEmbedStatus;
  Int: ResolverTypeWrapper<Scalars['Int']['output']>;
  JSON: ResolverTypeWrapper<Scalars['JSON']['output']>;
  Job: ResolverTypeWrapper<Job>;
  JobAttempt: ResolverTypeWrapper<JobAttempt>;
  JobAttemptOutcome: JobAttemptOutcome;
  JobConnection: ResolverTypeWrapper<JobConnection>;
  JobEdge: ResolverTypeWrapper<JobEdge>;
  JobImage: ResolverTypeWrapper<JobImage>;
  JobImageRole: JobImageRole;
  JobImageState: JobImageState;
  JobModeratorDetails: ResolverTypeWrapper<JobModeratorDetails>;
  JobOutcome: ResolverTypeWrapper<JobOutcome>;
  JobOutcomeKind: JobOutcomeKind;
  JobOwner: ResolverTypeWrapper<JobOwner>;
  JobProvider: JobProvider;
  JobQueueInfo: ResolverTypeWrapper<JobQueueInfo>;
  JobReasonCode: JobReasonCode;
  JobRefreshOutcome: JobRefreshOutcome;
  JobRefreshReport: ResolverTypeWrapper<JobRefreshReport>;
  JobStartErrorCode: JobStartErrorCode;
  JobStatus: JobStatus;
  JobStep: ResolverTypeWrapper<JobStep>;
  JobStepState: JobStepState;
  JobSubject: ResolverTypeWrapper<JobSubject>;
  JobSubjectInput: JobSubjectInput;
  JobSubjectKind: JobSubjectKind;
  JobTrigger: JobTrigger;
  JobType: JobType;
  JobWaitingFor: JobWaitingFor;
  JobWaitingInfo: ResolverTypeWrapper<JobWaitingInfo>;
  JobsFilter: JobsFilter;
  JobsScope: JobsScope;
  LocationDetails: ResolverTypeWrapper<Omit<LocationDetails, 'coordinates'> & { coordinates: ResolversTypes['Coordinates'] }>;
  LocationFilter: ResolverTypeWrapper<Omit<LocationFilter, 'coordinates'> & { coordinates?: Maybe<ResolversTypes['Coordinates']> }>;
  LocationFilterInput: LocationFilterInput;
  Me: ResolverTypeWrapper<Me>;
  ModeratorAccountProfileFilters: ModeratorAccountProfileFilters;
  Mutation: ResolverTypeWrapper<{}>;
  OutboundLinkBlock: ResolverTypeWrapper<OutboundLinkBlock>;
  OutboundLinkBlockKind: OutboundLinkBlockKind;
  OutboundLinkOutcome: OutboundLinkOutcome;
  OutboundLinkResolution: ResolverTypeWrapper<OutboundLinkResolution>;
  PageInfo: ResolverTypeWrapper<PageInfo>;
  ParserVersion: ResolverTypeWrapper<ParserVersion>;
  PayloadContext: ResolverTypeWrapper<PayloadContextParent>;
  Post: ResolverTypeWrapper<Post>;
  PostConnection: ResolverTypeWrapper<PostConnection>;
  PostEventsCompleteness: PostEventsCompleteness;
  PostExtractionStatus: PostExtractionStatus;
  PostGroupingReason: PostGroupingReason;
  PostReextractionPreview: ResolverTypeWrapper<PostReextractionPreview>;
  PostReextractionPreviewStatus: ResolverTypeWrapper<PostReextractionPreviewStatus>;
  ProposedEventCorrectionData: ResolverTypeWrapper<ProposedEventCorrectionData>;
  ProposedEventCorrectionInput: ProposedEventCorrectionInput;
  ProposedScheduleCorrectionData: ResolverTypeWrapper<ProposedScheduleCorrectionData>;
  ProposedScheduleCorrectionInput: ProposedScheduleCorrectionInput;
  PublicWidget: ResolverTypeWrapper<PublicWidgetParent>;
  Query: ResolverTypeWrapper<{}>;
  RankedAccountVote: ResolverTypeWrapper<RankedAccountVoteParent>;
  ReextractionDedupTier: ReextractionDedupTier;
  ReextractionPreviewDedup: ResolverTypeWrapper<ReextractionPreviewDedup>;
  ReextractionPreviewEvent: ResolverTypeWrapper<ReextractionPreviewEvent>;
  ReextractionPreviewLink: ResolverTypeWrapper<ReextractionPreviewLink>;
  ReextractionPreviewRegistrationOption: ResolverTypeWrapper<ReextractionPreviewRegistrationOption>;
  ReextractionPreviewSchedule: ResolverTypeWrapper<ReextractionPreviewSchedule>;
  RegionVoteBucket: ResolverTypeWrapper<RegionVoteBucket>;
  RegistrationContactReveal: ResolverTypeWrapper<RegistrationContactReveal>;
  RegistrationContactRevealOutcome: RegistrationContactRevealOutcome;
  RegistrationMessageLocale: RegistrationMessageLocale;
  RegistrationOptionDescriptor: ResolverTypeWrapper<RegistrationOptionDescriptorParent>;
  RegistrationOptionSource: RegistrationOptionSource;
  RegistrationOptionType: RegistrationOptionType;
  RelatedEventGroup: ResolverTypeWrapper<RelatedEventGroup>;
  ReplayActorRunResult: ResolverTypeWrapper<ReplayActorRunResult>;
  Report: ResolverTypeWrapper<ReportParent>;
  ReportOutcome: ReportOutcome;
  ReportReason: ReportReason;
  ReportStatus: ReportStatus;
  ReportSystemErrorInput: ReportSystemErrorInput;
  ReprocessResult: ResolverTypeWrapper<ReprocessResult>;
  ResolveScheduleTimezoneResult: ResolverTypeWrapper<ResolveScheduleTimezoneResult>;
  ResolvedAIEventFilterResult: ResolverTypeWrapper<Omit<ResolvedAiEventFilterResult, 'resolvedFilter'> & { resolvedFilter: ResolversTypes['EventFilter'] }>;
  RetryJobOutcome: RetryJobOutcome;
  RetryJobResult: ResolverTypeWrapper<RetryJobResult>;
  Schedule: ResolverTypeWrapper<ScheduleParent>;
  ScheduleStage: ScheduleStage;
  ScheduleTimezoneStatus: ScheduleTimezoneStatus;
  ScoutFilter: ResolverTypeWrapper<Omit<ScoutFilter, 'location'> & { location?: Maybe<ResolversTypes['ScoutFilterLocation']> }>;
  ScoutFilterChange: ResolverTypeWrapper<Omit<ScoutFilterChange, 'filter'> & { filter: ResolversTypes['ScoutFilter'] }>;
  ScoutFilterInput: ScoutFilterInput;
  ScoutFilterList: ResolverTypeWrapper<Omit<ScoutFilterList, 'items'> & { items: Array<ResolversTypes['ScoutFilter']> }>;
  ScoutFilterLocation: ResolverTypeWrapper<Omit<ScoutFilterLocation, 'coordinates'> & { coordinates?: Maybe<ResolversTypes['Coordinates']> }>;
  ScoutFilterLocationInput: ScoutFilterLocationInput;
  ScoutLocationKind: ScoutLocationKind;
  ScoutTimeWindow: ScoutTimeWindow;
  ScraperActorRun: ResolverTypeWrapper<ScraperActorRun>;
  SetAccountDefaultLocationInput: SetAccountDefaultLocationInput;
  SocialMediaAccountProfile: ResolverTypeWrapper<SocialMediaAccountProfileParent>;
  SocialMediaAccountProfileConnection: ResolverTypeWrapper<Omit<SocialMediaAccountProfileConnection, 'edges'> & { edges: Array<ResolversTypes['SocialMediaAccountProfileEdge']> }>;
  SocialMediaAccountProfileEdge: ResolverTypeWrapper<Omit<SocialMediaAccountProfileEdge, 'node'> & { node: ResolversTypes['SocialMediaAccountProfile'] }>;
  SoftDeleteAction: SoftDeleteAction;
  StartPostReextractionPreviewResult: ResolverTypeWrapper<StartPostReextractionPreviewResult>;
  String: ResolverTypeWrapper<Scalars['String']['output']>;
  SubscribeToAccountInput: SubscribeToAccountInput;
  SubscribeToAccountResult: ResolverTypeWrapper<Omit<SubscribeToAccountResult, 'subscription'> & { subscription: ResolversTypes['Subscription'] }>;
  Subscription: ResolverTypeWrapper<{}>;
  SubscriptionActivityState: SubscriptionActivityState;
  SuggestedEventMatch: ResolverTypeWrapper<Omit<SuggestedEventMatch, 'candidateEvent' | 'event'> & { candidateEvent: ResolversTypes['Event'], event: ResolversTypes['Event'] }>;
  SuggestedEventMatchAction: SuggestedEventMatchAction;
  SuggestedEventMatchConnection: ResolverTypeWrapper<Omit<SuggestedEventMatchConnection, 'edges'> & { edges: Array<ResolversTypes['SuggestedEventMatchEdge']> }>;
  SuggestedEventMatchEdge: ResolverTypeWrapper<Omit<SuggestedEventMatchEdge, 'node'> & { node: ResolversTypes['SuggestedEventMatch'] }>;
  SuggestedEventMatchResolution: ResolverTypeWrapper<Omit<SuggestedEventMatchResolution, 'suggestion'> & { suggestion: ResolversTypes['SuggestedEventMatch'] }>;
  SuggestedEventMatchStatus: SuggestedEventMatchStatus;
  TemporalFilter: TemporalFilter;
  ToggleCalendarAdditionResult: ResolverTypeWrapper<ToggleCalendarAdditionResult>;
  ToggleFavoriteResult: ResolverTypeWrapper<ToggleFavoriteResult>;
  TriggerAccountScrapeResult: ResolverTypeWrapper<TriggerAccountScrapeResult>;
  UnprocessedPayloadConnection: ResolverTypeWrapper<Omit<UnprocessedPayloadConnection, 'edges'> & { edges: Array<ResolversTypes['UnprocessedPayloadEdge']> }>;
  UnprocessedPayloadEdge: ResolverTypeWrapper<Omit<UnprocessedPayloadEdge, 'node'> & { node: ResolversTypes['UnprocessedScraperPayload'] }>;
  UnprocessedPayloadFilters: UnprocessedPayloadFilters;
  UnprocessedPayloadSource: UnprocessedPayloadSource;
  UnprocessedScraperPayload: ResolverTypeWrapper<UnprocessedScraperPayloadParent>;
  UpdateUserLocationInput: UpdateUserLocationInput;
  UpdateUserSettingsInput: UpdateUserSettingsInput;
  UpdateWidgetInput: UpdateWidgetInput;
  UserLocation: ResolverTypeWrapper<Omit<UserLocation, 'locationDetails'> & { locationDetails: ResolversTypes['LocationDetails'] }>;
  UserSettings: ResolverTypeWrapper<UserSettingsParent>;
  ValidationError: ResolverTypeWrapper<ValidationError>;
  ValidationErrorDetail: ResolverTypeWrapper<ValidationErrorDetail>;
  Widget: ResolverTypeWrapper<WidgetParent>;
  WidgetDisplayMode: WidgetDisplayMode;
  WidgetTheme: WidgetTheme;
}>;

/** Mapping between all available schema types and the resolvers parents */
export type ResolversParentTypes = ResolversObject<{
  AIEventFilter: AIEventFilterParent;
  AcceptConsentInput: AcceptConsentInput;
  AccountTypeClassificationReview: Omit<AccountTypeClassificationReview, 'account'> & { account: ResolversParentTypes['SocialMediaAccountProfile'] };
  AccountVote: AccountVoteParent;
  ActorRunConnection: ActorRunConnection;
  ActorRunEdge: ActorRunEdge;
  ActorRunFilters: ActorRunFilters;
  AddOutboundLinkBlockInput: AddOutboundLinkBlockInput;
  AddressSuggestion: AddressSuggestion;
  ApiKey: ApiKey;
  ApplyPostReextractionResult: ApplyPostReextractionResult;
  ApplyReextractionEventRef: ApplyReextractionEventRef;
  ApplyReextractionPlacedEvent: ApplyReextractionPlacedEvent;
  ApplyReextractionSummary: ApplyReextractionSummary;
  Boolean: Scalars['Boolean']['output'];
  CalendarAdditionChangeInput: CalendarAdditionChangeInput;
  CastVoteInput: CastVoteInput;
  ConsentStatus: ConsentStatus;
  Coordinates: CoordinatesParent;
  CoordinatesInput: CoordinatesInput;
  Correction: Correction;
  CreateApiKeyInput: CreateApiKeyInput;
  CreateUserLocationInput: CreateUserLocationInput;
  CreateWidgetInput: CreateWidgetInput;
  DateRangeFilter: DateRangeFilter;
  DateRangeFilterInput: DateRangeFilterInput;
  DateTime: Scalars['DateTime']['output'];
  DefaultLocationChangeRequest: Omit<DefaultLocationChangeRequest, 'account' | 'newLocation' | 'previousLocation'> & { account: ResolversParentTypes['SocialMediaAccountProfile'], newLocation: ResolversParentTypes['LocationDetails'], previousLocation?: Maybe<ResolversParentTypes['LocationDetails']> };
  DiscoveryInfo: DiscoveryInfo;
  DiscoveryInput: DiscoveryInput;
  DiscoveryRefresh: DiscoveryRefreshHandle;
  EmbedDomain: EmbedDomainParent;
  Event: EventParent;
  EventConnection: Omit<EventConnection, 'items'> & { items: Array<ResolversParentTypes['Event']> };
  EventFilter: Omit<EventFilter, 'location'> & { location?: Maybe<ResolversParentTypes['LocationFilter']> };
  EventFilterInput: EventFilterInput;
  EventGroup: EventGroupParent;
  EventGroupConnection: Omit<EventGroupConnection, 'edges'> & { edges: Array<ResolversParentTypes['EventGroupEdge']> };
  EventGroupEdge: Omit<EventGroupEdge, 'node'> & { node: ResolversParentTypes['EventGroup'] };
  EventLink: EventLink;
  EventLinkDescriptor: EventLinkDescriptorParent;
  EventLinkInput: EventLinkInput;
  EventQueryConditionInput: EventQueryConditionInput;
  EventSourcePost: Omit<EventSourcePost, 'account' | 'coauthors'> & { account?: Maybe<ResolversParentTypes['SocialMediaAccountProfile']>, coauthors: Array<ResolversParentTypes['SocialMediaAccountProfile']> };
  EventTier: EventTier;
  ExtractEventDataFromUrlResult: ExtractEventDataFromUrlResult;
  ExtractionJobStatus: ExtractionJobStatus;
  ExtractionQuota: ExtractionQuota;
  FeatureInterestResult: FeatureInterestResult;
  FilterNode: FilterNode;
  FilterNodeInput: FilterNodeInput;
  Float: Scalars['Float']['output'];
  HighlightEntry: HighlightEntry;
  ID: Scalars['ID']['output'];
  InstagramEmbed: InstagramEmbed;
  InstagramEmbedBySlug: InstagramEmbedBySlug;
  Int: Scalars['Int']['output'];
  JSON: Scalars['JSON']['output'];
  Job: Job;
  JobAttempt: JobAttempt;
  JobConnection: JobConnection;
  JobEdge: JobEdge;
  JobImage: JobImage;
  JobModeratorDetails: JobModeratorDetails;
  JobOutcome: JobOutcome;
  JobOwner: JobOwner;
  JobQueueInfo: JobQueueInfo;
  JobRefreshReport: JobRefreshReport;
  JobStep: JobStep;
  JobSubject: JobSubject;
  JobSubjectInput: JobSubjectInput;
  JobWaitingInfo: JobWaitingInfo;
  JobsFilter: JobsFilter;
  LocationDetails: Omit<LocationDetails, 'coordinates'> & { coordinates: ResolversParentTypes['Coordinates'] };
  LocationFilter: Omit<LocationFilter, 'coordinates'> & { coordinates?: Maybe<ResolversParentTypes['Coordinates']> };
  LocationFilterInput: LocationFilterInput;
  Me: Me;
  ModeratorAccountProfileFilters: ModeratorAccountProfileFilters;
  Mutation: {};
  OutboundLinkBlock: OutboundLinkBlock;
  OutboundLinkResolution: OutboundLinkResolution;
  PageInfo: PageInfo;
  ParserVersion: ParserVersion;
  PayloadContext: PayloadContextParent;
  Post: Post;
  PostConnection: PostConnection;
  PostReextractionPreview: PostReextractionPreview;
  PostReextractionPreviewStatus: PostReextractionPreviewStatus;
  ProposedEventCorrectionData: ProposedEventCorrectionData;
  ProposedEventCorrectionInput: ProposedEventCorrectionInput;
  ProposedScheduleCorrectionData: ProposedScheduleCorrectionData;
  ProposedScheduleCorrectionInput: ProposedScheduleCorrectionInput;
  PublicWidget: PublicWidgetParent;
  Query: {};
  RankedAccountVote: RankedAccountVoteParent;
  ReextractionPreviewDedup: ReextractionPreviewDedup;
  ReextractionPreviewEvent: ReextractionPreviewEvent;
  ReextractionPreviewLink: ReextractionPreviewLink;
  ReextractionPreviewRegistrationOption: ReextractionPreviewRegistrationOption;
  ReextractionPreviewSchedule: ReextractionPreviewSchedule;
  RegionVoteBucket: RegionVoteBucket;
  RegistrationContactReveal: RegistrationContactReveal;
  RegistrationOptionDescriptor: RegistrationOptionDescriptorParent;
  RelatedEventGroup: RelatedEventGroup;
  ReplayActorRunResult: ReplayActorRunResult;
  Report: ReportParent;
  ReportSystemErrorInput: ReportSystemErrorInput;
  ReprocessResult: ReprocessResult;
  ResolveScheduleTimezoneResult: ResolveScheduleTimezoneResult;
  ResolvedAIEventFilterResult: Omit<ResolvedAiEventFilterResult, 'resolvedFilter'> & { resolvedFilter: ResolversParentTypes['EventFilter'] };
  RetryJobResult: RetryJobResult;
  Schedule: ScheduleParent;
  ScoutFilter: Omit<ScoutFilter, 'location'> & { location?: Maybe<ResolversParentTypes['ScoutFilterLocation']> };
  ScoutFilterChange: Omit<ScoutFilterChange, 'filter'> & { filter: ResolversParentTypes['ScoutFilter'] };
  ScoutFilterInput: ScoutFilterInput;
  ScoutFilterList: Omit<ScoutFilterList, 'items'> & { items: Array<ResolversParentTypes['ScoutFilter']> };
  ScoutFilterLocation: Omit<ScoutFilterLocation, 'coordinates'> & { coordinates?: Maybe<ResolversParentTypes['Coordinates']> };
  ScoutFilterLocationInput: ScoutFilterLocationInput;
  ScraperActorRun: ScraperActorRun;
  SetAccountDefaultLocationInput: SetAccountDefaultLocationInput;
  SocialMediaAccountProfile: SocialMediaAccountProfileParent;
  SocialMediaAccountProfileConnection: Omit<SocialMediaAccountProfileConnection, 'edges'> & { edges: Array<ResolversParentTypes['SocialMediaAccountProfileEdge']> };
  SocialMediaAccountProfileEdge: Omit<SocialMediaAccountProfileEdge, 'node'> & { node: ResolversParentTypes['SocialMediaAccountProfile'] };
  StartPostReextractionPreviewResult: StartPostReextractionPreviewResult;
  String: Scalars['String']['output'];
  SubscribeToAccountInput: SubscribeToAccountInput;
  SubscribeToAccountResult: Omit<SubscribeToAccountResult, 'subscription'> & { subscription: ResolversParentTypes['Subscription'] };
  Subscription: {};
  SuggestedEventMatch: Omit<SuggestedEventMatch, 'candidateEvent' | 'event'> & { candidateEvent: ResolversParentTypes['Event'], event: ResolversParentTypes['Event'] };
  SuggestedEventMatchConnection: Omit<SuggestedEventMatchConnection, 'edges'> & { edges: Array<ResolversParentTypes['SuggestedEventMatchEdge']> };
  SuggestedEventMatchEdge: Omit<SuggestedEventMatchEdge, 'node'> & { node: ResolversParentTypes['SuggestedEventMatch'] };
  SuggestedEventMatchResolution: Omit<SuggestedEventMatchResolution, 'suggestion'> & { suggestion: ResolversParentTypes['SuggestedEventMatch'] };
  ToggleCalendarAdditionResult: ToggleCalendarAdditionResult;
  ToggleFavoriteResult: ToggleFavoriteResult;
  TriggerAccountScrapeResult: TriggerAccountScrapeResult;
  UnprocessedPayloadConnection: Omit<UnprocessedPayloadConnection, 'edges'> & { edges: Array<ResolversParentTypes['UnprocessedPayloadEdge']> };
  UnprocessedPayloadEdge: Omit<UnprocessedPayloadEdge, 'node'> & { node: ResolversParentTypes['UnprocessedScraperPayload'] };
  UnprocessedPayloadFilters: UnprocessedPayloadFilters;
  UnprocessedScraperPayload: UnprocessedScraperPayloadParent;
  UpdateUserLocationInput: UpdateUserLocationInput;
  UpdateUserSettingsInput: UpdateUserSettingsInput;
  UpdateWidgetInput: UpdateWidgetInput;
  UserLocation: Omit<UserLocation, 'locationDetails'> & { locationDetails: ResolversParentTypes['LocationDetails'] };
  UserSettings: UserSettingsParent;
  ValidationError: ValidationError;
  ValidationErrorDetail: ValidationErrorDetail;
  Widget: WidgetParent;
}>;

export type AiEventFilterResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['AIEventFilter'] = ResolversParentTypes['AIEventFilter']> = ResolversObject<{
  createdAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  deletedAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  expression?: Resolver<ResolversTypes['FilterNode'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  ownerUserId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  prompt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  resolvedFilter?: Resolver<Maybe<ResolversTypes['EventFilter']>, ParentType, ContextType>;
  updatedAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type AccountTypeClassificationReviewResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['AccountTypeClassificationReview'] = ResolversParentTypes['AccountTypeClassificationReview']> = ResolversObject<{
  account?: Resolver<ResolversTypes['SocialMediaAccountProfile'], ParentType, ContextType>;
  accountId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  confidenceScore?: Resolver<Maybe<ResolversTypes['Float']>, ParentType, ContextType>;
  createdAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  failureReason?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  proposedAccountType?: Resolver<Maybe<ResolversTypes['AccountType']>, ParentType, ContextType>;
  resolvedAccountType?: Resolver<Maybe<ResolversTypes['AccountType']>, ParentType, ContextType>;
  reviewedAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  reviewedByModeratorId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type AccountVoteResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['AccountVote'] = ResolversParentTypes['AccountVote']> = ResolversObject<{
  accountId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  createdAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  deletedAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  userId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ActorRunConnectionResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ActorRunConnection'] = ResolversParentTypes['ActorRunConnection']> = ResolversObject<{
  edges?: Resolver<Array<ResolversTypes['ActorRunEdge']>, ParentType, ContextType>;
  pageInfo?: Resolver<ResolversTypes['PageInfo'], ParentType, ContextType>;
  totalCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ActorRunEdgeResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ActorRunEdge'] = ResolversParentTypes['ActorRunEdge']> = ResolversObject<{
  cursor?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  node?: Resolver<ResolversTypes['ScraperActorRun'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type AddressSuggestionResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['AddressSuggestion'] = ResolversParentTypes['AddressSuggestion']> = ResolversObject<{
  description?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  placeId?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ApiKeyResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ApiKey'] = ResolversParentTypes['ApiKey']> = ResolversObject<{
  createdAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  isValid?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  maskedKey?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  provider?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  updatedAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ApplyPostReextractionResultResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ApplyPostReextractionResult'] = ResolversParentTypes['ApplyPostReextractionResult']> = ResolversObject<{
  errorCode?: Resolver<Maybe<ResolversTypes['ExtractionErrorCode']>, ParentType, ContextType>;
  errorMessage?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  summary?: Resolver<Maybe<ResolversTypes['ApplyReextractionSummary']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ApplyReextractionEventRefResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ApplyReextractionEventRef'] = ResolversParentTypes['ApplyReextractionEventRef']> = ResolversObject<{
  eventName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  slug?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ApplyReextractionPlacedEventResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ApplyReextractionPlacedEvent'] = ResolversParentTypes['ApplyReextractionPlacedEvent']> = ResolversObject<{
  eventName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  ordinal?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  slug?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ApplyReextractionSummaryResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ApplyReextractionSummary'] = ResolversParentTypes['ApplyReextractionSummary']> = ResolversObject<{
  created?: Resolver<Array<ResolversTypes['ApplyReextractionPlacedEvent']>, ParentType, ContextType>;
  groupingReason?: Resolver<Maybe<ResolversTypes['PostGroupingReason']>, ParentType, ContextType>;
  linkedToExisting?: Resolver<Array<ResolversTypes['ApplyReextractionEventRef']>, ParentType, ContextType>;
  orphans?: Resolver<Array<ResolversTypes['ApplyReextractionEventRef']>, ParentType, ContextType>;
  queuedForReview?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  reused?: Resolver<Array<ResolversTypes['ApplyReextractionPlacedEvent']>, ParentType, ContextType>;
  skippedDeleted?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ConsentStatusResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ConsentStatus'] = ResolversParentTypes['ConsentStatus']> = ResolversObject<{
  legalVersion?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  personalizationConsented?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  termsAccepted?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type CoordinatesResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Coordinates'] = ResolversParentTypes['Coordinates']> = ResolversObject<{
  lat?: Resolver<ResolversTypes['Float'], ParentType, ContextType>;
  lng?: Resolver<ResolversTypes['Float'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type CorrectionResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Correction'] = ResolversParentTypes['Correction']> = ResolversObject<{
  createdAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  eventId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  guardianPermissionConfirmed?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  proposedData?: Resolver<ResolversTypes['JSON'], ParentType, ContextType>;
  resolvedAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  source?: Resolver<ResolversTypes['CorrectionSource'], ParentType, ContextType>;
  status?: Resolver<ResolversTypes['CorrectionStatus'], ParentType, ContextType>;
  submittedByUserId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  validationErrors?: Resolver<Maybe<Array<ResolversTypes['ValidationError']>>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type DateRangeFilterResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['DateRangeFilter'] = ResolversParentTypes['DateRangeFilter']> = ResolversObject<{
  anchor?: Resolver<ResolversTypes['DateAnchor'], ParentType, ContextType>;
  offsetAmount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  offsetUnit?: Resolver<ResolversTypes['DateOffsetUnit'], ParentType, ContextType>;
  spanAmount?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  spanUnit?: Resolver<Maybe<ResolversTypes['DateOffsetUnit']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export interface DateTimeScalarConfig extends GraphQLScalarTypeConfig<ResolversTypes['DateTime'], any> {
  name: 'DateTime';
}

export type DefaultLocationChangeRequestResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['DefaultLocationChangeRequest'] = ResolversParentTypes['DefaultLocationChangeRequest']> = ResolversObject<{
  account?: Resolver<ResolversTypes['SocialMediaAccountProfile'], ParentType, ContextType>;
  accountId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  changeSource?: Resolver<ResolversTypes['DefaultLocationChangeSource'], ParentType, ContextType>;
  changedByUserId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  confidenceScore?: Resolver<Maybe<ResolversTypes['Float']>, ParentType, ContextType>;
  createdAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  newLocation?: Resolver<ResolversTypes['LocationDetails'], ParentType, ContextType>;
  previousLocation?: Resolver<Maybe<ResolversTypes['LocationDetails']>, ParentType, ContextType>;
  reviewedAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  reviewedByModeratorId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  status?: Resolver<ResolversTypes['DefaultLocationChangeRequestStatus'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type DiscoveryInfoResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['DiscoveryInfo'] = ResolversParentTypes['DiscoveryInfo']> = ResolversObject<{
  generatedAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  ids?: Resolver<Array<ResolversTypes['ID']>, ParentType, ContextType>;
  source?: Resolver<ResolversTypes['DiscoverySource'], ParentType, ContextType>;
  stale?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type DiscoveryRefreshResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['DiscoveryRefresh'] = ResolversParentTypes['DiscoveryRefresh']> = ResolversObject<{
  bucket?: Resolver<ResolversTypes['DiscoveryInfo'], ParentType, ContextType, RequireFields<DiscoveryRefreshBucketArgs, 'list'>>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type EmbedDomainResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['EmbedDomain'] = ResolversParentTypes['EmbedDomain']> = ResolversObject<{
  createdAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  deletedAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  pattern?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  widgetId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type EventResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Event'] = ResolversParentTypes['Event']> = ResolversObject<{
  categories?: Resolver<Maybe<Array<ResolversTypes['EventCategory']>>, ParentType, ContextType>;
  coauthors?: Resolver<Array<ResolversTypes['SocialMediaAccountProfile']>, ParentType, ContextType>;
  contactInfo?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  createdAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  deletedAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  description?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  durableImageUrl?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  durableThumbnailUrl?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  eventName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  eventTiers?: Resolver<Array<ResolversTypes['EventTier']>, ParentType, ContextType>;
  favoriteCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  fromPrice?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  hasPrivateContact?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  hashtags?: Resolver<Maybe<Array<ResolversTypes['String']>>, ParentType, ContextType>;
  highlight?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  highlightEntries?: Resolver<Array<ResolversTypes['HighlightEntry']>, ParentType, ContextType>;
  highlightItems?: Resolver<Array<ResolversTypes['String']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  imageUrl?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  instagramEmbed?: Resolver<Maybe<ResolversTypes['InstagramEmbed']>, ParentType, ContextType>;
  isAddedToCalendar?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  isExpiredForCurrentUser?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  isFavorited?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  isHiddenForCurrentUser?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  lastViewedAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  links?: Resolver<Maybe<Array<ResolversTypes['EventLinkDescriptor']>>, ParentType, ContextType>;
  location?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  locationKeywords?: Resolver<Maybe<Array<ResolversTypes['String']>>, ParentType, ContextType>;
  organizerName?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  originalPostUrl?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  postId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  publishedAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  schedules?: Resolver<Array<ResolversTypes['Schedule']>, ParentType, ContextType>;
  slug?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  sourcePostUrl?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  sourcePosts?: Resolver<Array<ResolversTypes['EventSourcePost']>, ParentType, ContextType>;
  sourceSocialMediaAccountId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  sourceSocialMediaAccountProfile?: Resolver<Maybe<ResolversTypes['SocialMediaAccountProfile']>, ParentType, ContextType>;
  types?: Resolver<Maybe<Array<ResolversTypes['EventType']>>, ParentType, ContextType>;
  updatedAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  videoUrl?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type EventConnectionResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['EventConnection'] = ResolversParentTypes['EventConnection']> = ResolversObject<{
  catalogueVersion?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  discovery?: Resolver<Maybe<ResolversTypes['DiscoveryInfo']>, ParentType, ContextType>;
  hasMore?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  items?: Resolver<Array<ResolversTypes['Event']>, ParentType, ContextType>;
  totalCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type EventFilterResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['EventFilter'] = ResolversParentTypes['EventFilter']> = ResolversObject<{
  accountId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  categories?: Resolver<Maybe<Array<ResolversTypes['EventCategory']>>, ParentType, ContextType>;
  dateRange?: Resolver<Maybe<ResolversTypes['DateRangeFilter']>, ParentType, ContextType>;
  dayOfWeek?: Resolver<Maybe<Array<ResolversTypes['DayOfWeek']>>, ParentType, ContextType>;
  isFree?: Resolver<Maybe<ResolversTypes['Boolean']>, ParentType, ContextType>;
  keyword?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  location?: Resolver<Maybe<ResolversTypes['LocationFilter']>, ParentType, ContextType>;
  temporalFilter?: Resolver<Maybe<ResolversTypes['TemporalFilter']>, ParentType, ContextType>;
  types?: Resolver<Maybe<Array<ResolversTypes['EventType']>>, ParentType, ContextType>;
  venueType?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type EventGroupResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['EventGroup'] = ResolversParentTypes['EventGroup']> = ResolversObject<{
  anchorEvent?: Resolver<Maybe<ResolversTypes['Event']>, ParentType, ContextType>;
  confidence?: Resolver<ResolversTypes['Float'], ParentType, ContextType>;
  createdAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  kind?: Resolver<ResolversTypes['EventGroupKind'], ParentType, ContextType>;
  memberCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  members?: Resolver<Array<ResolversTypes['Event']>, ParentType, ContextType>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  needsReview?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  reviewedAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  source?: Resolver<ResolversTypes['EventGroupSource'], ParentType, ContextType>;
  status?: Resolver<ResolversTypes['EventGroupStatus'], ParentType, ContextType>;
  windowEndDate?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  windowStartDate?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type EventGroupConnectionResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['EventGroupConnection'] = ResolversParentTypes['EventGroupConnection']> = ResolversObject<{
  edges?: Resolver<Array<ResolversTypes['EventGroupEdge']>, ParentType, ContextType>;
  pageInfo?: Resolver<ResolversTypes['PageInfo'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type EventGroupEdgeResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['EventGroupEdge'] = ResolversParentTypes['EventGroupEdge']> = ResolversObject<{
  cursor?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  node?: Resolver<ResolversTypes['EventGroup'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type EventLinkResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['EventLink'] = ResolversParentTypes['EventLink']> = ResolversObject<{
  label?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  url?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type EventLinkDescriptorResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['EventLinkDescriptor'] = ResolversParentTypes['EventLinkDescriptor']> = ResolversObject<{
  host?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  label?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  url?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type EventSourcePostResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['EventSourcePost'] = ResolversParentTypes['EventSourcePost']> = ResolversObject<{
  account?: Resolver<Maybe<ResolversTypes['SocialMediaAccountProfile']>, ParentType, ContextType>;
  coauthors?: Resolver<Array<ResolversTypes['SocialMediaAccountProfile']>, ParentType, ContextType>;
  extractedEventCount?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  groupingReason?: Resolver<Maybe<ResolversTypes['PostGroupingReason']>, ParentType, ContextType>;
  isPrimary?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  originalPostUrl?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  platformPostId?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  postId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  postType?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  postedAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  sourcePostUrl?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  title?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type EventTierResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['EventTier'] = ResolversParentTypes['EventTier']> = ResolversObject<{
  audience?: Resolver<ResolversTypes['EventTierAudience'], ParentType, ContextType>;
  conditions?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  endDate?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  kind?: Resolver<ResolversTypes['EventTierKind'], ParentType, ContextType>;
  label?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  lowConfidence?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  price?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  startDate?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ExtractEventDataFromUrlResultResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ExtractEventDataFromUrlResult'] = ResolversParentTypes['ExtractEventDataFromUrlResult']> = ResolversObject<{
  data?: Resolver<Maybe<ResolversTypes['ProposedEventCorrectionData']>, ParentType, ContextType>;
  errorCode?: Resolver<Maybe<ResolversTypes['ExtractionErrorCode']>, ParentType, ContextType>;
  errorMessage?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  jobId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ExtractionJobStatusResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ExtractionJobStatus'] = ResolversParentTypes['ExtractionJobStatus']> = ResolversObject<{
  data?: Resolver<Maybe<ResolversTypes['ProposedEventCorrectionData']>, ParentType, ContextType>;
  errorCode?: Resolver<Maybe<ResolversTypes['ExtractionErrorCode']>, ParentType, ContextType>;
  errorMessage?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  status?: Resolver<ResolversTypes['ExtractionJobState'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ExtractionQuotaResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ExtractionQuota'] = ResolversParentTypes['ExtractionQuota']> = ResolversObject<{
  limit?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  remaining?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  used?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type FeatureInterestResultResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['FeatureInterestResult'] = ResolversParentTypes['FeatureInterestResult']> = ResolversObject<{
  change?: Resolver<ResolversTypes['FeatureInterestChange'], ParentType, ContextType>;
  featureId?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  interested?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type FilterNodeResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['FilterNode'] = ResolversParentTypes['FilterNode']> = ResolversObject<{
  child?: Resolver<Maybe<ResolversTypes['FilterNode']>, ParentType, ContextType>;
  children?: Resolver<Maybe<Array<ResolversTypes['FilterNode']>>, ParentType, ContextType>;
  field?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  op?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  value?: Resolver<Maybe<ResolversTypes['JSON']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type HighlightEntryResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['HighlightEntry'] = ResolversParentTypes['HighlightEntry']> = ResolversObject<{
  kind?: Resolver<ResolversTypes['HighlightKind'], ParentType, ContextType>;
  text?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type InstagramEmbedResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['InstagramEmbed'] = ResolversParentTypes['InstagramEmbed']> = ResolversObject<{
  durableImageUrl?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  html?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  status?: Resolver<ResolversTypes['InstagramEmbedStatus'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type InstagramEmbedBySlugResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['InstagramEmbedBySlug'] = ResolversParentTypes['InstagramEmbedBySlug']> = ResolversObject<{
  durableImageUrl?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  html?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  status?: Resolver<ResolversTypes['InstagramEmbedBySlugStatus'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export interface JsonScalarConfig extends GraphQLScalarTypeConfig<ResolversTypes['JSON'], any> {
  name: 'JSON';
}

export type JobResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Job'] = ResolversParentTypes['Job']> = ResolversObject<{
  canRetry?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  completedAfterDeadline?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  createdAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  deadlineAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  finishedAt?: Resolver<Maybe<ResolversTypes['DateTime']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  isCancelled?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  moderatorDetails?: Resolver<Maybe<ResolversTypes['JobModeratorDetails']>, ParentType, ContextType>;
  outcome?: Resolver<Maybe<ResolversTypes['JobOutcome']>, ParentType, ContextType>;
  owner?: Resolver<Maybe<ResolversTypes['JobOwner']>, ParentType, ContextType>;
  queue?: Resolver<Maybe<ResolversTypes['JobQueueInfo']>, ParentType, ContextType>;
  reasonCode?: Resolver<Maybe<ResolversTypes['JobReasonCode']>, ParentType, ContextType>;
  reasonQueueMaxWaitMinutes?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  reasonRetryAfter?: Resolver<Maybe<ResolversTypes['DateTime']>, ParentType, ContextType>;
  refresh?: Resolver<Maybe<ResolversTypes['JobRefreshReport']>, ParentType, ContextType>;
  retryNotBefore?: Resolver<Maybe<ResolversTypes['DateTime']>, ParentType, ContextType>;
  startedAt?: Resolver<Maybe<ResolversTypes['DateTime']>, ParentType, ContextType>;
  status?: Resolver<ResolversTypes['JobStatus'], ParentType, ContextType>;
  steps?: Resolver<Array<ResolversTypes['JobStep']>, ParentType, ContextType>;
  subject?: Resolver<ResolversTypes['JobSubject'], ParentType, ContextType>;
  trigger?: Resolver<ResolversTypes['JobTrigger'], ParentType, ContextType>;
  type?: Resolver<ResolversTypes['JobType'], ParentType, ContextType>;
  waiting?: Resolver<Maybe<ResolversTypes['JobWaitingInfo']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type JobAttemptResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['JobAttempt'] = ResolversParentTypes['JobAttempt']> = ResolversObject<{
  budgetMs?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  elapsedMs?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  outcome?: Resolver<ResolversTypes['JobAttemptOutcome'], ParentType, ContextType>;
  provider?: Resolver<ResolversTypes['JobProvider'], ParentType, ContextType>;
  reasonCode?: Resolver<Maybe<ResolversTypes['JobReasonCode']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type JobConnectionResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['JobConnection'] = ResolversParentTypes['JobConnection']> = ResolversObject<{
  edges?: Resolver<Array<ResolversTypes['JobEdge']>, ParentType, ContextType>;
  pageInfo?: Resolver<ResolversTypes['PageInfo'], ParentType, ContextType>;
  totalCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type JobEdgeResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['JobEdge'] = ResolversParentTypes['JobEdge']> = ResolversObject<{
  cursor?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  node?: Resolver<ResolversTypes['Job'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type JobImageResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['JobImage'] = ResolversParentTypes['JobImage']> = ResolversObject<{
  position?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  role?: Resolver<ResolversTypes['JobImageRole'], ParentType, ContextType>;
  state?: Resolver<ResolversTypes['JobImageState'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type JobModeratorDetailsResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['JobModeratorDetails'] = ResolversParentTypes['JobModeratorDetails']> = ResolversObject<{
  attempts?: Resolver<Array<ResolversTypes['JobAttempt']>, ParentType, ContextType>;
  engineMessage?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  engineReasonCode?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type JobOutcomeResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['JobOutcome'] = ResolversParentTypes['JobOutcome']> = ResolversObject<{
  eventCount?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  kind?: Resolver<ResolversTypes['JobOutcomeKind'], ParentType, ContextType>;
  postCount?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  previewApplied?: Resolver<Maybe<ResolversTypes['Boolean']>, ParentType, ContextType>;
  previewApplyUntil?: Resolver<Maybe<ResolversTypes['DateTime']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type JobOwnerResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['JobOwner'] = ResolversParentTypes['JobOwner']> = ResolversObject<{
  displayName?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type JobQueueInfoResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['JobQueueInfo'] = ResolversParentTypes['JobQueueInfo']> = ResolversObject<{
  expiresAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  maxConcurrent?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  position?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type JobRefreshReportResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['JobRefreshReport'] = ResolversParentTypes['JobRefreshReport']> = ResolversObject<{
  expiredLinks?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  images?: Resolver<Array<ResolversTypes['JobImage']>, ParentType, ContextType>;
  imagesAvailable?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  imagesRead?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  lateResultPending?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  outcome?: Resolver<ResolversTypes['JobRefreshOutcome'], ParentType, ContextType>;
  previewImageCap?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  retryAfter?: Resolver<Maybe<ResolversTypes['DateTime']>, ParentType, ContextType>;
  saved?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type JobStepResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['JobStep'] = ResolversParentTypes['JobStep']> = ResolversObject<{
  done?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  key?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  state?: Resolver<ResolversTypes['JobStepState'], ParentType, ContextType>;
  total?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type JobSubjectResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['JobSubject'] = ResolversParentTypes['JobSubject']> = ResolversObject<{
  accountId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  displayName?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  kind?: Resolver<ResolversTypes['JobSubjectKind'], ParentType, ContextType>;
  platform?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  postCode?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  postCount?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  postId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  profileImageUrl?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  username?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type JobWaitingInfoResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['JobWaitingInfo'] = ResolversParentTypes['JobWaitingInfo']> = ResolversObject<{
  done?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  resumeAt?: Resolver<Maybe<ResolversTypes['DateTime']>, ParentType, ContextType>;
  total?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  waitingFor?: Resolver<ResolversTypes['JobWaitingFor'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type LocationDetailsResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['LocationDetails'] = ResolversParentTypes['LocationDetails']> = ResolversObject<{
  adminArea?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  city?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  confidence?: Resolver<Maybe<ResolversTypes['Float']>, ParentType, ContextType>;
  coordinates?: Resolver<ResolversTypes['Coordinates'], ParentType, ContextType>;
  countryCode?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  formattedAddress?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  matchType?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  placeId?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  placeName?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  provider?: Resolver<Maybe<ResolversTypes['GeolocationProvider']>, ParentType, ContextType>;
  province?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  timezone?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  venueType?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type LocationFilterResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['LocationFilter'] = ResolversParentTypes['LocationFilter']> = ResolversObject<{
  adminArea?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  coordinates?: Resolver<Maybe<ResolversTypes['Coordinates']>, ParentType, ContextType>;
  radiusMeters?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type MeResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Me'] = ResolversParentTypes['Me']> = ResolversObject<{
  email?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  role?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  timezone?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type MutationResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Mutation'] = ResolversParentTypes['Mutation']> = ResolversObject<{
  acceptConsent?: Resolver<ResolversTypes['ConsentStatus'], ParentType, ContextType, RequireFields<MutationAcceptConsentArgs, 'input'>>;
  acknowledgeJobEnded?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType, RequireFields<MutationAcknowledgeJobEndedArgs, 'jobId'>>;
  addOutboundLinkBlock?: Resolver<ResolversTypes['OutboundLinkBlock'], ParentType, ContextType, RequireFields<MutationAddOutboundLinkBlockArgs, 'input'>>;
  applyPostReextraction?: Resolver<ResolversTypes['ApplyPostReextractionResult'], ParentType, ContextType, RequireFields<MutationApplyPostReextractionArgs, 'jobId'>>;
  castVote?: Resolver<ResolversTypes['AccountVote'], ParentType, ContextType, RequireFields<MutationCastVoteArgs, 'input'>>;
  changeEventGroupKind?: Resolver<ResolversTypes['EventGroup'], ParentType, ContextType, RequireFields<MutationChangeEventGroupKindArgs, 'id' | 'kind'>>;
  clearAccountDefaultLocation?: Resolver<ResolversTypes['SocialMediaAccountProfile'], ParentType, ContextType, RequireFields<MutationClearAccountDefaultLocationArgs, 'accountId'>>;
  clearViewHistory?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  createApiKey?: Resolver<ResolversTypes['ApiKey'], ParentType, ContextType, RequireFields<MutationCreateApiKeyArgs, 'input'>>;
  createScoutFilter?: Resolver<ResolversTypes['ScoutFilter'], ParentType, ContextType, RequireFields<MutationCreateScoutFilterArgs, 'input'>>;
  createUserLocation?: Resolver<ResolversTypes['UserLocation'], ParentType, ContextType, RequireFields<MutationCreateUserLocationArgs, 'input'>>;
  createWidget?: Resolver<ResolversTypes['Widget'], ParentType, ContextType, RequireFields<MutationCreateWidgetArgs, 'input'>>;
  deleteAIEventFilter?: Resolver<ResolversTypes['AIEventFilter'], ParentType, ContextType, RequireFields<MutationDeleteAiEventFilterArgs, 'action' | 'id'>>;
  deleteApiKey?: Resolver<ResolversTypes['ApiKey'], ParentType, ContextType, RequireFields<MutationDeleteApiKeyArgs, 'action' | 'id'>>;
  deleteEventPermanently?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType, RequireFields<MutationDeleteEventPermanentlyArgs, 'id'>>;
  deleteOutboundLinkBlock?: Resolver<ResolversTypes['OutboundLinkBlock'], ParentType, ContextType, RequireFields<MutationDeleteOutboundLinkBlockArgs, 'action' | 'id'>>;
  deleteScoutFilter?: Resolver<ResolversTypes['ScoutFilterChange'], ParentType, ContextType, RequireFields<MutationDeleteScoutFilterArgs, 'action' | 'id'>>;
  deleteUnprocessedPayload?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType, RequireFields<MutationDeleteUnprocessedPayloadArgs, 'payloadId'>>;
  deleteUserLocation?: Resolver<ResolversTypes['UserLocation'], ParentType, ContextType, RequireFields<MutationDeleteUserLocationArgs, 'action' | 'id'>>;
  deleteWidget?: Resolver<ResolversTypes['Widget'], ParentType, ContextType, RequireFields<MutationDeleteWidgetArgs, 'action' | 'id'>>;
  deregisterEmbedDomain?: Resolver<ResolversTypes['EmbedDomain'], ParentType, ContextType, RequireFields<MutationDeregisterEmbedDomainArgs, 'action' | 'id'>>;
  detachEventFromGroup?: Resolver<ResolversTypes['EventGroup'], ParentType, ContextType, RequireFields<MutationDetachEventFromGroupArgs, 'eventId'>>;
  dissolveEventGroup?: Resolver<ResolversTypes['EventGroup'], ParentType, ContextType, RequireFields<MutationDissolveEventGroupArgs, 'id'>>;
  editAccountDefaultLocation?: Resolver<ResolversTypes['SocialMediaAccountProfile'], ParentType, ContextType, RequireFields<MutationEditAccountDefaultLocationArgs, 'accountId' | 'input'>>;
  extractEventDataFromUrl?: Resolver<ResolversTypes['ExtractEventDataFromUrlResult'], ParentType, ContextType, RequireFields<MutationExtractEventDataFromUrlArgs, 'url'>>;
  ignoreSubsequentReports?: Resolver<ResolversTypes['Report'], ParentType, ContextType, RequireFields<MutationIgnoreSubsequentReportsArgs, 'reportId'>>;
  markEventGroupReviewed?: Resolver<ResolversTypes['EventGroup'], ParentType, ContextType, RequireFields<MutationMarkEventGroupReviewedArgs, 'id'>>;
  markJobsOpened?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  markSubscriptionViewed?: Resolver<ResolversTypes['Subscription'], ParentType, ContextType, RequireFields<MutationMarkSubscriptionViewedArgs, 'subscriptionId'>>;
  nextDiscoveryBatch?: Resolver<Array<ResolversTypes['ID']>, ParentType, ContextType, RequireFields<MutationNextDiscoveryBatchArgs, 'list'>>;
  previewPostReextraction?: Resolver<ResolversTypes['StartPostReextractionPreviewResult'], ParentType, ContextType, Partial<MutationPreviewPostReextractionArgs>>;
  recordEventView?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType, RequireFields<MutationRecordEventViewArgs, 'eventId' | 'level'>>;
  refreshDiscoveryBucket?: Resolver<ResolversTypes['DiscoveryRefresh'], ParentType, ContextType, Partial<MutationRefreshDiscoveryBucketArgs>>;
  registerEmbedDomain?: Resolver<ResolversTypes['EmbedDomain'], ParentType, ContextType, RequireFields<MutationRegisterEmbedDomainArgs, 'pattern' | 'widgetId'>>;
  registerFcmToken?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType, RequireFields<MutationRegisterFcmTokenArgs, 'token'>>;
  removeSubscription?: Resolver<ResolversTypes['Subscription'], ParentType, ContextType, RequireFields<MutationRemoveSubscriptionArgs, 'action' | 'id'>>;
  renameEventGroup?: Resolver<ResolversTypes['EventGroup'], ParentType, ContextType, RequireFields<MutationRenameEventGroupArgs, 'id' | 'name'>>;
  replayActorRun?: Resolver<ResolversTypes['ReplayActorRunResult'], ParentType, ContextType, RequireFields<MutationReplayActorRunArgs, 'actorRunId'>>;
  reportSystemError?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType, RequireFields<MutationReportSystemErrorArgs, 'input'>>;
  reprocessPayload?: Resolver<ResolversTypes['ReprocessResult'], ParentType, ContextType, RequireFields<MutationReprocessPayloadArgs, 'parserVersion' | 'payloadId'>>;
  resetPersonalization?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  resolveAccountTypeClassificationReview?: Resolver<ResolversTypes['AccountTypeClassificationReview'], ParentType, ContextType, RequireFields<MutationResolveAccountTypeClassificationReviewArgs, 'accountType' | 'id'>>;
  resolveDefaultLocationChange?: Resolver<ResolversTypes['DefaultLocationChangeRequest'], ParentType, ContextType, RequireFields<MutationResolveDefaultLocationChangeArgs, 'action' | 'id'>>;
  resolvePromptToEventFilter?: Resolver<ResolversTypes['ResolvedAIEventFilterResult'], ParentType, ContextType, RequireFields<MutationResolvePromptToEventFilterArgs, 'prompt'>>;
  resolveReport?: Resolver<ResolversTypes['Report'], ParentType, ContextType, RequireFields<MutationResolveReportArgs, 'id' | 'outcome'>>;
  resolveReportsForEvent?: Resolver<Array<ResolversTypes['Report']>, ParentType, ContextType, RequireFields<MutationResolveReportsForEventArgs, 'eventId'>>;
  resolveScheduleTimezone?: Resolver<ResolversTypes['ResolveScheduleTimezoneResult'], ParentType, ContextType, RequireFields<MutationResolveScheduleTimezoneArgs, 'scheduleId' | 'timezone'>>;
  resolveSuggestedEventMatch?: Resolver<ResolversTypes['SuggestedEventMatchResolution'], ParentType, ContextType, RequireFields<MutationResolveSuggestedEventMatchArgs, 'action' | 'id'>>;
  restoreEvent?: Resolver<ResolversTypes['Event'], ParentType, ContextType, RequireFields<MutationRestoreEventArgs, 'action' | 'id'>>;
  retryJob?: Resolver<ResolversTypes['RetryJobResult'], ParentType, ContextType, RequireFields<MutationRetryJobArgs, 'jobId'>>;
  revealRegistrationContact?: Resolver<ResolversTypes['RegistrationContactReveal'], ParentType, ContextType, RequireFields<MutationRevealRegistrationContactArgs, 'optionId'>>;
  saveAIEventFilter?: Resolver<ResolversTypes['AIEventFilter'], ParentType, ContextType, RequireFields<MutationSaveAiEventFilterArgs, 'prompt'>>;
  selectPostsForExtraction?: Resolver<Array<ResolversTypes['Post']>, ParentType, ContextType, RequireFields<MutationSelectPostsForExtractionArgs, 'postIds'>>;
  setAccountDefaultLocation?: Resolver<ResolversTypes['SocialMediaAccountProfile'], ParentType, ContextType, RequireFields<MutationSetAccountDefaultLocationArgs, 'accountId' | 'input'>>;
  setCalendarAdditions?: Resolver<Array<ResolversTypes['ToggleCalendarAdditionResult']>, ParentType, ContextType, RequireFields<MutationSetCalendarAdditionsArgs, 'changes' | 'eventId'>>;
  setFeatureInterest?: Resolver<ResolversTypes['FeatureInterestResult'], ParentType, ContextType, RequireFields<MutationSetFeatureInterestArgs, 'featureId' | 'interested'>>;
  setImageStorageOptIn?: Resolver<ResolversTypes['SocialMediaAccountProfile'], ParentType, ContextType, RequireFields<MutationSetImageStorageOptInArgs, 'accountId' | 'optedIn'>>;
  setNotInterested?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType, RequireFields<MutationSetNotInterestedArgs, 'eventId' | 'value'>>;
  setScoutFilterNotification?: Resolver<ResolversTypes['ScoutFilterChange'], ParentType, ContextType, RequireFields<MutationSetScoutFilterNotificationArgs, 'id' | 'requested'>>;
  submitCorrection?: Resolver<ResolversTypes['Correction'], ParentType, ContextType, RequireFields<MutationSubmitCorrectionArgs, 'eventId' | 'proposedData' | 'source'>>;
  submitReport?: Resolver<ResolversTypes['Report'], ParentType, ContextType, RequireFields<MutationSubmitReportArgs, 'eventId' | 'reason'>>;
  subscribeToAccount?: Resolver<ResolversTypes['SubscribeToAccountResult'], ParentType, ContextType, RequireFields<MutationSubscribeToAccountArgs, 'input'>>;
  toggleCalendarAddition?: Resolver<ResolversTypes['ToggleCalendarAdditionResult'], ParentType, ContextType, RequireFields<MutationToggleCalendarAdditionArgs, 'eventId' | 'scheduleId'>>;
  toggleFavorite?: Resolver<ResolversTypes['ToggleFavoriteResult'], ParentType, ContextType, RequireFields<MutationToggleFavoriteArgs, 'eventId'>>;
  triggerAccountScrape?: Resolver<ResolversTypes['TriggerAccountScrapeResult'], ParentType, ContextType, RequireFields<MutationTriggerAccountScrapeArgs, 'accountId'>>;
  undoEventMerge?: Resolver<ResolversTypes['Event'], ParentType, ContextType, RequireFields<MutationUndoEventMergeArgs, 'mergeId'>>;
  unregisterFcmToken?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType, RequireFields<MutationUnregisterFcmTokenArgs, 'token'>>;
  updateScoutFilter?: Resolver<ResolversTypes['ScoutFilter'], ParentType, ContextType, RequireFields<MutationUpdateScoutFilterArgs, 'id' | 'input'>>;
  updateUserLocation?: Resolver<ResolversTypes['UserLocation'], ParentType, ContextType, RequireFields<MutationUpdateUserLocationArgs, 'id' | 'input'>>;
  updateUserSettings?: Resolver<ResolversTypes['UserSettings'], ParentType, ContextType, RequireFields<MutationUpdateUserSettingsArgs, 'input'>>;
  updateUserTimezone?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType, RequireFields<MutationUpdateUserTimezoneArgs, 'timezone'>>;
  updateWidget?: Resolver<ResolversTypes['Widget'], ParentType, ContextType, RequireFields<MutationUpdateWidgetArgs, 'id' | 'input'>>;
  withdrawVote?: Resolver<ResolversTypes['AccountVote'], ParentType, ContextType, RequireFields<MutationWithdrawVoteArgs, 'action' | 'id'>>;
}>;

export type OutboundLinkBlockResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['OutboundLinkBlock'] = ResolversParentTypes['OutboundLinkBlock']> = ResolversObject<{
  createdAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  createdByUserId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  deletedAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  host?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  kind?: Resolver<ResolversTypes['OutboundLinkBlockKind'], ParentType, ContextType>;
  reason?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  targetId?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type OutboundLinkResolutionResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['OutboundLinkResolution'] = ResolversParentTypes['OutboundLinkResolution']> = ResolversObject<{
  outcome?: Resolver<ResolversTypes['OutboundLinkOutcome'], ParentType, ContextType>;
  retryAfterSeconds?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  url?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type PageInfoResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['PageInfo'] = ResolversParentTypes['PageInfo']> = ResolversObject<{
  endCursor?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  hasNextPage?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ParserVersionResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ParserVersion'] = ResolversParentTypes['ParserVersion']> = ResolversObject<{
  createdAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  deployedAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  description?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  isActive?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  source?: Resolver<Maybe<ResolversTypes['UnprocessedPayloadSource']>, ParentType, ContextType>;
  sourceFile?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  version?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type PayloadContextResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['PayloadContext'] = ResolversParentTypes['PayloadContext']> = ResolversObject<{
  accountId?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  parserVersion?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  postUrl?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  scraperVendor?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  source?: Resolver<ResolversTypes['UnprocessedPayloadSource'], ParentType, ContextType>;
  timestamp?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type PostResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Post'] = ResolversParentTypes['Post']> = ResolversObject<{
  accountId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  content?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  extractionFailureReason?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  extractionNextAttemptAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  extractionStatus?: Resolver<ResolversTypes['PostExtractionStatus'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  imageUrl?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  isExtracted?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  originalPostUrl?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  postUrl?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  publishedAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type PostConnectionResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['PostConnection'] = ResolversParentTypes['PostConnection']> = ResolversObject<{
  hasMore?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  items?: Resolver<Array<ResolversTypes['Post']>, ParentType, ContextType>;
  nextCursor?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type PostReextractionPreviewResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['PostReextractionPreview'] = ResolversParentTypes['PostReextractionPreview']> = ResolversObject<{
  applicable?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  applied?: Resolver<Maybe<ResolversTypes['ApplyReextractionSummary']>, ParentType, ContextType>;
  events?: Resolver<Array<ResolversTypes['ReextractionPreviewEvent']>, ParentType, ContextType>;
  groupingReason?: Resolver<Maybe<ResolversTypes['PostGroupingReason']>, ParentType, ContextType>;
  imagesAvailable?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  imagesSent?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  postStored?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  rescraped?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type PostReextractionPreviewStatusResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['PostReextractionPreviewStatus'] = ResolversParentTypes['PostReextractionPreviewStatus']> = ResolversObject<{
  errorCode?: Resolver<Maybe<ResolversTypes['ExtractionErrorCode']>, ParentType, ContextType>;
  errorMessage?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  preview?: Resolver<Maybe<ResolversTypes['PostReextractionPreview']>, ParentType, ContextType>;
  status?: Resolver<ResolversTypes['ExtractionJobState'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ProposedEventCorrectionDataResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ProposedEventCorrectionData'] = ResolversParentTypes['ProposedEventCorrectionData']> = ResolversObject<{
  categories?: Resolver<Array<ResolversTypes['EventCategory']>, ParentType, ContextType>;
  contactInfo?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  description?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  eventName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  links?: Resolver<Maybe<Array<ResolversTypes['EventLink']>>, ParentType, ContextType>;
  location?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  organizerName?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  schedules?: Resolver<Array<ResolversTypes['ProposedScheduleCorrectionData']>, ParentType, ContextType>;
  types?: Resolver<Array<ResolversTypes['EventType']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ProposedScheduleCorrectionDataResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ProposedScheduleCorrectionData'] = ResolversParentTypes['ProposedScheduleCorrectionData']> = ResolversObject<{
  eventEndDate?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  eventEndTime?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  eventStartDate?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  eventStartTime?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  id?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  isMainSchedule?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  location?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  performers?: Resolver<Maybe<Array<ResolversTypes['String']>>, ParentType, ContextType>;
  ticketPrice?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  title?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type PublicWidgetResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['PublicWidget'] = ResolversParentTypes['PublicWidget']> = ResolversObject<{
  createdAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  displayMode?: Resolver<ResolversTypes['WidgetDisplayMode'], ParentType, ContextType>;
  expression?: Resolver<ResolversTypes['FilterNode'], ParentType, ContextType>;
  filters?: Resolver<Maybe<ResolversTypes['EventFilter']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  theme?: Resolver<ResolversTypes['WidgetTheme'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type QueryResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Query'] = ResolversParentTypes['Query']> = ResolversObject<{
  activeJobs?: Resolver<Array<ResolversTypes['Job']>, ParentType, ContextType, RequireFields<QueryActiveJobsArgs, 'endedWithinMinutes'>>;
  addressAutocomplete?: Resolver<Array<ResolversTypes['AddressSuggestion']>, ParentType, ContextType, RequireFields<QueryAddressAutocompleteArgs, 'input'>>;
  discovery?: Resolver<ResolversTypes['EventConnection'], ParentType, ContextType, RequireFields<QueryDiscoveryArgs, 'input'>>;
  embedDomainsForWidget?: Resolver<Array<ResolversTypes['EmbedDomain']>, ParentType, ContextType, RequireFields<QueryEmbedDomainsForWidgetArgs, 'widgetId'>>;
  event?: Resolver<Maybe<ResolversTypes['Event']>, ParentType, ContextType, RequireFields<QueryEventArgs, 'id'>>;
  eventBySlug?: Resolver<Maybe<ResolversTypes['Event']>, ParentType, ContextType, RequireFields<QueryEventBySlugArgs, 'slug'>>;
  eventLinksForCorrection?: Resolver<Array<ResolversTypes['EventLink']>, ParentType, ContextType, RequireFields<QueryEventLinksForCorrectionArgs, 'eventId'>>;
  events?: Resolver<ResolversTypes['EventConnection'], ParentType, ContextType, Partial<QueryEventsArgs>>;
  extractionJob?: Resolver<ResolversTypes['ExtractionJobStatus'], ParentType, ContextType, RequireFields<QueryExtractionJobArgs, 'id'>>;
  health?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  instagramEmbedBySlug?: Resolver<ResolversTypes['InstagramEmbedBySlug'], ParentType, ContextType, RequireFields<QueryInstagramEmbedBySlugArgs, 'slug'>>;
  isOriginAllowedForWidget?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType, RequireFields<QueryIsOriginAllowedForWidgetArgs, 'origin' | 'widgetId'>>;
  job?: Resolver<Maybe<ResolversTypes['Job']>, ParentType, ContextType, RequireFields<QueryJobArgs, 'id'>>;
  jobsFinishedSinceLastOpened?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  me?: Resolver<ResolversTypes['Me'], ParentType, ContextType>;
  moderatorEventGroup?: Resolver<Maybe<ResolversTypes['EventGroup']>, ParentType, ContextType, RequireFields<QueryModeratorEventGroupArgs, 'id'>>;
  moderatorEventGroups?: Resolver<ResolversTypes['EventGroupConnection'], ParentType, ContextType, Partial<QueryModeratorEventGroupsArgs>>;
  moderatorPendingItemCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  myAIEventFilters?: Resolver<Array<ResolversTypes['AIEventFilter']>, ParentType, ContextType>;
  myApiKeys?: Resolver<Array<ResolversTypes['ApiKey']>, ParentType, ContextType>;
  myConsentStatus?: Resolver<ResolversTypes['ConsentStatus'], ParentType, ContextType>;
  myExtractionQuota?: Resolver<ResolversTypes['ExtractionQuota'], ParentType, ContextType>;
  myFeatureInterests?: Resolver<Array<ResolversTypes['String']>, ParentType, ContextType>;
  myJobs?: Resolver<ResolversTypes['JobConnection'], ParentType, ContextType, RequireFields<QueryMyJobsArgs, 'first' | 'onlyEnded'>>;
  myLocations?: Resolver<Array<ResolversTypes['UserLocation']>, ParentType, ContextType>;
  myReports?: Resolver<Array<ResolversTypes['Report']>, ParentType, ContextType>;
  myScoutFilters?: Resolver<ResolversTypes['ScoutFilterList'], ParentType, ContextType>;
  mySettings?: Resolver<ResolversTypes['UserSettings'], ParentType, ContextType>;
  mySubscriptions?: Resolver<Array<ResolversTypes['Subscription']>, ParentType, ContextType>;
  myWidgets?: Resolver<Array<ResolversTypes['Widget']>, ParentType, ContextType>;
  outboundLinkBlocks?: Resolver<Array<ResolversTypes['OutboundLinkBlock']>, ParentType, ContextType, RequireFields<QueryOutboundLinkBlocksArgs, 'includeDeleted'>>;
  parserVersions?: Resolver<Array<ResolversTypes['ParserVersion']>, ParentType, ContextType, Partial<QueryParserVersionsArgs>>;
  pendingAccountTypeClassificationReviews?: Resolver<Array<ResolversTypes['AccountTypeClassificationReview']>, ParentType, ContextType>;
  pendingDefaultLocationChanges?: Resolver<Array<ResolversTypes['DefaultLocationChangeRequest']>, ParentType, ContextType>;
  postByPlatformIdentifiers?: Resolver<Maybe<ResolversTypes['EventSourcePost']>, ParentType, ContextType, RequireFields<QueryPostByPlatformIdentifiersArgs, 'platform' | 'platformPostId' | 'postType'>>;
  postReextractionPreview?: Resolver<ResolversTypes['PostReextractionPreviewStatus'], ParentType, ContextType, RequireFields<QueryPostReextractionPreviewArgs, 'id'>>;
  postsByAccount?: Resolver<ResolversTypes['PostConnection'], ParentType, ContextType, RequireFields<QueryPostsByAccountArgs, 'accountId'>>;
  previewLocation?: Resolver<ResolversTypes['LocationDetails'], ParentType, ContextType, Partial<QueryPreviewLocationArgs>>;
  queryActorRuns?: Resolver<ResolversTypes['ActorRunConnection'], ParentType, ContextType, Partial<QueryQueryActorRunsArgs>>;
  queryModeratorAccountProfiles?: Resolver<ResolversTypes['SocialMediaAccountProfileConnection'], ParentType, ContextType, Partial<QueryQueryModeratorAccountProfilesArgs>>;
  queryUnprocessedPayloads?: Resolver<ResolversTypes['UnprocessedPayloadConnection'], ParentType, ContextType, Partial<QueryQueryUnprocessedPayloadsArgs>>;
  rankedVoteAccounts?: Resolver<Array<ResolversTypes['RankedAccountVote']>, ParentType, ContextType, Partial<QueryRankedVoteAccountsArgs>>;
  registrationOptions?: Resolver<Array<ResolversTypes['RegistrationOptionDescriptor']>, ParentType, ContextType, RequireFields<QueryRegistrationOptionsArgs, 'eventId'>>;
  relatedEventIds?: Resolver<Array<ResolversTypes['RelatedEventGroup']>, ParentType, ContextType, Partial<QueryRelatedEventIdsArgs>>;
  reportedEvents?: Resolver<Array<ResolversTypes['Report']>, ParentType, ContextType, Partial<QueryReportedEventsArgs>>;
  resolveOutboundLink?: Resolver<ResolversTypes['OutboundLinkResolution'], ParentType, ContextType, RequireFields<QueryResolveOutboundLinkArgs, 'id' | 'locale'>>;
  socialMediaAccountProfileByUsername?: Resolver<Maybe<ResolversTypes['SocialMediaAccountProfile']>, ParentType, ContextType, RequireFields<QuerySocialMediaAccountProfileByUsernameArgs, 'platform' | 'username'>>;
  suggestedEventMatches?: Resolver<ResolversTypes['SuggestedEventMatchConnection'], ParentType, ContextType, Partial<QuerySuggestedEventMatchesArgs>>;
  voteRegionBreakdown?: Resolver<Array<ResolversTypes['RegionVoteBucket']>, ParentType, ContextType, RequireFields<QueryVoteRegionBreakdownArgs, 'accountId'>>;
  votedAccountSuggestions?: Resolver<Array<ResolversTypes['RankedAccountVote']>, ParentType, ContextType, Partial<QueryVotedAccountSuggestionsArgs>>;
  widgetById?: Resolver<Maybe<ResolversTypes['PublicWidget']>, ParentType, ContextType, RequireFields<QueryWidgetByIdArgs, 'id'>>;
}>;

export type RankedAccountVoteResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['RankedAccountVote'] = ResolversParentTypes['RankedAccountVote']> = ResolversObject<{
  profile?: Resolver<ResolversTypes['SocialMediaAccountProfile'], ParentType, ContextType>;
  userVoteId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  voteCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ReextractionPreviewDedupResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ReextractionPreviewDedup'] = ResolversParentTypes['ReextractionPreviewDedup']> = ResolversObject<{
  candidateName?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  candidateSlug?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  score?: Resolver<Maybe<ResolversTypes['Float']>, ParentType, ContextType>;
  tier?: Resolver<ResolversTypes['ReextractionDedupTier'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ReextractionPreviewEventResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ReextractionPreviewEvent'] = ResolversParentTypes['ReextractionPreviewEvent']> = ResolversObject<{
  alreadyRepresentedBySlug?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  dedup?: Resolver<ResolversTypes['ReextractionPreviewDedup'], ParentType, ContextType>;
  eventName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  extractionOrdinal?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  highlight?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  highlightItems?: Resolver<Maybe<Array<ResolversTypes['String']>>, ParentType, ContextType>;
  isStub?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  links?: Resolver<Array<ResolversTypes['ReextractionPreviewLink']>, ParentType, ContextType>;
  registrationOptions?: Resolver<Array<ResolversTypes['ReextractionPreviewRegistrationOption']>, ParentType, ContextType>;
  schedules?: Resolver<Array<ResolversTypes['ReextractionPreviewSchedule']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ReextractionPreviewLinkResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ReextractionPreviewLink'] = ResolversParentTypes['ReextractionPreviewLink']> = ResolversObject<{
  label?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  url?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ReextractionPreviewRegistrationOptionResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ReextractionPreviewRegistrationOption'] = ResolversParentTypes['ReextractionPreviewRegistrationOption']> = ResolversObject<{
  destinationHost?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  label?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  lowConfidence?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  maskedPhone?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  source?: Resolver<ResolversTypes['RegistrationOptionSource'], ParentType, ContextType>;
  type?: Resolver<ResolversTypes['RegistrationOptionType'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ReextractionPreviewScheduleResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ReextractionPreviewSchedule'] = ResolversParentTypes['ReextractionPreviewSchedule']> = ResolversObject<{
  endDate?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  isDisplay?: Resolver<Maybe<ResolversTypes['Boolean']>, ParentType, ContextType>;
  isMain?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  startDate?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  title?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type RegionVoteBucketResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['RegionVoteBucket'] = ResolversParentTypes['RegionVoteBucket']> = ResolversObject<{
  label?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  voterCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type RegistrationContactRevealResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['RegistrationContactReveal'] = ResolversParentTypes['RegistrationContactReveal']> = ResolversObject<{
  outcome?: Resolver<ResolversTypes['RegistrationContactRevealOutcome'], ParentType, ContextType>;
  phoneE164?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  retryAfterSeconds?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type RegistrationOptionDescriptorResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['RegistrationOptionDescriptor'] = ResolversParentTypes['RegistrationOptionDescriptor']> = ResolversObject<{
  destinationHost?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  destinationKind?: Resolver<ResolversTypes['DestinationKind'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  label?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  lowConfidence?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  maskedPhone?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  type?: Resolver<ResolversTypes['RegistrationOptionType'], ParentType, ContextType>;
  whatsAppMessage?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType, RequireFields<RegistrationOptionDescriptorWhatsAppMessageArgs, 'locale'>>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type RelatedEventGroupResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['RelatedEventGroup'] = ResolversParentTypes['RelatedEventGroup']> = ResolversObject<{
  eventIds?: Resolver<Array<ResolversTypes['ID']>, ParentType, ContextType>;
  extractionProgress?: Resolver<ResolversTypes['PostEventsCompleteness'], ParentType, ContextType>;
  postId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ReplayActorRunResultResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ReplayActorRunResult'] = ResolversParentTypes['ReplayActorRunResult']> = ResolversObject<{
  message?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  postsPersisted?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  success?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ReportResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Report'] = ResolversParentTypes['Report']> = ResolversObject<{
  createdAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  details?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  event?: Resolver<ResolversTypes['Event'], ParentType, ContextType>;
  eventId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  moderatorIgnored?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  reason?: Resolver<ResolversTypes['ReportReason'], ParentType, ContextType>;
  reporterUserId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  resolvedAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  resolvedByModeratorId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  status?: Resolver<ResolversTypes['ReportStatus'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ReprocessResultResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ReprocessResult'] = ResolversParentTypes['ReprocessResult']> = ResolversObject<{
  message?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  queueId?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  success?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ResolveScheduleTimezoneResultResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ResolveScheduleTimezoneResult'] = ResolversParentTypes['ResolveScheduleTimezoneResult']> = ResolversObject<{
  scheduleId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  timezone?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  timezoneStatus?: Resolver<ResolversTypes['ScheduleTimezoneStatus'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ResolvedAiEventFilterResultResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ResolvedAIEventFilterResult'] = ResolversParentTypes['ResolvedAIEventFilterResult']> = ResolversObject<{
  caveats?: Resolver<Array<ResolversTypes['String']>, ParentType, ContextType>;
  expression?: Resolver<ResolversTypes['FilterNode'], ParentType, ContextType>;
  resolvedFilter?: Resolver<ResolversTypes['EventFilter'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type RetryJobResultResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['RetryJobResult'] = ResolversParentTypes['RetryJobResult']> = ResolversObject<{
  activeCount?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  cap?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  errorCode?: Resolver<Maybe<ResolversTypes['JobStartErrorCode']>, ParentType, ContextType>;
  job?: Resolver<Maybe<ResolversTypes['Job']>, ParentType, ContextType>;
  maxQueued?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  outcome?: Resolver<ResolversTypes['RetryJobOutcome'], ParentType, ContextType>;
  reservedCount?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  retryNotBefore?: Resolver<Maybe<ResolversTypes['DateTime']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ScheduleResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Schedule'] = ResolversParentTypes['Schedule']> = ResolversObject<{
  applicableDaysOfWeek?: Resolver<Maybe<Array<ResolversTypes['DayOfWeek']>>, ParentType, ContextType>;
  createdAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  datePrecision?: Resolver<ResolversTypes['DatePrecision'], ParentType, ContextType>;
  displayEndDate?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  displayIsDummy?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  displayStartDate?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  eventEndDate?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  eventEndTime?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  eventId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  eventStartDate?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  eventStartTime?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  isAddedToCalendar?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  isDisplay?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  isMainSchedule?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  location?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  locationDetails?: Resolver<Maybe<ResolversTypes['LocationDetails']>, ParentType, ContextType>;
  locationKeywords?: Resolver<Maybe<Array<ResolversTypes['String']>>, ParentType, ContextType>;
  performers?: Resolver<Maybe<Array<ResolversTypes['String']>>, ParentType, ContextType>;
  registrationUrl?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  stage?: Resolver<ResolversTypes['ScheduleStage'], ParentType, ContextType>;
  ticketPrice?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  ticketUrl?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  timezone?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  timezoneStatus?: Resolver<Maybe<ResolversTypes['ScheduleTimezoneStatus']>, ParentType, ContextType>;
  title?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  updatedAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ScoutFilterResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ScoutFilter'] = ResolversParentTypes['ScoutFilter']> = ResolversObject<{
  categories?: Resolver<Array<ResolversTypes['EventCategory']>, ParentType, ContextType>;
  createdAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  deletedAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  keyword?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  location?: Resolver<Maybe<ResolversTypes['ScoutFilterLocation']>, ParentType, ContextType>;
  notificationRequested?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  position?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  time?: Resolver<Maybe<ResolversTypes['ScoutTimeWindow']>, ParentType, ContextType>;
  types?: Resolver<Array<ResolversTypes['EventType']>, ParentType, ContextType>;
  updatedAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ScoutFilterChangeResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ScoutFilterChange'] = ResolversParentTypes['ScoutFilterChange']> = ResolversObject<{
  filter?: Resolver<ResolversTypes['ScoutFilter'], ParentType, ContextType>;
  interestChange?: Resolver<ResolversTypes['FeatureInterestChange'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ScoutFilterListResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ScoutFilterList'] = ResolversParentTypes['ScoutFilterList']> = ResolversObject<{
  items?: Resolver<Array<ResolversTypes['ScoutFilter']>, ParentType, ContextType>;
  limit?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ScoutFilterLocationResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ScoutFilterLocation'] = ResolversParentTypes['ScoutFilterLocation']> = ResolversObject<{
  coordinates?: Resolver<Maybe<ResolversTypes['Coordinates']>, ParentType, ContextType>;
  kind?: Resolver<ResolversTypes['ScoutLocationKind'], ParentType, ContextType>;
  label?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  locationPreferenceId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  radiusMeters?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ScraperActorRunResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ScraperActorRun'] = ResolversParentTypes['ScraperActorRun']> = ResolversObject<{
  completedAt?: Resolver<Maybe<ResolversTypes['DateTime']>, ParentType, ContextType>;
  createdAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  errorMessage?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  itemCount?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  pendingJobId?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  profileId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  rawInput?: Resolver<ResolversTypes['JSON'], ParentType, ContextType>;
  rawOutput?: Resolver<Maybe<ResolversTypes['JSON']>, ParentType, ContextType>;
  runId?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  startedAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  status?: Resolver<ResolversTypes['ActorRunStatus'], ParentType, ContextType>;
  triggerMode?: Resolver<ResolversTypes['ActorRunTriggerMode'], ParentType, ContextType>;
  updatedAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  vendor?: Resolver<ResolversTypes['ActorRunVendor'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type SocialMediaAccountProfileResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['SocialMediaAccountProfile'] = ResolversParentTypes['SocialMediaAccountProfile']> = ResolversObject<{
  accountId?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  accountType?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  accountTypeStatus?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  defaultLocation?: Resolver<Maybe<ResolversTypes['LocationDetails']>, ParentType, ContextType>;
  description?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  displayName?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  hasPendingDefaultLocationReview?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  imageStorageOptInSource?: Resolver<Maybe<ResolversTypes['ImageStorageOptInSource']>, ParentType, ContextType>;
  isImageStorageOptedIn?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  isScrapeInProgress?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  lastPostDate?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  lastScrapedAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  platform?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  profileImageUrl?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  username?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type SocialMediaAccountProfileConnectionResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['SocialMediaAccountProfileConnection'] = ResolversParentTypes['SocialMediaAccountProfileConnection']> = ResolversObject<{
  edges?: Resolver<Array<ResolversTypes['SocialMediaAccountProfileEdge']>, ParentType, ContextType>;
  pageInfo?: Resolver<ResolversTypes['PageInfo'], ParentType, ContextType>;
  totalCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type SocialMediaAccountProfileEdgeResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['SocialMediaAccountProfileEdge'] = ResolversParentTypes['SocialMediaAccountProfileEdge']> = ResolversObject<{
  cursor?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  node?: Resolver<ResolversTypes['SocialMediaAccountProfile'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type StartPostReextractionPreviewResultResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['StartPostReextractionPreviewResult'] = ResolversParentTypes['StartPostReextractionPreviewResult']> = ResolversObject<{
  errorCode?: Resolver<Maybe<ResolversTypes['ExtractionErrorCode']>, ParentType, ContextType>;
  errorMessage?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  jobId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type SubscribeToAccountResultResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['SubscribeToAccountResult'] = ResolversParentTypes['SubscribeToAccountResult']> = ResolversObject<{
  alreadySubscribed?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  subscription?: Resolver<ResolversTypes['Subscription'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type SubscriptionResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Subscription'] = ResolversParentTypes['Subscription']> = ResolversObject<{
  account?: SubscriptionResolver<ResolversTypes['SocialMediaAccountProfile'], "account", ParentType, ContextType>;
  accountId?: SubscriptionResolver<ResolversTypes['ID'], "accountId", ParentType, ContextType>;
  activityState?: SubscriptionResolver<ResolversTypes['SubscriptionActivityState'], "activityState", ParentType, ContextType>;
  createdAt?: SubscriptionResolver<ResolversTypes['String'], "createdAt", ParentType, ContextType>;
  id?: SubscriptionResolver<ResolversTypes['ID'], "id", ParentType, ContextType>;
  isInactive?: SubscriptionResolver<ResolversTypes['Boolean'], "isInactive", ParentType, ContextType>;
  isNewlyAdded?: SubscriptionResolver<ResolversTypes['Boolean'], "isNewlyAdded", ParentType, ContextType>;
  latestPostAt?: SubscriptionResolver<Maybe<ResolversTypes['String']>, "latestPostAt", ParentType, ContextType>;
  pendingExtractionCount?: SubscriptionResolver<ResolversTypes['Int'], "pendingExtractionCount", ParentType, ContextType>;
}>;

export type SuggestedEventMatchResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['SuggestedEventMatch'] = ResolversParentTypes['SuggestedEventMatch']> = ResolversObject<{
  candidateEvent?: Resolver<ResolversTypes['Event'], ParentType, ContextType>;
  createdAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  event?: Resolver<ResolversTypes['Event'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  score?: Resolver<ResolversTypes['Float'], ParentType, ContextType>;
  status?: Resolver<ResolversTypes['SuggestedEventMatchStatus'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type SuggestedEventMatchConnectionResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['SuggestedEventMatchConnection'] = ResolversParentTypes['SuggestedEventMatchConnection']> = ResolversObject<{
  edges?: Resolver<Array<ResolversTypes['SuggestedEventMatchEdge']>, ParentType, ContextType>;
  pageInfo?: Resolver<ResolversTypes['PageInfo'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type SuggestedEventMatchEdgeResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['SuggestedEventMatchEdge'] = ResolversParentTypes['SuggestedEventMatchEdge']> = ResolversObject<{
  cursor?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  node?: Resolver<ResolversTypes['SuggestedEventMatch'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type SuggestedEventMatchResolutionResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['SuggestedEventMatchResolution'] = ResolversParentTypes['SuggestedEventMatchResolution']> = ResolversObject<{
  mergeId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  suggestion?: Resolver<ResolversTypes['SuggestedEventMatch'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ToggleCalendarAdditionResultResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ToggleCalendarAdditionResult'] = ResolversParentTypes['ToggleCalendarAdditionResult']> = ResolversObject<{
  eventId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  isAddedToCalendar?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  scheduleId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ToggleFavoriteResultResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ToggleFavoriteResult'] = ResolversParentTypes['ToggleFavoriteResult']> = ResolversObject<{
  eventId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  favoriteCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  isFavorited?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type TriggerAccountScrapeResultResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['TriggerAccountScrapeResult'] = ResolversParentTypes['TriggerAccountScrapeResult']> = ResolversObject<{
  isInitialScrape?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  triggered?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type UnprocessedPayloadConnectionResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['UnprocessedPayloadConnection'] = ResolversParentTypes['UnprocessedPayloadConnection']> = ResolversObject<{
  edges?: Resolver<Array<ResolversTypes['UnprocessedPayloadEdge']>, ParentType, ContextType>;
  pageInfo?: Resolver<ResolversTypes['PageInfo'], ParentType, ContextType>;
  totalCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type UnprocessedPayloadEdgeResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['UnprocessedPayloadEdge'] = ResolversParentTypes['UnprocessedPayloadEdge']> = ResolversObject<{
  cursor?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  node?: Resolver<ResolversTypes['UnprocessedScraperPayload'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type UnprocessedScraperPayloadResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['UnprocessedScraperPayload'] = ResolversParentTypes['UnprocessedScraperPayload']> = ResolversObject<{
  context?: Resolver<ResolversTypes['PayloadContext'], ParentType, ContextType>;
  createdAt?: Resolver<ResolversTypes['DateTime'], ParentType, ContextType>;
  deletedAt?: Resolver<Maybe<ResolversTypes['DateTime']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  rawPayload?: Resolver<ResolversTypes['JSON'], ParentType, ContextType>;
  validationError?: Resolver<Array<ResolversTypes['ValidationErrorDetail']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type UserLocationResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['UserLocation'] = ResolversParentTypes['UserLocation']> = ResolversObject<{
  createdAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  locationDetails?: Resolver<ResolversTypes['LocationDetails'], ParentType, ContextType>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  radius?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  updatedAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type UserSettingsResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['UserSettings'] = ResolversParentTypes['UserSettings']> = ResolversObject<{
  createdAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  hidePastEventsAfterDays?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  keepViewHistory?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  personalizationAvailable?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  personalizationEnabled?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  pushNotificationsEnabled?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  updatedAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ValidationErrorResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ValidationError'] = ResolversParentTypes['ValidationError']> = ResolversObject<{
  field?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  message?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type ValidationErrorDetailResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['ValidationErrorDetail'] = ResolversParentTypes['ValidationErrorDetail']> = ResolversObject<{
  instancePath?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  keyword?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  message?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  params?: Resolver<Maybe<ResolversTypes['JSON']>, ParentType, ContextType>;
  schemaPath?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type WidgetResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Widget'] = ResolversParentTypes['Widget']> = ResolversObject<{
  createdAt?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  deletedAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  displayMode?: Resolver<ResolversTypes['WidgetDisplayMode'], ParentType, ContextType>;
  expression?: Resolver<ResolversTypes['FilterNode'], ParentType, ContextType>;
  filters?: Resolver<Maybe<ResolversTypes['EventFilter']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  ownerUserId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  theme?: Resolver<ResolversTypes['WidgetTheme'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type Resolvers<ContextType = GraphQLContext> = ResolversObject<{
  AIEventFilter?: AiEventFilterResolvers<ContextType>;
  AccountTypeClassificationReview?: AccountTypeClassificationReviewResolvers<ContextType>;
  AccountVote?: AccountVoteResolvers<ContextType>;
  ActorRunConnection?: ActorRunConnectionResolvers<ContextType>;
  ActorRunEdge?: ActorRunEdgeResolvers<ContextType>;
  AddressSuggestion?: AddressSuggestionResolvers<ContextType>;
  ApiKey?: ApiKeyResolvers<ContextType>;
  ApplyPostReextractionResult?: ApplyPostReextractionResultResolvers<ContextType>;
  ApplyReextractionEventRef?: ApplyReextractionEventRefResolvers<ContextType>;
  ApplyReextractionPlacedEvent?: ApplyReextractionPlacedEventResolvers<ContextType>;
  ApplyReextractionSummary?: ApplyReextractionSummaryResolvers<ContextType>;
  ConsentStatus?: ConsentStatusResolvers<ContextType>;
  Coordinates?: CoordinatesResolvers<ContextType>;
  Correction?: CorrectionResolvers<ContextType>;
  DateRangeFilter?: DateRangeFilterResolvers<ContextType>;
  DateTime?: GraphQLScalarType;
  DefaultLocationChangeRequest?: DefaultLocationChangeRequestResolvers<ContextType>;
  DiscoveryInfo?: DiscoveryInfoResolvers<ContextType>;
  DiscoveryRefresh?: DiscoveryRefreshResolvers<ContextType>;
  EmbedDomain?: EmbedDomainResolvers<ContextType>;
  Event?: EventResolvers<ContextType>;
  EventConnection?: EventConnectionResolvers<ContextType>;
  EventFilter?: EventFilterResolvers<ContextType>;
  EventGroup?: EventGroupResolvers<ContextType>;
  EventGroupConnection?: EventGroupConnectionResolvers<ContextType>;
  EventGroupEdge?: EventGroupEdgeResolvers<ContextType>;
  EventLink?: EventLinkResolvers<ContextType>;
  EventLinkDescriptor?: EventLinkDescriptorResolvers<ContextType>;
  EventSourcePost?: EventSourcePostResolvers<ContextType>;
  EventTier?: EventTierResolvers<ContextType>;
  ExtractEventDataFromUrlResult?: ExtractEventDataFromUrlResultResolvers<ContextType>;
  ExtractionJobStatus?: ExtractionJobStatusResolvers<ContextType>;
  ExtractionQuota?: ExtractionQuotaResolvers<ContextType>;
  FeatureInterestResult?: FeatureInterestResultResolvers<ContextType>;
  FilterNode?: FilterNodeResolvers<ContextType>;
  HighlightEntry?: HighlightEntryResolvers<ContextType>;
  InstagramEmbed?: InstagramEmbedResolvers<ContextType>;
  InstagramEmbedBySlug?: InstagramEmbedBySlugResolvers<ContextType>;
  JSON?: GraphQLScalarType;
  Job?: JobResolvers<ContextType>;
  JobAttempt?: JobAttemptResolvers<ContextType>;
  JobConnection?: JobConnectionResolvers<ContextType>;
  JobEdge?: JobEdgeResolvers<ContextType>;
  JobImage?: JobImageResolvers<ContextType>;
  JobModeratorDetails?: JobModeratorDetailsResolvers<ContextType>;
  JobOutcome?: JobOutcomeResolvers<ContextType>;
  JobOwner?: JobOwnerResolvers<ContextType>;
  JobQueueInfo?: JobQueueInfoResolvers<ContextType>;
  JobRefreshReport?: JobRefreshReportResolvers<ContextType>;
  JobStep?: JobStepResolvers<ContextType>;
  JobSubject?: JobSubjectResolvers<ContextType>;
  JobWaitingInfo?: JobWaitingInfoResolvers<ContextType>;
  LocationDetails?: LocationDetailsResolvers<ContextType>;
  LocationFilter?: LocationFilterResolvers<ContextType>;
  Me?: MeResolvers<ContextType>;
  Mutation?: MutationResolvers<ContextType>;
  OutboundLinkBlock?: OutboundLinkBlockResolvers<ContextType>;
  OutboundLinkResolution?: OutboundLinkResolutionResolvers<ContextType>;
  PageInfo?: PageInfoResolvers<ContextType>;
  ParserVersion?: ParserVersionResolvers<ContextType>;
  PayloadContext?: PayloadContextResolvers<ContextType>;
  Post?: PostResolvers<ContextType>;
  PostConnection?: PostConnectionResolvers<ContextType>;
  PostReextractionPreview?: PostReextractionPreviewResolvers<ContextType>;
  PostReextractionPreviewStatus?: PostReextractionPreviewStatusResolvers<ContextType>;
  ProposedEventCorrectionData?: ProposedEventCorrectionDataResolvers<ContextType>;
  ProposedScheduleCorrectionData?: ProposedScheduleCorrectionDataResolvers<ContextType>;
  PublicWidget?: PublicWidgetResolvers<ContextType>;
  Query?: QueryResolvers<ContextType>;
  RankedAccountVote?: RankedAccountVoteResolvers<ContextType>;
  ReextractionPreviewDedup?: ReextractionPreviewDedupResolvers<ContextType>;
  ReextractionPreviewEvent?: ReextractionPreviewEventResolvers<ContextType>;
  ReextractionPreviewLink?: ReextractionPreviewLinkResolvers<ContextType>;
  ReextractionPreviewRegistrationOption?: ReextractionPreviewRegistrationOptionResolvers<ContextType>;
  ReextractionPreviewSchedule?: ReextractionPreviewScheduleResolvers<ContextType>;
  RegionVoteBucket?: RegionVoteBucketResolvers<ContextType>;
  RegistrationContactReveal?: RegistrationContactRevealResolvers<ContextType>;
  RegistrationOptionDescriptor?: RegistrationOptionDescriptorResolvers<ContextType>;
  RelatedEventGroup?: RelatedEventGroupResolvers<ContextType>;
  ReplayActorRunResult?: ReplayActorRunResultResolvers<ContextType>;
  Report?: ReportResolvers<ContextType>;
  ReprocessResult?: ReprocessResultResolvers<ContextType>;
  ResolveScheduleTimezoneResult?: ResolveScheduleTimezoneResultResolvers<ContextType>;
  ResolvedAIEventFilterResult?: ResolvedAiEventFilterResultResolvers<ContextType>;
  RetryJobResult?: RetryJobResultResolvers<ContextType>;
  Schedule?: ScheduleResolvers<ContextType>;
  ScoutFilter?: ScoutFilterResolvers<ContextType>;
  ScoutFilterChange?: ScoutFilterChangeResolvers<ContextType>;
  ScoutFilterList?: ScoutFilterListResolvers<ContextType>;
  ScoutFilterLocation?: ScoutFilterLocationResolvers<ContextType>;
  ScraperActorRun?: ScraperActorRunResolvers<ContextType>;
  SocialMediaAccountProfile?: SocialMediaAccountProfileResolvers<ContextType>;
  SocialMediaAccountProfileConnection?: SocialMediaAccountProfileConnectionResolvers<ContextType>;
  SocialMediaAccountProfileEdge?: SocialMediaAccountProfileEdgeResolvers<ContextType>;
  StartPostReextractionPreviewResult?: StartPostReextractionPreviewResultResolvers<ContextType>;
  SubscribeToAccountResult?: SubscribeToAccountResultResolvers<ContextType>;
  Subscription?: SubscriptionResolvers<ContextType>;
  SuggestedEventMatch?: SuggestedEventMatchResolvers<ContextType>;
  SuggestedEventMatchConnection?: SuggestedEventMatchConnectionResolvers<ContextType>;
  SuggestedEventMatchEdge?: SuggestedEventMatchEdgeResolvers<ContextType>;
  SuggestedEventMatchResolution?: SuggestedEventMatchResolutionResolvers<ContextType>;
  ToggleCalendarAdditionResult?: ToggleCalendarAdditionResultResolvers<ContextType>;
  ToggleFavoriteResult?: ToggleFavoriteResultResolvers<ContextType>;
  TriggerAccountScrapeResult?: TriggerAccountScrapeResultResolvers<ContextType>;
  UnprocessedPayloadConnection?: UnprocessedPayloadConnectionResolvers<ContextType>;
  UnprocessedPayloadEdge?: UnprocessedPayloadEdgeResolvers<ContextType>;
  UnprocessedScraperPayload?: UnprocessedScraperPayloadResolvers<ContextType>;
  UserLocation?: UserLocationResolvers<ContextType>;
  UserSettings?: UserSettingsResolvers<ContextType>;
  ValidationError?: ValidationErrorResolvers<ContextType>;
  ValidationErrorDetail?: ValidationErrorDetailResolvers<ContextType>;
  Widget?: WidgetResolvers<ContextType>;
}>;

