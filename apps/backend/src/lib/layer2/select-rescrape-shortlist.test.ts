import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyStoredPost, type Layer2EventFacts, type Layer2PostRow, type Layer2SourceSet } from './select-layer2-posts.js';
import { selectRescrapeShortlist } from './select-rescrape-shortlist.js';

// Made-up fixtures: hosts are fictional.
const NOW = new Date('2031-01-01T00:00:00.000Z');
const FUTURE = 'https://img.example.invalid/a.jpg?oe=ffffffff';
const EXPIRED = 'https://img.example.invalid/a.jpg?oe=1';
const stored = (over: Record<string, unknown> = {}) => ({ content: null, imageUrl: null, durableImageUrl: null, additionalImageUrls: null, imageUrlExpiresAt: null, ...over });

test('classification: caption, empty caption, re-hosted copy, live link, expired link, slides beyond the cap', () => {
  assert.equal(classifyStoredPost(stored({ content: 'x' }), NOW, 3).kind, 'caption');
  assert.equal(classifyStoredPost(stored({ content: '   ' }), NOW, 3).kind, 'none', 'an empty caption is no caption');
  assert.equal(classifyStoredPost(stored({ durableImageUrl: 'https://cdn.example.invalid/full.jpg', imageUrl: EXPIRED }), NOW, 3).kind, 'image-only');
  assert.equal(classifyStoredPost(stored({ imageUrl: FUTURE }), NOW, 3).kind, 'image-only');
  assert.equal(classifyStoredPost(stored({ imageUrl: EXPIRED }), NOW, 3).kind, 'none');
  assert.equal(classifyStoredPost(stored({ imageUrl: FUTURE, additionalImageUrls: [EXPIRED] }), NOW, 3).kind, 'none', 'an expired slide means the links need a refresh');
  assert.equal(classifyStoredPost(stored({ imageUrl: FUTURE, additionalImageUrls: ['a', 'b', 'c', 'd', 'e'].map((n) => `${FUTURE}&n=${n}`) }), NOW, 3).slidesBeyondCap, 2);
  assert.equal(classifyStoredPost(stored(), NOW, 3).hasImageCandidate, false);
});

const post = (postId: string, kind: Layer2PostRow['kind']): Layer2PostRow => ({
  postId, platform: 'instagram', postUrl: 'https://example.invalid/p', publishedAt: NOW.toISOString(), ownerUsername: 'someone', curator: true,
  hasCaption: kind === 'caption', hasImageCandidate: kind === 'image-only', slidesBeyondCap: 0, kind,
});
const facts = (over: Partial<Layer2EventFacts> = {}): Layer2EventFacts => ({ postIds: ['p1'], lastDate: '2031-03-01', hasPerformers: false, hasTicketPrice: false, ...over });
const set = (eventFacts: Record<string, Layer2EventFacts>, postRows: Layer2PostRow[]): Layer2SourceSet => ({
  eventsScanned: Object.keys(eventFacts).length,
  events: new Map(Object.entries(eventFacts)),
  posts: new Map(postRows.map((row) => [row.postId, row])),
});

test('the shortlist holds exactly the posts that meet every condition', () => {
  const posts = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'].map((id) => post(id, 'none'));
  const result = selectRescrapeShortlist(
    set(
      {
        e1: facts({ postIds: ['p1'] }), // qualifies
        e2: facts({ postIds: ['p2'], lastDate: '2031-01-30' }), // ends in 29 days: no
        e3: facts({ postIds: ['p3'], lastDate: '2031-01-31' }), // ends in exactly 30 days: yes
        e4: facts({ postIds: ['p4'], hasPerformers: true }),
        e5: facts({ postIds: ['p5'], hasTicketPrice: true }),
        e6: facts({ postIds: ['p6', 'p7'] }), // another source post
        e7: facts({ postIds: ['p8'], lastDate: null }),
        e8: facts({ postIds: ['gone'] }), // post row missing
        e9: facts({ postIds: [] }),
        e10: facts({ postIds: ['p1'] }), // the same post feeds two events: listed once
      },
      posts,
    ),
    NOW,
  );
  assert.deepEqual(result, ['p1', 'p3']);
});

test('a post with a caption or a readable image is never shortlisted', () => {
  const result = selectRescrapeShortlist(set({ e1: facts({ postIds: ['c'] }), e2: facts({ postIds: ['i'] }) }, [post('c', 'caption'), post('i', 'image-only')]), NOW);
  assert.deepEqual(result, []);
});
