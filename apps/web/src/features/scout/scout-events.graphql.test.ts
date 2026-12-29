import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { parse, print, Kind, type FieldNode, type OperationDefinitionNode } from 'graphql'

// Story 16.9 AC 5 (contracts 8.1): the Scout card read selects the item fields of `getEvents`; neither Scout document has `$offset` or `totalCount`.
const here = dirname(fileURLToPath(import.meta.url))
const read = (path: string) => readFileSync(join(here, path), 'utf-8')

function operation(source: string, name: string): OperationDefinitionNode {
  const op = parse(source).definitions.find((d): d is OperationDefinitionNode => d.kind === Kind.OPERATION_DEFINITION && d.name?.value === name)
  if (!op) throw new Error(`operation ${name} not found`)
  return op
}
const topField = (op: OperationDefinitionNode) => op.selectionSet.selections[0] as FieldNode
function field(parent: FieldNode, name: string): FieldNode {
  const found = parent.selectionSet!.selections.find((s): s is FieldNode => s.kind === Kind.FIELD && s.name.value === name)
  if (!found) throw new Error(`field ${name} not found`)
  return found
}
const names = (parent: FieldNode) => parent.selectionSet!.selections.map((s) => (s as FieldNode).name.value)

const scoutSource = read('scout-events.graphql')
const idsOp = operation(scoutSource, 'getScoutEventIds')
const cardsOp = operation(scoutSource, 'getScoutEvents')
const eventsOp = operation(read('../events/queries.graphql'), 'getEvents')

describe('Scout list documents (Story 16.9 AC 5)', () => {
  it('getScoutEvents selects exactly the item fields of getEvents', () => {
    expect(print(field(topField(cardsOp), 'items'))).toBe(print(field(topField(eventsOp), 'items')))
  })

  it('getScoutEvents adds hasMore and catalogueVersion', () => {
    expect(names(topField(cardsOp))).toEqual(['items', 'hasMore', 'catalogueVersion'])
  })

  it('getScoutEventIds selects only the ids, hasMore and catalogueVersion', () => {
    const events = topField(idsOp)
    expect(names(events)).toEqual(['items', 'hasMore', 'catalogueVersion'])
    expect(names(field(events, 'items'))).toEqual(['id'])
  })

  it('neither document declares $offset or selects totalCount', () => {
    for (const op of [idsOp, cardsOp]) {
      expect((op.variableDefinitions ?? []).map((v) => v.variable.name.value)).toEqual(['limit', 'query', 'timezone'])
      expect(topField(op).arguments?.map((a) => a.name.value)).toEqual(['limit', 'query', 'timezone'])
      expect(print(op)).not.toMatch(/offset|totalCount/)
    }
  })
})
