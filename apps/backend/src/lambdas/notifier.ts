import type { EventBridgeEvent, Context } from 'aws-lambda';
import { runDiscoveryRebuildTick } from '../lib/discovery/daily-rebuild.js';
import * as orchestration from '../lib/notifications/send-quota-warning-emails.js';
import * as scraperProviderAlerts from '../lib/notifications/send-scraper-provider-down-alerts.js';
import { deleteExpiredEventViews } from '../lib/discovery/delete-expired-event-views.js';
import { deleteExpiredScoutFilters } from '../lib/scout/delete-expired-scout-filters.js';
import { deleteExpiredCollectionCopies } from '../lib/scraper/delete-expired-collection-copies.js';

const defaultDeps = {
  runDiscoveryRebuildTick,
  sendQuotaWarningEmails: orchestration.sendQuotaWarningEmails,
  sendScraperProviderDownAlerts: scraperProviderAlerts.sendScraperProviderDownAlerts,
  // Story 15.3 (AD-67 rule 6): the 90-day delete of the viewed-events history, whatever the server switch says. Last key (contracts 2.7).
  deleteExpiredEventViews: (args: { now: Date }) => deleteExpiredEventViews(args),
  // Story 16.6 (AD-73 rule 6): the 30-day hard delete of soft-deleted Scout filters, whatever the server switch says. Last key (contracts 7.2, 12.1).
  deleteExpiredScoutFilters: (args: { now: Date }) => deleteExpiredScoutFilters(args),
  // FIND-261227-emq, BUG-261220-zhp: the 30-day clearing of the raw copies of collected posts. Last key.
  deleteExpiredCollectionCopies: (args: { now: Date }) => deleteExpiredCollectionCopies(args),
};

export const handler = async (
  event: EventBridgeEvent<string, unknown> | any,
  context: Context | any,
  deps: Partial<typeof defaultDeps> = defaultDeps
): Promise<void> => {
  const { runDiscoveryRebuildTick: rebuildTick, sendQuotaWarningEmails, sendScraperProviderDownAlerts, deleteExpiredEventViews: deleteViews, deleteExpiredScoutFilters: deleteScoutFilters, deleteExpiredCollectionCopies: deleteCopies } = { ...defaultDeps, ...deps };
  console.log('Notifier lambda invoked', JSON.stringify({ event }));

  // Story 15.11 (AD-67 rule 5): the daily discovery rebuild tick returns before the sweeps. It never throws, so no Lambda-level retry runs it twice.
  if (event?.jobType === 'discovery-rebuild') {
    try {
      if (typeof context?.getRemainingTimeInMillis !== 'function') {
        // Without a Lambda context the build's 30 s guard sees 0 ms left and builds nothing: say why (name only).
        console.error(JSON.stringify({ event: 'discovery_rebuild_no_lambda_context' }));
      }
      await rebuildTick({ now: new Date(), getRemainingTimeInMillis: () => context?.getRemainingTimeInMillis?.() ?? 0 });
    } catch (err) {
      console.error(JSON.stringify({ event: 'discovery_rebuild_tick_failed', message: err instanceof Error ? err.name : 'error' }));
    }
    return;
  }

  // Each daily sweep call is wrapped in its own try/catch so a failure in one
  // doesn't silently swallow or prevent the other's own error handling
  // (Story 3.4q) -- previously a single outer try/catch meant a throw from
  // whichever call ran first would short-circuit the rest.
  let hadFailure = false;

  try {
    await sendQuotaWarningEmails();
  } catch (err) {
    hadFailure = true;
    console.error('Notifier Lambda: sendQuotaWarningEmails failed:', err);
  }

  try {
    await sendScraperProviderDownAlerts();
  } catch (err) {
    hadFailure = true;
    console.error('Notifier Lambda: sendScraperProviderDownAlerts failed:', err);
  }

  try {
    await deleteViews({ now: new Date() });
  } catch (err) {
    hadFailure = true;
    console.error('Notifier Lambda: deleteExpiredEventViews failed:', err);
  }

  // Story 16.6: after Story 15.3's, so a failure of any earlier one does not stop it and a failure of it stops none.
  try {
    await deleteScoutFilters({ now: new Date() });
  } catch (err) {
    hadFailure = true;
    console.error('Notifier Lambda: deleteExpiredScoutFilters failed:', err);
  }

  try {
    await deleteCopies({ now: new Date() });
  } catch (err) {
    hadFailure = true;
    console.error('Notifier Lambda: deleteExpiredCollectionCopies failed:', err);
  }

  if (hadFailure) {
    throw new Error('Notifier Lambda execution failed: one or more notification sweeps threw. See preceding logs for details.');
  }

  console.log('Notifier Lambda executed successfully.');
};
