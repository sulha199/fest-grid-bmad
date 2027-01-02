import test from 'node:test';
import * as assert from 'node:assert';
import type { GeminiEventPayload } from '@festgrid/domain';
import { decodeWire, encodeWire, PORT_METHODS, type Ports } from '@festgrid/domain/port-contract';
import { dedupPort } from './dedup.js';
import { eventGroupsPort } from './event-groups.js';
import { extractionPort } from './extraction.js';
import { answerHasShape } from './remote-answer-shape.js';

// The shape check must accept what the in-process ports really answer, after the trip over the wire. Made-up names throughout.

test('every answer of the in-process ports passes the shape check', async (t) => {
  const saved = process.env.PORTS_MODE;
  delete process.env.PORTS_MODE;
  t.after(() => {
    if (saved !== undefined) process.env.PORTS_MODE = saved;
  });
  const checked = new Set<string>();
  const check = (port: keyof Ports, method: string, result: unknown) => {
    checked.add(`${port}.${method}`);
    assert.ok(answerHasShape(port, method, decodeWire(encodeWire(result))), `${port}.${method}: ${encodeWire(result)}`);
  };

  check('extraction', 'mainRequestParts', await extractionPort.mainRequestParts({ publishDate: '2033-01-01', maxEvents: 5, categoryGlossary: 'x' }, { geminiMaxOutputTokens: 100 }));
  check('extraction', 'mainUserText', await extractionPort.mainUserText({ accountName: '', caption: '' }));
  for (const input of [
    { call: 'S', caption: 'c', eventName: 'Quokka Run', priceTexts: [], items: [] },
    { call: 'X', caption: 'c', eventNames: ['Quokka Run', 'Quokka Fair'], items: [] },
    { call: 'tier', caption: 'c', eventNames: ['Quokka Run', 'Quokka Fair'] },
  ] as const) {
    check('extraction', 'postCallRequest', await extractionPort.postCallRequest(input));
  }

  const schedules = [{ eventStartDate: '2033-06-05', location: 'Wharf Hall' }];
  const pair = {
    organizerMatch: true,
    sharedLink: false,
    nameSimilarity: 1,
    minDayDiff: Infinity,
    newEventName: 'Quokka Run',
    candidateEventName: 'Quokka Run',
    newVenues: schedules,
    candidateVenues: schedules,
    windowDays: 7,
    newCoreName: null,
    candidateCoreName: null,
    newActivityType: null,
    candidateActivityType: null,
    coreNameSimilarity: null,
  };
  check('dedup', 'decidePairs', await dedupPort.decidePairs([pair]));
  const side = { id: 'a', eventName: 'Quokka Run', coreEventName: null, activityType: null, schedules, createdAt: new Date() };
  const month = await dedupPort.decideMonthPlaceholders([{ today: { tier: 'low', score: 0 }, newSide: side, candidate: { ...side, id: 'b' }, coreNameSimilarity: null }]);
  check('dedup', 'decideMonthPlaceholders', month);
  check('dedup', 'pickMonthCandidate', await dedupPort.pickMonthCandidate([{ id: 'a', createdAt: new Date(), decision: month[0]! }]));
  check('dedup', 'decideStubRepeats', await dedupPort.decideStubRepeats([{ newIsStub: true, candidateIsStub: true, newEventName: 'Quokka Run', candidateEventName: 'Quokka Run', newSchedules: schedules, candidateSchedules: schedules }]));

  const event = (eventName: string, participationMode: 'move' | 'compete' = 'move'): GeminiEventPayload => ({
    eventName,
    participationMode,
    types: ['COMPETITION'],
    categories: ['OTHER'],
    schedules: [{ isMainSchedule: true, stage: 'event', eventStartDate: '2033-06-05', title: 'Race day', location: 'Park A', ticketPrice: 'Rp 100.000' }],
    confidenceScore: 0.9,
  });
  const merged = await dedupPort.mergePostTiers([event('Quokka Run - 5K'), event('Quokka Run - 10K', 'compete')], 'Quokka Run 5K and 10K, Rp 100.000');
  assert.ok(merged.merged, 'a case that merges');
  check('dedup', 'mergePostTiers', merged);
  check('dedup', 'mergePostTiers', await dedupPort.mergePostTiers([event('Quokka Run'), event('Wharf Fair')], null));

  check('eventGroups', 'seriesKeys', await eventGroupsPort.seriesKeys(['Quokka Run', '']));
  const facts = {
    id: 'e1',
    accountId: 'acc',
    eventName: 'Quokka Run',
    coreEventName: 'Quokka Run',
    seriesKey: 'quokka run',
    activityType: 'NONE',
    organizerName: null,
    detailLevel: 'full',
    createdAt: '2033-02-01T00:00:00Z',
    firstDate: '2033-06-10',
    lastDate: '2033-06-10',
    placeText: 'Wharf Hall',
    locationResolution: 'kw1',
    countryCode: 'ID',
  };
  const instant = new Date('2033-01-01T00:00:00Z');
  const instants = { activity: instant, programmeTitle: instant, seriesSameAccount: instant, seriesCrossAccount: instant };
  const other = { ...facts, id: 'e2', firstDate: '2033-07-10', lastDate: '2033-07-10', detectionState: null, group: null, activityGroupId: null, similarity: null };
  const created = await eventGroupsPort.planGroup(facts, [other], instants);
  assert.strictEqual(created.action, 'create');
  check('eventGroups', 'planGroup', created);
  check('eventGroups', 'planGroup', await eventGroupsPort.planGroup(facts, [], instants));
  const attached = await eventGroupsPort.planGroup(facts, [{ ...other, group: { id: 'g1', kind: 'SERIES', windowStartDate: null, windowEndDate: null } }], instants);
  assert.strictEqual(attached.action, 'attach');
  check('eventGroups', 'planGroup', attached);

  const all = Object.entries(PORT_METHODS).flatMap(([port, methods]) => Object.keys(methods).map((method) => `${port}.${method}`));
  assert.deepStrictEqual([...checked].sort(), all.sort(), 'no method is left out');
});
