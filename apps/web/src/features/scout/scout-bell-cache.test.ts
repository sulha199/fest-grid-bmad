import { describe, it, expect, vi, beforeEach } from 'vitest'
import { QueryClient } from '@tanstack/react-query'
import { applyBellInterestChange, followBellEntryChange } from './scout-bell-cache'

// Story 16.11, review of part B: the cache follows the answer, and never loses a cancelled refetch or reports a completed delete as failed.
const capture = vi.hoisted(() => vi.fn())
vi.mock('@festgrid/analytics', () => ({ usePostHog: () => ({ capture: vi.fn() }), capturePostHogEvent: (...args: unknown[]) => capture(...args) }))
vi.mock('@/components/providers/auth-session-provider', () => ({ useAuthSession: () => ({ session: { user: { id: 'user-1' } }, isLoading: false }) }))
const KEY = ['feature-interests']

beforeEach(() => capture.mockClear())

describe('applyBellInterestChange', () => {
  it('without a cached list it reads the list again instead of dropping the cancelled refetch', () => {
    const client = new QueryClient()
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    applyBellInterestChange(client, 'CREATED')
    expect(invalidate).toHaveBeenCalledWith({ queryKey: KEY })
    expect(client.getQueryData(KEY)).toBeUndefined()
  })

  it('with a cached list it writes the answer and does not invalidate; UNCHANGED does nothing', () => {
    const client = new QueryClient()
    client.setQueryData(KEY, { myFeatureInterests: ['other'] })
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    applyBellInterestChange(client, 'CREATED')
    expect(client.getQueryData(KEY)).toEqual({ myFeatureInterests: ['other', 'scout_filter_notification'] })
    applyBellInterestChange(client, 'REMOVED')
    expect(client.getQueryData(KEY)).toEqual({ myFeatureInterests: ['other'] })
    applyBellInterestChange(client, 'UNCHANGED')
    expect(invalidate).not.toHaveBeenCalled()
  })
})

describe('followBellEntryChange (delete and restore of a filter)', () => {
  it('an answer that cannot be read does not throw and changes nothing', async () => {
    const client = new QueryClient()
    client.setQueryData(KEY, { myFeatureInterests: ['scout_filter_notification'] })
    await expect(
      followBellEntryChange(client, () => {
        throw new TypeError('null answer')
      }),
    ).resolves.toBeUndefined()
    expect(client.getQueryData(KEY)).toEqual({ myFeatureInterests: ['scout_filter_notification'] })
  })

  it('cancels a running feature-interests fetch before it writes the answer', async () => {
    const client = new QueryClient()
    client.setQueryData(KEY, { myFeatureInterests: ['scout_filter_notification'] })
    const cancel = vi.spyOn(client, 'cancelQueries')
    await followBellEntryChange(client, () => 'REMOVED')
    expect(cancel).toHaveBeenCalledWith({ queryKey: KEY })
    expect(client.getQueryData(KEY)).toEqual({ myFeatureInterests: [] })
  })

  it('UNCHANGED neither cancels nor writes', async () => {
    const client = new QueryClient()
    const cancel = vi.spyOn(client, 'cancelQueries')
    await followBellEntryChange(client, () => 'UNCHANGED')
    expect(cancel).not.toHaveBeenCalled()
  })

  it('a session that changed during the delete writes nothing, sends no event and reads the new user\'s list again', async () => {
    const client = new QueryClient()
    client.setQueryData(KEY, { myFeatureInterests: ['scout_filter_notification'] })
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    await followBellEntryChange(client, () => 'REMOVED', () => false)
    expect(client.getQueryData(KEY)).toEqual({ myFeatureInterests: ['scout_filter_notification'] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: KEY })
    expect(capture).not.toHaveBeenCalled()
  })

  it('the same session writes and sends one event', async () => {
    const client = new QueryClient()
    client.setQueryData(KEY, { myFeatureInterests: ['scout_filter_notification'] })
    await followBellEntryChange(client, () => 'REMOVED', () => true)
    expect(client.getQueryData(KEY)).toEqual({ myFeatureInterests: [] })
    expect(capture).toHaveBeenCalledTimes(1)
  })
})
