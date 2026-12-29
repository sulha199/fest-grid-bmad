import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './lib/test-support/source-scan.js';
import * as assert from 'node:assert';
import { getEventGroupDetectorInstants, isAnyEventGroupDetectorOn, isDiscoveryPersonalizationOn, loadBackendEnv, parseBooleanDefaultOn } from './env.js';

// Story 3.20 (Task 1.1) -- BLUR_FACES_BEFORE_AI is the first default-ON boolean env var in this
// file (every other boolean here, e.g. DATA_INGESTION_INLINE_FALLBACK_ENABLED, defaults off via
// a plain `=== 'true'` check), so its parser gets its own unit tests.

test('parseBooleanDefaultOn defaults to true when the value is undefined (unset env var)', () => {
  assert.strictEqual(parseBooleanDefaultOn(undefined, 'BLUR_FACES_BEFORE_AI'), true);
});

test('parseBooleanDefaultOn returns true for an explicit "true"', () => {
  assert.strictEqual(parseBooleanDefaultOn('true', 'BLUR_FACES_BEFORE_AI'), true);
});

test('parseBooleanDefaultOn returns false for an explicit "false"', () => {
  assert.strictEqual(parseBooleanDefaultOn('false', 'BLUR_FACES_BEFORE_AI'), false);
});

test('parseBooleanDefaultOn returns false for "0"', () => {
  assert.strictEqual(parseBooleanDefaultOn('0', 'BLUR_FACES_BEFORE_AI'), false);
});

test('parseBooleanDefaultOn is case-insensitive for "false" and "0"', () => {
  assert.strictEqual(parseBooleanDefaultOn('FALSE', 'BLUR_FACES_BEFORE_AI'), false);
  assert.strictEqual(parseBooleanDefaultOn('False', 'BLUR_FACES_BEFORE_AI'), false);
});

test('parseBooleanDefaultOn trims whitespace before comparing', () => {
  assert.strictEqual(parseBooleanDefaultOn('  false  ', 'BLUR_FACES_BEFORE_AI'), false);
  assert.strictEqual(parseBooleanDefaultOn('  0  ', 'BLUR_FACES_BEFORE_AI'), false);
});

test('parseBooleanDefaultOn treats any other value as true (default-on, not a strict allowlist)', () => {
  assert.strictEqual(parseBooleanDefaultOn('nonsense', 'BLUR_FACES_BEFORE_AI'), true);
  assert.strictEqual(parseBooleanDefaultOn('1', 'BLUR_FACES_BEFORE_AI'), true);
  assert.strictEqual(parseBooleanDefaultOn('', 'BLUR_FACES_BEFORE_AI'), true);
});

// GEMINI_FILTER_MODEL is optional (dedicated model for resolvePromptToEventFilter): a deploy that
// never sets it must keep working, so every "no usable value" shape falls back to the default.
function withGeminiFilterModel<T>(value: string | undefined, run: () => T): T {
  const originalModel = process.env.GEMINI_FILTER_MODEL;
  const originalPort = process.env.BACKEND_PORT;
  process.env.BACKEND_PORT ??= '4001';
  if (value === undefined) delete process.env.GEMINI_FILTER_MODEL;
  else process.env.GEMINI_FILTER_MODEL = value;
  try {
    return run();
  } finally {
    if (originalModel === undefined) delete process.env.GEMINI_FILTER_MODEL;
    else process.env.GEMINI_FILTER_MODEL = originalModel;
    if (originalPort === undefined) delete process.env.BACKEND_PORT;
    else process.env.BACKEND_PORT = originalPort;
  }
}

test('loadBackendEnv defaults geminiFilterModel to gemini-3.5-flash when GEMINI_FILTER_MODEL is unset, without throwing', () => {
  assert.strictEqual(withGeminiFilterModel(undefined, () => loadBackendEnv().geminiFilterModel), 'gemini-3.5-flash');
});

test('loadBackendEnv defaults geminiFilterModel when GEMINI_FILTER_MODEL is empty or whitespace-only', () => {
  assert.strictEqual(withGeminiFilterModel('', () => loadBackendEnv().geminiFilterModel), 'gemini-3.5-flash');
  assert.strictEqual(withGeminiFilterModel('   ', () => loadBackendEnv().geminiFilterModel), 'gemini-3.5-flash');
});

