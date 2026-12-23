import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveEventActions, pickDirectionsPlace } from './resolve-event-actions.js';

const base = { hasPlace: true, canAddToCalendar: true };

test('ended: no primary, no sticky bar, favorite and share', () => {
  assert.deepEqual(resolveEventActions({ ...base, timeState: 'ENDED' }), { primary: null, icons: ['FAVORITE', 'SHARE'], stickyBar: false });
});

test('ended with no place and no calendar is the same', () => {
  assert.equal(resolveEventActions({ timeState: 'ENDED', hasPlace: false, canAddToCalendar: false }).stickyBar, false);
});

test('live with a place: directions beats add to calendar', () => {
  assert.deepEqual(resolveEventActions({ ...base, timeState: 'LIVE' }), { primary: 'DIRECTIONS', icons: ['FAVORITE', 'CALENDAR', 'SHARE'], stickyBar: true });
});

test('starts soon with a place: directions', () => {
  assert.equal(resolveEventActions({ ...base, timeState: 'STARTS_SOON' }).primary, 'DIRECTIONS');
});

test('directions without calendar handler drops the calendar icon', () => {
  assert.deepEqual(resolveEventActions({ timeState: 'LIVE', hasPlace: true, canAddToCalendar: false }).icons, ['FAVORITE', 'SHARE']);
});

test('live without a place falls to add to calendar', () => {
  assert.deepEqual(resolveEventActions({ timeState: 'LIVE', hasPlace: false, canAddToCalendar: true }), { primary: 'ADD_TO_CALENDAR', icons: ['FAVORITE', 'SHARE'], stickyBar: true });
});

test('upcoming with a place is add to calendar', () => {
  assert.equal(resolveEventActions({ ...base, timeState: 'UPCOMING' }).primary, 'ADD_TO_CALENDAR');
});

test('no schedule and no place: no primary, still sticky', () => {
  assert.deepEqual(resolveEventActions({ timeState: 'UPCOMING', hasPlace: false, canAddToCalendar: false }), { primary: null, icons: ['FAVORITE', 'SHARE'], stickyBar: true });
});

test('live without a place and nothing to add: no primary, still sticky', () => {
  assert.equal(resolveEventActions({ timeState: 'LIVE', hasPlace: false, canAddToCalendar: false }).primary, null);
});

test('register option: row 1 beats directions and add to calendar, with the calendar icon when there is a schedule', () => {
  assert.deepEqual(resolveEventActions({ ...base, timeState: 'LIVE', hasRegisterOption: true }), { primary: 'REGISTER', icons: ['FAVORITE', 'CALENDAR', 'SHARE'], stickyBar: true });
  assert.equal(resolveEventActions({ ...base, timeState: 'UPCOMING', hasRegisterOption: true }).primary, 'REGISTER');
});

test('register option without a schedule: no calendar icon', () => {
  assert.deepEqual(resolveEventActions({ timeState: 'UPCOMING', hasPlace: false, canAddToCalendar: false, hasRegisterOption: true }), { primary: 'REGISTER', icons: ['FAVORITE', 'SHARE'], stickyBar: true });
});

test('register option on an ended event: ended wins, no bar', () => {
  assert.deepEqual(resolveEventActions({ ...base, timeState: 'ENDED', hasRegisterOption: true }), { primary: null, icons: ['FAVORITE', 'SHARE'], stickyBar: false });
});

test('hasRegisterOption false is the same as omitted', () => {
  assert.deepEqual(resolveEventActions({ ...base, timeState: 'LIVE', hasRegisterOption: false }), resolveEventActions({ ...base, timeState: 'LIVE' }));
});

test('pickDirectionsPlace: the event own place with keywords', () => {
  assert.deepEqual(pickDirectionsPlace({ location: 'Hall A', locationKeywords: ['Hall A', 'Town'], schedules: [] }), { name: 'Hall A', keywords: ['Hall A', 'Town'] });
});

test('pickDirectionsPlace: own place without keywords', () => {
  assert.deepEqual(pickDirectionsPlace({ location: 'Hall A', schedules: [] }), { name: 'Hall A', keywords: null });
});

test('pickDirectionsPlace: falls back to a schedule place with its own keywords', () => {
  const r = pickDirectionsPlace({ location: 'Location not specified', locationKeywords: ['Ev'], schedules: [{ location: 'Zoom' }, { location: 'Park B', locationKeywords: ['Park B'] }] });
  assert.deepEqual(r, { name: 'Park B', keywords: ['Park B'] });
});

test('pickDirectionsPlace: schedule place borrows the event keywords', () => {
  const r = pickDirectionsPlace({ location: '', locationKeywords: ['Town'], schedules: [{ location: 'Park B' }] });
  assert.deepEqual(r, { name: 'Park B', keywords: ['Town'] });
});

test('pickDirectionsPlace: an empty keyword list on the schedule borrows the event keywords (review patch 5)', () => {
  const r = pickDirectionsPlace({ location: '', locationKeywords: ['Town'], schedules: [{ location: 'Park B', locationKeywords: [] }] });
  assert.deepEqual(r, { name: 'Park B', keywords: ['Town'] });
});

test('pickDirectionsPlace: schedule place with no keywords anywhere', () => {
  assert.deepEqual(pickDirectionsPlace({ schedules: [{ location: 'Park B' }] }), { name: 'Park B', keywords: null });
});

test('pickDirectionsPlace: online-only, unfilled and empty give null', () => {
  assert.equal(pickDirectionsPlace({ location: 'Zoom', schedules: [{ location: '  ' }, { location: null }, {}] }), null);
  assert.equal(pickDirectionsPlace({ location: 'Channel X', locationKeywords: ['YouTube'], schedules: [] }), null);
  assert.equal(pickDirectionsPlace({ location: null, schedules: [] }), null);
});

test('pickDirectionsPlace: a schedule place with no keywords of its own is judged by the event keywords, the same ones that build the query', () => {
  assert.equal(pickDirectionsPlace({ location: null, locationKeywords: ['YouTube'], schedules: [{ location: 'Park B' }] }), null);
  assert.deepEqual(pickDirectionsPlace({ location: null, locationKeywords: ['YouTube'], schedules: [{ location: 'Park B', locationKeywords: ['Park B'] }] }), { name: 'Park B', keywords: ['Park B'] });
});
