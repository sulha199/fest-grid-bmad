/**
 * Test fixture: the visible words of the event page body (Story 11.25) in English. The components carry no English fallback any more
 * (review patch, i18n rule), so every test that renders `EventDetailView` spreads these into its labels.
 */
export const bodyTestLabels = {
  highlightsHeading: 'Highlights',
  aboutHeading: 'About this event',
  informationHeading: 'Information and files',
  scheduleHeading: 'Schedule and stages',
  sourcesHeading: 'Sources',
  sourcesCountLabel: (count: number) => `${count} ${count === 1 ? 'post' : 'posts'}`,
  viewPosterButton: 'View poster',
  hidePosterButton: 'Hide poster',
  followShortLabel: 'Follow',
  followingShortLabel: 'Following',
  scheduleStatusNow: 'Now',
  scheduleStatusUpcoming: 'Upcoming',
  scheduleStatusEnded: 'Ended',
  linkOpensNewTabLabel: 'opens in a new tab',
  linkFallbackLabel: 'Event link',
  scheduleRemindLabel: 'Remind me',
  embedLoadingLabel: 'Loading embedded post',
};