test('loadBackendEnv uses (and trims) an explicit GEMINI_FILTER_MODEL', () => {
  assert.strictEqual(withGeminiFilterModel(' gemini-custom ', () => loadBackendEnv().geminiFilterModel), 'gemini-custom');
});

// Epic 9 review (P12) + re-review: the prompt-filter rate-limit knobs must be whole numbers >= 1.
// `parseInt` alone read "1e3" as 1 and "10abc" as 10, so a typo silently became a different limit.
function withRateLimitEnv(name: string, value: string | undefined, run: () => unknown): unknown {
  const original = process.env[name];
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
  try {
    return run();
  } finally {
    if (original === undefined) delete process.env[name];
    else process.env[name] = original;
  }
}

test('loadBackendEnv reads whole-number prompt-filter rate-limit knobs, trimmed', () => {
  assert.strictEqual(
    withRateLimitEnv('PROMPT_FILTER_RATE_LIMIT_MAX_REQUESTS', ' 7 ', () => loadBackendEnv().promptFilterRateLimitMaxRequests),
    7
  );
  assert.strictEqual(
    withRateLimitEnv('PROMPT_FILTER_RATE_LIMIT_WINDOW_MINUTES', '15', () => loadBackendEnv().promptFilterRateLimitWindowMinutes),
    15
  );
});

test('loadBackendEnv rejects a prompt-filter rate-limit knob that is not a plain positive integer', () => {
  for (const bad of ['0', '-3', '1e3', '10abc', '1.5', '0x10', 'abc', ' ']) {
    assert.throws(
      () => withRateLimitEnv('PROMPT_FILTER_RATE_LIMIT_MAX_REQUESTS', bad, () => loadBackendEnv()),
      /PROMPT_FILTER_RATE_LIMIT_MAX_REQUESTS must be a positive integer/,
      JSON.stringify(bad)
    );
  }
  assert.throws(
    () => withRateLimitEnv('PROMPT_FILTER_RATE_LIMIT_WINDOW_MINUTES', '99999999999999999999', () => loadBackendEnv()),
    /PROMPT_FILTER_RATE_LIMIT_WINDOW_MINUTES must be a positive integer/
  );
});

// The alert-email budget for the public reportSystemError mutation: same rules as the knobs above.
test('loadBackendEnv defaults the alert-email budget to 10 per 10 minutes and reads whole-number overrides', () => {
  assert.strictEqual(withRateLimitEnv('SYSTEM_ERROR_ALERT_MAX_EMAILS', undefined, () => loadBackendEnv().systemErrorAlertMaxEmails), 10);
  assert.strictEqual(withRateLimitEnv('SYSTEM_ERROR_ALERT_WINDOW_MINUTES', undefined, () => loadBackendEnv().systemErrorAlertWindowMinutes), 10);
  assert.strictEqual(withRateLimitEnv('SYSTEM_ERROR_ALERT_MAX_EMAILS', ' 3 ', () => loadBackendEnv().systemErrorAlertMaxEmails), 3);
  assert.strictEqual(withRateLimitEnv('SYSTEM_ERROR_ALERT_WINDOW_MINUTES', '30', () => loadBackendEnv().systemErrorAlertWindowMinutes), 30);
});

// Story 12.10 part A2 (A2.2): the registration-contact budget is four tiers, parsed and range-checked when the environment loads.
test('loadBackendEnv defaults the registration-contact budget to four tiers and reads an override', () => {
  const name = 'REGISTRATION_CONTACT_BUDGET_TIERS';
  const defaults = [
    { maxRequests: 10, windowMinutes: 5 },
    { maxRequests: 30, windowMinutes: 60 },
    { maxRequests: 120, windowMinutes: 720 },
    { maxRequests: 200, windowMinutes: 1440 }
  ];
  assert.deepStrictEqual(withRateLimitEnv(name, undefined, () => loadBackendEnv().registrationContactBudgetTiers), defaults);
  assert.deepStrictEqual(withRateLimitEnv(name, '   ', () => loadBackendEnv().registrationContactBudgetTiers), defaults);
  assert.deepStrictEqual(withRateLimitEnv(name, ' 5 / 1 , 20/60 ', () => loadBackendEnv().registrationContactBudgetTiers), [
    { maxRequests: 5, windowMinutes: 1 },
    { maxRequests: 20, windowMinutes: 60 }
  ]);
  assert.deepStrictEqual(withRateLimitEnv(name, '10000/1440', () => loadBackendEnv().registrationContactBudgetTiers), [
    { maxRequests: 10_000, windowMinutes: 1_440 }
  ]);
  assert.strictEqual((withRateLimitEnv(name, '1/1,2/2,3/3,4/4,5/5,6/6', () => loadBackendEnv().registrationContactBudgetTiers) as unknown[]).length, 6);
});

