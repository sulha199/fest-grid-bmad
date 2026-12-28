import { describe, expect, it } from 'vitest'
import { isNearbyFilterActive } from './nearby-filter-active'

describe('isNearbyFilterActive (one predicate for the events query and the Discovery list mode)', () => {
  it.each([
    ['signed out, whatever the value', { signedIn: false, nearby: 'loc-1', hasCoordinate: true }, false],
    ['no nearby key', { signedIn: true, nearby: null, hasCoordinate: true }, false],
    ['off (everywhere)', { signedIn: true, nearby: 'off', hasCoordinate: true }, false],
    ['current with no coordinate known filters nothing', { signedIn: true, nearby: 'current', hasCoordinate: false }, false],
    ['current with a coordinate', { signedIn: true, nearby: 'current', hasCoordinate: true }, true],
    ['a saved location id', { signedIn: true, nearby: 'loc-1', hasCoordinate: false }, true],
    ['a bare ?nearby= is sent to the events query as an id, so it filters', { signedIn: true, nearby: '', hasCoordinate: false }, true],
  ] as const)('%s', (_name, input, expected) => {
    expect(isNearbyFilterActive(input)).toBe(expected)
  })
})
