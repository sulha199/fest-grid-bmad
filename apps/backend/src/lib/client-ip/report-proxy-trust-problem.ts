import { takeAlertEmailBudget } from '../alerts/alert-email-budget-store.js';
import { reportErrorSilently } from '../notifications/send-event-notifications.js';
import type { ProxyTrustProblem } from './resolve-client-ip.js';

/**
 * The log and the alert for a request that claims to come from the web proxy but fails the check (Story 0.57, AC 5). The log is one
 * `console.error` JSON line (CloudWatch); the alert is `reportErrorSilently` (the system alert path, not the moderator path), gated by its
 * own budget key so it never spends `reportSystemError`'s. Neither contains a secret or an IP. Never throws.
 */
export const PROXY_TRUST_ALERT_KEY = 'proxy-trust-problem';
export const PROXY_TRUST_ALERT_LIMITS = { maxSends: 1, windowMinutes: 60 } as const;
const BUDGET_TRY_INTERVAL_MS = 60_000;

const loggedReasons = new Set<ProxyTrustProblem>();
let lastBudgetTryAt: number | null = null;

/** Test hook: forgets the once-per-process log and the in-process throttle. */
export function resetProxyTrustReportForTests(): void {
  loggedReasons.clear();
  lastBudgetTryAt = null;
}

export interface ProxyTrustReportDeps {
  now?: () => number;
  takeBudget?: typeof takeAlertEmailBudget;
  report?: typeof reportErrorSilently;
}

export async function reportProxyTrustProblem(problem: ProxyTrustProblem, deps: ProxyTrustReportDeps = {}): Promise<void> {
  const now = deps.now ?? Date.now;
  const takeBudget = deps.takeBudget ?? takeAlertEmailBudget;
  const report = deps.report ?? reportErrorSilently;
  try {
    if (!loggedReasons.has(problem)) {
      loggedReasons.add(problem);
      console.error(JSON.stringify({ event: 'proxy_trust_problem', reason: problem }));
    }

    // A warm Lambda tries the budget at most once a minute: each failed visitor call must not cost a database round trip.
    const at = now();
    if (lastBudgetTryAt !== null && at - lastBudgetTryAt < BUDGET_TRY_INTERVAL_MS) return;
    lastBudgetTryAt = at;

    if (!(await takeBudget(PROXY_TRUST_ALERT_KEY, PROXY_TRUST_ALERT_LIMITS))) return;
    await report(
      'proxy-trust',
      `A request claimed to come from the web proxy but failed the check (${problem}). The visitor IP falls back to the API Gateway source IP, so all browser visitors share the proxy's IP bucket until this is fixed (or the header was forged).`,
      `reason=${problem}`
    );
  } catch (error) {
    console.error('[proxy-trust] failed to report a proxy trust problem:', error instanceof Error ? error.message : 'unknown error');
  }
}