test('loadBackendEnv rejects a malformed or out-of-range registration-contact tier table when the environment loads', () => {
  const name = 'REGISTRATION_CONTACT_BUDGET_TIERS';
  const bad: Array<[string, RegExp]> = [
    ['10', /<maxRequests>\/<windowMinutes>/],
    ['10/5,', /<maxRequests>\/<windowMinutes>/],
    ['10/5,,30/60', /<maxRequests>\/<windowMinutes>/],
    ['a/5', /<maxRequests>\/<windowMinutes>/],
    ['1e3/5', /<maxRequests>\/<windowMinutes>/],
    ['-1/5', /<maxRequests>\/<windowMinutes>/],
    ['1.5/5', /<maxRequests>\/<windowMinutes>/],
    ['1/2/3', /<maxRequests>\/<windowMinutes>/],
    ['1/1,2/2,3/3,4/4,5/5,6/6,7/7', /1 to 6 tiers/],
    ['0/5', /maxRequests must be an integer from 1 to 10000/],
    ['10001/5', /maxRequests must be an integer from 1 to 10000/],
    ['10/0', /windowMinutes must be an integer from 1 to 1440/],
    ['10/1441', /windowMinutes must be an integer from 1 to 1440/],
    ['10/5,30/5', /windows must be strictly increasing/],
    ['10/60,30/5', /windows must be strictly increasing/],
    ['10/5,10/60', /maximum requests must be strictly increasing/],
    ['10/5,5/60', /maximum requests must be strictly increasing/]
  ];
  for (const [value, message] of bad) {
    assert.throws(() => withRateLimitEnv(name, value, () => loadBackendEnv()), message, JSON.stringify(value));
  }
});

test('the two single-window registration-contact settings of part A are gone', () => {
  const source = readFileSync(join(REPO_ROOT, 'apps/backend/src/env.ts'), 'utf8');
  assert.ok(!source.includes('REGISTRATION_CONTACT_BUDGET_MAX_REQUESTS'));
  assert.ok(!source.includes('REGISTRATION_CONTACT_BUDGET_WINDOW_MINUTES'));
});

test('loadBackendEnv defaults the moderator-notification cooldown to 60 minutes, reads an override and rejects a bad value (Story 0.i1a)', () => {
  assert.strictEqual(withRateLimitEnv('MODERATOR_NOTIFY_COOLDOWN_MINUTES', undefined, () => loadBackendEnv().moderatorNotifyCooldownMinutes), 60);
  assert.strictEqual(withRateLimitEnv('MODERATOR_NOTIFY_COOLDOWN_MINUTES', ' 15 ', () => loadBackendEnv().moderatorNotifyCooldownMinutes), 15);
  for (const bad of ['0', '-3', '1e3', '10abc', '1.5']) {
    assert.throws(
      () => withRateLimitEnv('MODERATOR_NOTIFY_COOLDOWN_MINUTES', bad, () => loadBackendEnv()),
      /MODERATOR_NOTIFY_COOLDOWN_MINUTES must be a positive integer/,
      JSON.stringify(bad)
    );
  }
  // The cap keeps the 30-day prune from deleting a live window (7 days is accepted, one minute more is not).
  assert.strictEqual(withRateLimitEnv('MODERATOR_NOTIFY_COOLDOWN_MINUTES', '10080', () => loadBackendEnv().moderatorNotifyCooldownMinutes), 10080);
  assert.throws(
    () => withRateLimitEnv('MODERATOR_NOTIFY_COOLDOWN_MINUTES', '10081', () => loadBackendEnv()),
    /MODERATOR_NOTIFY_COOLDOWN_MINUTES must be at most 10080/
  );
});

