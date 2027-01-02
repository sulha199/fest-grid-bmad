export type EmailTemplateKey =
  | 'QUOTA_EXHAUSTION_WARNING'
  | 'INVALID_API_KEY_ALERT'
  | 'DANGEROUS_EVENT_MODERATOR_ALERT'
  | 'DEFAULT_LOCATION_CHANGE_AWAITING_APPROVAL_ALERT'
  | 'DEFAULT_LOCATION_CHANGE_MODERATOR_ALERT'
  | 'SYSTEM_ERROR_ALERT'
  | 'SCRAPER_AUDIT_TRAIL_FAILURE_ALERT'
  | 'SCRAPER_PROVIDER_DOWN_MODERATOR_ALERT'
  | 'JOB_FINISHED_MODERATOR_NOTICE';

export interface EmailTemplateVariables {
  QUOTA_EXHAUSTION_WARNING: {
    userName: string;
    queuedPostCount: number;
    queuedDays: number;
    windowDays: number;
    apiKeyManagementUrl: string;
  };
  INVALID_API_KEY_ALERT: {
    userName: string;
    invalidAttemptCount: number;
    apiKeyManagementUrl: string;
  };
  DANGEROUS_EVENT_MODERATOR_ALERT: {
    eventName: string;
    moderatorReviewUrl: string;
  };
  SYSTEM_ERROR_ALERT: {
    source: string;
    message: string;
    context: string;
    timestamp: string;
  };
  DEFAULT_LOCATION_CHANGE_AWAITING_APPROVAL_ALERT: {
    accountDisplayName: string;
    previousLocationText: string;
    newLocationText: string;
    confidenceScorePercent: string;
    moderatorReviewUrl: string;
  };
  DEFAULT_LOCATION_CHANGE_MODERATOR_ALERT: {
    accountDisplayName: string;
    previousLocationText: string;
    newLocationText: string;
    moderatorReviewUrl: string;
  };
  SCRAPER_AUDIT_TRAIL_FAILURE_ALERT: {
    source: string;
    message: string;
    context: string;
    moderatorReviewUrl: string;
  };
  SCRAPER_PROVIDER_DOWN_MODERATOR_ALERT: {
    provider: string;
    consecutiveFailureDays: number;
    moderatorReviewUrl: string;
    failureReasonSummary: string;
  };
  // Story 10.13 (notify when a job finishes). `jobId` is the throttle entity and is not printed.
  JOB_FINISHED_MODERATOR_NOTICE: {
    jobId: string;
    summaryEn: string;
    summaryId: string;
    moderatorReviewUrl: string;
  };
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}
