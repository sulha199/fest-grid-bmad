import { describe, expect, it } from 'vitest';
import { History, ListChecks, Radar, Rss } from 'lucide-react';
import { legalMenuEntries, profileMenuEntries } from './profile-menu-entries';
import { navEntries } from './nav-entries';

describe('profileMenuEntries: Jobs (Story 10.4)', () => {
  it('has a Jobs entry right after Account Settings, for every signed-in user, with the ListChecks icon', () => {
    const ids = profileMenuEntries.map((e) => e.id);
    expect(ids.indexOf('jobs')).toBe(ids.indexOf('account-settings') + 1);
    const jobs = profileMenuEntries.find((e) => e.id === 'jobs');
    expect(jobs).toMatchObject({ labelKey: 'jobs', href: '/jobs', icon: ListChecks });
    expect(jobs?.requiresModerator).toBeUndefined();
    expect(jobs?.requiresApiKey).toBeUndefined();
  });

  it('adds nothing to the main navigation (the entry lives in the profile menu only)', () => {
    expect(navEntries.some((e) => 'href' in e && String(e.href).includes('/jobs'))).toBe(false);
  });
});

describe('profileMenuEntries: AI filters (Story 11.28)', () => {
  it('keeps the AI filters entry pointing at the settings page (the page shows the coming-soon note; the entry is not removed)', () => {
    expect(profileMenuEntries.find((e) => e.id === 'ai-filters')).toMatchObject({ labelKey: 'aiFilters', href: '/settings/ai-filters' });
  });
});

describe('profileMenuEntries: viewed history (Story 15.3)', () => {
  it('has a History entry for every signed-in user, pointing at /history, with no moderator or API key gate', () => {
    const entry = profileMenuEntries.find((e) => e.id === 'history');
    expect(entry).toMatchObject({ labelKey: 'history', href: '/history', icon: History });
    expect(entry?.requiresModerator).toBeUndefined();
    expect(entry?.requiresApiKey).toBeUndefined();
  });

  it('adds nothing to the main navigation', () => {
    expect(navEntries.some((e) => 'href' in e && String(e.href).includes('/history'))).toBe(false);
  });
});

describe('profileMenuEntries: privacy settings (Story 15.3, AC 11 and 13)', () => {
  it('has the entry right after AI filters, for every signed-in user, pointing at /settings/privacy', () => {
    const ids = profileMenuEntries.map((e) => e.id);
    expect(ids.indexOf('privacy-settings')).toBe(ids.indexOf('ai-filters') + 1);
    const entry = profileMenuEntries.find((e) => e.id === 'privacy-settings');
    expect(entry).toMatchObject({ labelKey: 'privacySettings', href: '/settings/privacy' });
    expect(entry?.requiresModerator).toBeUndefined();
    expect(entry?.requiresApiKey).toBeUndefined();
  });

  it('is not the legal Privacy Policy entry', () => {
    expect(legalMenuEntries.find((e) => e.id === 'privacy')).toMatchObject({ href: '/privacy' });
  });
});

describe('navEntries and the Feed (Story 16.12)', () => {
  it('holds Discover, Scout, Favorites and Calendar in that order, and no /feed', () => {
    expect(navEntries.map((e) => e.href)).toEqual(['/', '/scout', '/favorites', '/my-calendar']);
    expect(navEntries[1]).toMatchObject({ labelKey: 'scout', icon: Radar });
    expect(navEntries.some((e) => e.href.startsWith('/feed'))).toBe(false);
  });

  it('has a moderator-only Feed entry right before Moderator Items, with the moderator mark', () => {
    const ids = profileMenuEntries.map((e) => e.id);
    expect(ids.indexOf('feed')).toBe(ids.indexOf('moderator-items') - 1);
    expect(profileMenuEntries.find((e) => e.id === 'feed')).toMatchObject({
      labelKey: 'feed',
      href: '/feed',
      icon: Rss,
      requiresModerator: true,
      markLabelKey: 'moderatorMark',
    });
  });

  it('keeps every /feed entry of the profile menu moderator-only', () => {
    for (const entry of profileMenuEntries.filter((e) => e.href === '/feed')) {
      expect(entry.requiresModerator).toBe(true);
    }
  });
});