test('loadBackendEnv rejects an alert-email budget knob that is not a plain positive integer', () => {
  for (const name of ['SYSTEM_ERROR_ALERT_MAX_EMAILS', 'SYSTEM_ERROR_ALERT_WINDOW_MINUTES']) {
    for (const bad of ['0', '-3', '1e3', '10abc', '1.5']) {
      assert.throws(
        () => withRateLimitEnv(name, bad, () => loadBackendEnv()),
        new RegExp(`${name} must be a positive integer`),
        `${name}=${JSON.stringify(bad)}`
      );
    }
  }
});

test('loadBackendEnv reads the job-engine settings and rejects anything that is not a plain positive integer (review of Story 10.1a)', () => {
  assert.strictEqual(withRateLimitEnv('JOB_ATTEMPT_DEADLINE_MS', ' 90000 ', () => loadBackendEnv().jobAttemptDeadlineMs), 90000);
  assert.strictEqual(withRateLimitEnv('JOB_WORKER_CLAIM_TTL_MINUTES', '7', () => loadBackendEnv().jobWorkerClaimTtlMinutes), 7);
  // A typo must fail loudly: '150s' read as NaN expired every job at once, and a TTL of 0 made every claim stale, so a
  // redelivered invoke ran the same job twice.
  for (const bad of ['0', '-3', '150s', '1e3', '1.5', 'abc', ' ']) {
    assert.throws(
      () => withRateLimitEnv('JOB_ATTEMPT_DEADLINE_MS', bad, () => loadBackendEnv()),
      /JOB_ATTEMPT_DEADLINE_MS must be a positive integer/,
      JSON.stringify(bad)
    );
    assert.throws(
      () => withRateLimitEnv('JOB_WORKER_CLAIM_TTL_MINUTES', bad, () => loadBackendEnv()),
      /JOB_WORKER_CLAIM_TTL_MINUTES must be a positive integer/,
      JSON.stringify(bad)
    );
  }
});


test('loadBackendEnv reads the admission and subscription-cap settings (Story 10.3) with their defaults and rejects a bad value', () => {
  const settings = [
    ['MAX_CONCURRENT_JOBS_PER_USER', 'maxConcurrentJobsPerUser', 3, '6'],
    ['MAX_QUEUED_JOBS_PER_USER', 'maxQueuedJobsPerUser', 10, '12'],
    ['JOB_QUEUE_MAX_WAIT_MINUTES', 'jobQueueMaxWaitMinutes', 30, '45'],
    ['JOBS_HISTORY_RETENTION_DAYS', 'jobsHistoryRetentionDays', 30, '60'],
    ['JOB_NOTIFY_WINDOW_MINUTES', 'jobNotifyWindowMinutes', 10, '20'],
    ['JOB_NOTIFY_GRACE_SECONDS', 'jobNotifyGraceSeconds', 45, '30'],
    ['JOB_NOTIFY_MAX_AGE_MINUTES', 'jobNotifyMaxAgeMinutes', 60, '90'],
    ['MAX_SUBSCRIBED_ACCOUNTS_FREE_USER', 'maxSubscribedAccountsFreeUser', 5, '8'],
    ['MAX_SCOUT_FILTERS_FREE_USER', 'maxScoutFiltersFreeUser', 3, '5'],
  ] as const;
  for (const [name, key, fallback, custom] of settings) {
    assert.strictEqual(withRateLimitEnv(name, undefined, () => loadBackendEnv()[key]), fallback, `${name} default`);
    assert.strictEqual(withRateLimitEnv(name, custom, () => loadBackendEnv()[key]), Number(custom), `${name} custom`);
    for (const bad of ['0', '-1', '3x', '1.5', ' ']) {
      assert.throws(
        () => withRateLimitEnv(name, bad, () => loadBackendEnv()),
        new RegExp(`${name} must be a positive integer`),
        `${name}=${JSON.stringify(bad)}`
      );
    }
  }
});

