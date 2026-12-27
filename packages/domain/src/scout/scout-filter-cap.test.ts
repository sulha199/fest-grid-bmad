import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateScoutFilterCap, ScoutFilterCapReachedError } from './scout-filter-cap.js';

describe('evaluateScoutFilterCap (Story 16.4, AC 6)', () => {
  it('allows below the cap', () => {
    assert.deepEqual(evaluateScoutFilterCap({ isModerator: false, activeCount: 0, cap: 1 }), { allowed: true });
    assert.deepEqual(evaluateScoutFilterCap({ isModerator: false, activeCount: 2, cap: 3 }), { allowed: true });
  });

  it('refuses at the cap and above it', () => {
    assert.deepEqual(evaluateScoutFilterCap({ isModerator: false, activeCount: 3, cap: 3 }), { allowed: false, activeCount: 3, cap: 3 });
    // A count above a lowered cap is refused for a new filter; nothing else is decided here.
    assert.deepEqual(evaluateScoutFilterCap({ isModerator: false, activeCount: 5, cap: 3 }), { allowed: false, activeCount: 5, cap: 3 });
  });

  it('refuses everything under a zero cap', () => {
    assert.deepEqual(evaluateScoutFilterCap({ isModerator: false, activeCount: 0, cap: 0 }), { allowed: false, activeCount: 0, cap: 0 });
  });

  it('never refuses a moderator', () => {
    assert.deepEqual(evaluateScoutFilterCap({ isModerator: true, activeCount: 99, cap: 1 }), { allowed: true });
    assert.deepEqual(evaluateScoutFilterCap({ isModerator: true, activeCount: 0, cap: 0 }), { allowed: true });
  });

  it('refuses when the cap is NaN (fail closed)', () => {
    const decision = evaluateScoutFilterCap({ isModerator: false, activeCount: 0, cap: NaN });
    assert.equal(decision.allowed, false);
  });
});

describe('ScoutFilterCapReachedError', () => {
  it('is an Error with a name, the numbers and a message that holds the cap only', () => {
    const error = new ScoutFilterCapReachedError(3, 3);
    assert.ok(error instanceof Error);
    assert.equal(error.name, 'ScoutFilterCapReachedError');
    assert.equal(error.activeCount, 3);
    assert.equal(error.cap, 3);
    assert.equal(error.message, 'Scout filter limit of 3 reached');
  });
});
