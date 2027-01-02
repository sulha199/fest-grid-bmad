import { describe, it, expect } from 'vitest'
import config from '../../tailwind.config'

// WCAG 2.2.2 (Story 16.11 review): movement that starts by itself and lasts more than 5 seconds needs a way to pause. The bell stops by itself.
describe('bell-ring animation', () => {
  it('runs a few times and stops: a finite count, at most 5 seconds in all', () => {
    const value = String((config.theme?.extend?.animation as Record<string, string>)['bell-ring'])
    expect(value).not.toMatch(/infinite/)
    const duration = Number(/([\d.]+)s/.exec(value)?.[1])
    const count = Number(/\s(\d+)$/.exec(value)?.[1])
    expect(duration).toBeGreaterThan(0)
    expect(count).toBeGreaterThanOrEqual(1)
    expect(duration * count).toBeLessThanOrEqual(5)
  })
})