test('loadBackendEnv reads POST_SCRAPER_PROVIDER_ORDER raw (parsed with its default by parsePostScraperOrder, Story 10.2)', () => {
  assert.strictEqual(withRateLimitEnv('POST_SCRAPER_PROVIDER_ORDER', undefined, () => loadBackendEnv().postScraperProviderOrder), undefined);
  assert.strictEqual(withRateLimitEnv('POST_SCRAPER_PROVIDER_ORDER', 'apify,brightdata', () => loadBackendEnv().postScraperProviderOrder), 'apify,brightdata');
});

test('loadBackendEnv reads REEXTRACT_REFRESH_BUDGET_MS (Story 10.6): default 120000, strict positive integer', () => {
  assert.strictEqual(withRateLimitEnv('REEXTRACT_REFRESH_BUDGET_MS', undefined, () => loadBackendEnv().reextractRefreshBudgetMs), 120000);
  assert.strictEqual(withRateLimitEnv('REEXTRACT_REFRESH_BUDGET_MS', ' 90000 ', () => loadBackendEnv().reextractRefreshBudgetMs), 90000);
  for (const bad of ['0', '-1', '2m', '1.5', ' ']) {
    assert.throws(
      () => withRateLimitEnv('REEXTRACT_REFRESH_BUDGET_MS', bad, () => loadBackendEnv()),
      /REEXTRACT_REFRESH_BUDGET_MS must be a positive integer/,
      JSON.stringify(bad)
    );
  }
});

test('loadBackendEnv reads BRIGHTDATA_SNAPSHOT_MAX_WAIT_MINUTES (Story 10.5): default 480, strict positive integer', () => {
  assert.strictEqual(withRateLimitEnv('BRIGHTDATA_SNAPSHOT_MAX_WAIT_MINUTES', undefined, () => loadBackendEnv().brightdataSnapshotMaxWaitMinutes), 480);
  assert.strictEqual(withRateLimitEnv('BRIGHTDATA_SNAPSHOT_MAX_WAIT_MINUTES', ' 120 ', () => loadBackendEnv().brightdataSnapshotMaxWaitMinutes), 120);
  for (const bad of ['0', '-1', '8h', '1.5', ' ']) {
    assert.throws(
      () => withRateLimitEnv('BRIGHTDATA_SNAPSHOT_MAX_WAIT_MINUTES', bad, () => loadBackendEnv()),
      /BRIGHTDATA_SNAPSHOT_MAX_WAIT_MINUTES must be a positive integer/,
      JSON.stringify(bad)
    );
  }
});

// Story 12.4 (AD-57 Rule 3): the event-link hash key has no default; the library, not the loader, decides what is too short.
test('loadBackendEnv reads LINK_ID_HMAC_SECRET with no default and no fallback', () => {
  assert.strictEqual(withRateLimitEnv('LINK_ID_HMAC_SECRET', undefined, () => loadBackendEnv().linkIdHmacSecret), undefined);
  assert.strictEqual(
    withRateLimitEnv('LINK_ID_HMAC_SECRET', 'test-only-fictitious-secret-0123456789', () => loadBackendEnv().linkIdHmacSecret),
    'test-only-fictitious-secret-0123456789'
  );
});

// Story 0.57 (AD-7): the proxy secret and the IP-hash key have no default and no fallback; the library decides what is too short.
test('loadBackendEnv reads GRAPHQL_PROXY_SECRET with no default and no fallback', () => {
  assert.strictEqual(withRateLimitEnv('GRAPHQL_PROXY_SECRET', undefined, () => loadBackendEnv().graphqlProxySecret), undefined);
  assert.strictEqual(
    withRateLimitEnv('GRAPHQL_PROXY_SECRET', 'test-only-fictitious-proxy-secret-0123456789', () => loadBackendEnv().graphqlProxySecret),
    'test-only-fictitious-proxy-secret-0123456789'
  );
});

test('loadBackendEnv reads CLIENT_IP_HMAC_SECRET with no default and no fallback', () => {
  assert.strictEqual(withRateLimitEnv('CLIENT_IP_HMAC_SECRET', undefined, () => loadBackendEnv().clientIpHmacSecret), undefined);
  assert.strictEqual(
    withRateLimitEnv('CLIENT_IP_HMAC_SECRET', 'test-only-fictitious-ip-hmac-secret-0123456789', () => loadBackendEnv().clientIpHmacSecret),
    'test-only-fictitious-ip-hmac-secret-0123456789'
  );
});

