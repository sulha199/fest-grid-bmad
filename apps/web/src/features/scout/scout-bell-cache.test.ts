import { describe, it, expect, vi } from 'vitest'
import { QueryClient } from '@tanstack/react-query'
import { applyBellInterestChange, followBellEntryChange } from './scout-bell-cache'

// Story 16.11, review of part B: the cache follows the answer, and never loses a cancelled refetch or reports a completed delete as failed.
const KEY = ['feature-interests']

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
})
