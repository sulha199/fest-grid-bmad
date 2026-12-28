import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { parse, print, Kind, type FieldNode, type OperationDefinitionNode } from 'graphql'

// Story 15.7 AC 1: the Discovery list document selects the same item fields as `getEvents` (no drift).
const here = dirname(fileURLToPath(import.meta.url))
const read = (path: string) => readFileSync(join(here, path), 'utf-8')

function operation(source: string, name: string): OperationDefinitionNode {
  const op = parse(source).definitions.find(
    (d): d is OperationDefinitionNode => d.kind === Kind.OPERATION_DEFINITION && d.name?.value === name,
  )
  if (!op) throw new Error(`operation ${name} not found`)
  return op
}

function topField(op: OperationDefinitionNode): FieldNode {
  return op.selectionSet.selections[0] as FieldNode
}

function field(parent: FieldNode, name: string): FieldNode {
  const found = parent.selectionSet!.selections.find((s): s is FieldNode => s.kind === Kind.FIELD && s.name.value === name)
  if (!found) throw new Error(`field ${name} not found`)
  return found
}

describe('getDiscovery document (Story 15.7 AC 1)', () => {
  const discovery = topField(operation(read('get-discovery.graphql'), 'getDiscovery'))
  const events = topField(operation(read('../events/queries.graphql'), 'getEvents'))

  it('aliases the field as `events`, so pages have the shape the favorite updates patch', () => {
    expect(discovery.alias?.value).toBe('events')
    expect(discovery.name.value).toBe('discovery')
  })

  it('selects exactly the item fields of getEvents', () => {
    expect(print(field(discovery, 'items'))).toBe(print(field(events, 'items')))
  })

  it('adds hasMore, totalCount and the discovery info fields', () => {
    const names = discovery.selectionSet!.selections.map((s) => (s as FieldNode).name.value)
    expect(names).toEqual(expect.arrayContaining(['items', 'hasMore', 'totalCount', 'discovery']))
    const info = field(discovery, 'discovery').selectionSet!.selections.map((s) => (s as FieldNode).name.value)
    expect(info).toEqual(['ids', 'generatedAt', 'stale', 'source'])
  })
})

describe('refreshDiscoveryBucket document (Story 15.7 AC 1)', () => {
  const refresh = topField(operation(read('refresh-discovery-bucket.graphql'), 'refreshDiscoveryBucket'))

  it('asks for the three lists under their aliases', () => {
    const buckets = refresh.selectionSet!.selections as FieldNode[]
    expect(buckets.map((b) => b.alias?.value)).toEqual(['anytime', 'today', 'next7'])
  })
})