// Story 15.2 (AC 2): the Personalized Discovery switch is on only for the exact string "true", and loadBackendEnv() is not needed to read it.
test('isDiscoveryPersonalizationOn is true for "true" only (unset, empty and other spellings are off)', () => {
  const original = process.env.DISCOVERY_PERSONALIZATION_ENABLED;
  try {
    delete process.env.DISCOVERY_PERSONALIZATION_ENABLED;
    assert.strictEqual(isDiscoveryPersonalizationOn(), false);
    for (const value of ['', 'false', 'TRUE', '1', 'yes', ' true']) {
      process.env.DISCOVERY_PERSONALIZATION_ENABLED = value;
      assert.strictEqual(isDiscoveryPersonalizationOn(), false, `"${value}" is off`);
    }
    process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
    assert.strictEqual(isDiscoveryPersonalizationOn(), true);
  } finally {
    if (original === undefined) delete process.env.DISCOVERY_PERSONALIZATION_ENABLED;
    else process.env.DISCOVERY_PERSONALIZATION_ENABLED = original;
  }
});

// Story 13.1 (AD-63 Rule 5): the four event-group detector switches. Every one ships off; the value is the instant it was switched on.
const EVENT_GROUP_SWITCH_VARIABLES = [
  'EVENT_GROUP_DETECTOR_ACTIVITY',
  'EVENT_GROUP_DETECTOR_PROGRAMME_TITLE',
  'EVENT_GROUP_DETECTOR_SERIES_SAME_ACCOUNT',
  'EVENT_GROUP_DETECTOR_SERIES_CROSS_ACCOUNT',
] as const;

function withEventGroupSwitches(values: Partial<Record<(typeof EVENT_GROUP_SWITCH_VARIABLES)[number], string>>, run: () => void): void {
  const saved = EVENT_GROUP_SWITCH_VARIABLES.map((name) => [name, process.env[name]] as const);
  try {
    for (const name of EVENT_GROUP_SWITCH_VARIABLES) delete process.env[name];
    for (const [name, value] of Object.entries(values)) process.env[name] = value;
    run();
  } finally {
    for (const [name, value] of saved) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}

test('event group detectors: all four are off when no variable is set', () => {
  withEventGroupSwitches({}, () => {
    assert.deepStrictEqual(getEventGroupDetectorInstants(), { activity: null, programmeTitle: null, seriesSameAccount: null, seriesCrossAccount: null });
    assert.strictEqual(isAnyEventGroupDetectorOn(), false);
  });
});

test('event group detectors: an empty or invalid value is off, a valid instant is on from that instant', () => {
  withEventGroupSwitches(
    {
      EVENT_GROUP_DETECTOR_ACTIVITY: '',
      EVENT_GROUP_DETECTOR_PROGRAMME_TITLE: 'true',
      EVENT_GROUP_DETECTOR_SERIES_SAME_ACCOUNT: '2026-12-30',
      EVENT_GROUP_DETECTOR_SERIES_CROSS_ACCOUNT: '2026-12-30T08:00:00Z',
    },
    () => {
      const instants = getEventGroupDetectorInstants();
      assert.strictEqual(instants.activity, null);
      assert.strictEqual(instants.programmeTitle, null);
      assert.strictEqual(instants.seriesSameAccount, null);
      assert.strictEqual(instants.seriesCrossAccount?.toISOString(), '2026-12-30T08:00:00.000Z');
      assert.strictEqual(isAnyEventGroupDetectorOn(), true);
    },
  );
});

test('event group detectors: each switch is read from its own variable', () => {
  for (const name of EVENT_GROUP_SWITCH_VARIABLES) {
    withEventGroupSwitches({ [name]: '2026-12-30T08:00:00Z' }, () => {
      const on = Object.values(getEventGroupDetectorInstants()).filter((instant) => instant !== null);
      assert.strictEqual(on.length, 1, name);
    });
  }
});
