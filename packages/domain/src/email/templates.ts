import { EmailTemplateKey } from './types.js';

export const EMAIL_TEMPLATES: Record<EmailTemplateKey, { subject: string; html: string; text: string }> = {
  QUOTA_EXHAUSTION_WARNING: {
    subject: 'Action needed: some FestDaily posts are still waiting to be processed',
    html: `<p>Hello {{userName}},</p>
<p><strong>{{queuedPostCount}}</strong> posts from accounts you follow, added in the last {{windowDays}} days, have still not been processed after more than <strong>{{queuedDays}}</strong> days.</p>
<p>Either no working Gemini API key is available for them, or the available keys have been hitting their request limits (per minute or per day).</p>
<p>You can check your key, or add another one, here: <a href="{{apiKeyManagementUrl}}">{{apiKeyManagementUrl}}</a></p>`,
    text: `Hello {{userName}},

{{queuedPostCount}} posts from accounts you follow, added in the last {{windowDays}} days, have still not been processed after more than {{queuedDays}} days.

Either no working Gemini API key is available for them, or the available keys have been hitting their request limits (per minute or per day).

You can check your key, or add another one, here: {{apiKeyManagementUrl}}`,
  },
  INVALID_API_KEY_ALERT: {
    subject: 'Action Required: One of your FestDaily API keys is no longer working',
    html: `<p>Hello {{userName}},</p>
<p>One of your FestDaily API keys is no longer working. We detected <strong>{{invalidAttemptCount}}</strong> consecutive failed extraction attempts using this key. As a result, shared-subscription push notifications relying on this key have been paused.</p>
<p>Please review or replace your API key via: <a href="{{apiKeyManagementUrl}}">{{apiKeyManagementUrl}}</a></p>`,
    text: `Hello {{userName}},

One of your FestDaily API keys is no longer working. We detected {{invalidAttemptCount}} consecutive failed extraction attempts using this key. As a result, shared-subscription push notifications relying on this key have been paused.

Please review or replace your API key via: {{apiKeyManagementUrl}}`,
  },
  DANGEROUS_EVENT_MODERATOR_ALERT: {
    subject: '[FestDaily Moderation] Dangerous event reported: {{eventName}}',
    html: `<p>A user has reported the event "<strong>{{eventName}}</strong>" as dangerous.</p>
<p>Please review this item and take appropriate action on the Moderator Items page: <a href="{{moderatorReviewUrl}}">{{moderatorReviewUrl}}</a></p>`,
    text: `A user has reported the event "{{eventName}}" as dangerous.

Please review this item and take appropriate action on the Moderator Items page: {{moderatorReviewUrl}}`,
  },
  SYSTEM_ERROR_ALERT: {
    subject: '[FestDaily System Alert] {{source}}',
    html: `<p><strong>Source:</strong> {{source}}</p>
<p><strong>Message:</strong> {{message}}</p>
<p><strong>Context:</strong> {{context}}</p>
<p><strong>Timestamp:</strong> {{timestamp}}</p>`,
    text: `Source: {{source}}
Message: {{message}}
Context: {{context}}
Timestamp: {{timestamp}}`,
  },
  DEFAULT_LOCATION_CHANGE_AWAITING_APPROVAL_ALERT: {
    subject: '[FestDaily Moderation] Action needed: low-confidence location change for {{accountDisplayName}}',
    html: `<p>An AI-inferred default location change for the social media account "<strong>{{accountDisplayName}}</strong>" has low confidence (<strong>{{confidenceScorePercent}}</strong>) and is waiting on your decision before it takes effect.</p>
<p><strong>Current Location:</strong> {{previousLocationText}}</p>
<p><strong>Suggested Location:</strong> {{newLocationText}}</p>
<p>The subscriber's Default Location will stay unchanged until you approve or reject this suggestion. Please review it on the Moderator Items page: <a href="{{moderatorReviewUrl}}">{{moderatorReviewUrl}}</a></p>`,
    text: `An AI-inferred default location change for the social media account "{{accountDisplayName}}" has low confidence ({{confidenceScorePercent}}) and is waiting on your decision before it takes effect.

Current Location: {{previousLocationText}}
Suggested Location: {{newLocationText}}

The subscriber's Default Location will stay unchanged until you approve or reject this suggestion. Please review it on the Moderator Items page: {{moderatorReviewUrl}}`,
  },

  DEFAULT_LOCATION_CHANGE_MODERATOR_ALERT: {
    subject: '[FestDaily Moderation] Default location changed for account: {{accountDisplayName}}',
    html: `<p>A subscriber has edited the default location set for the social media account "<strong>{{accountDisplayName}}</strong>".</p>
<p><strong>Previous Location:</strong> {{previousLocationText}}</p>
<p><strong>New Location:</strong> {{newLocationText}}</p>
<p>Please review this change and take appropriate action on the Moderator Items page: <a href="{{moderatorReviewUrl}}">{{moderatorReviewUrl}}</a></p>`,
    text: `A subscriber has edited the default location set for the social media account "{{accountDisplayName}}".

Previous Location: {{previousLocationText}}
New Location: {{newLocationText}}

Please review this change and take appropriate action on the Moderator Items page: {{moderatorReviewUrl}}`,
  },

  SCRAPER_AUDIT_TRAIL_FAILURE_ALERT: {
    subject: '[FestDaily Moderation] Scraper audit-trail write failed: {{source}}',
    html: `<p>A write to the scraper audit trail failed and was silently dropped or unlinked.</p>
<p><strong>Source:</strong> {{source}}</p>
<p><strong>Message:</strong> {{message}}</p>
<p><strong>Context:</strong> {{context}}</p>
<p>Please review this item and take appropriate action on the Moderator Items page: <a href="{{moderatorReviewUrl}}">{{moderatorReviewUrl}}</a></p>`,
    text: `A write to the scraper audit trail failed and was silently dropped or unlinked.

Source: {{source}}
Message: {{message}}
Context: {{context}}

Please review this item and take appropriate action on the Moderator Items page: {{moderatorReviewUrl}}`,
  },
  SCRAPER_PROVIDER_DOWN_MODERATOR_ALERT: {
    subject: '[FestDaily Moderation] Scraper provider "{{provider}}" has been down for {{consecutiveFailureDays}} consecutive days',
    html: `<p>The scraper provider "<strong>{{provider}}</strong>" has failed every trigger attempt for <strong>{{consecutiveFailureDays}}</strong> consecutive days.</p>
<p>{{failureReasonSummary}}</p>
<p>Scrape traffic may be silently funneling entirely onto the remaining provider's budget. Please investigate the provider's credentials/status.</p>
<p>Review scraper status on the Moderator Tools page: <a href="{{moderatorReviewUrl}}">{{moderatorReviewUrl}}</a></p>`,
    text: `The scraper provider "{{provider}}" has failed every trigger attempt for {{consecutiveFailureDays}} consecutive days.

{{failureReasonSummary}}

Scrape traffic may be silently funneling entirely onto the remaining provider's budget. Please investigate the provider's credentials/status.

Review scraper status on the Moderator Tools page: {{moderatorReviewUrl}}`,
  },
  JOB_FINISHED_MODERATOR_NOTICE: {
    subject: '[FestDaily] Job finished / Tugas selesai: {{summaryEn}}',
    html: `<p>{{summaryEn}}</p>
<p>See it on the Jobs page: <a href="{{moderatorReviewUrl}}">{{moderatorReviewUrl}}</a></p>
<p>{{summaryId}}</p>
<p>Lihat di halaman Tugas: <a href="{{moderatorReviewUrl}}">{{moderatorReviewUrl}}</a></p>`,
    text: `{{summaryEn}}

See it on the Jobs page: {{moderatorReviewUrl}}

{{summaryId}}

Lihat di halaman Tugas: {{moderatorReviewUrl}}`,
  },
};
