import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse, Kind, type OperationDefinitionNode, type FragmentDefinitionNode, type SelectionSetNode } from 'graphql';

// Story 16.8 (contracts 8.1): pins the operation names, the shared fragment and that deleteScoutFilter returns interestChange.
const document = parse(readFileSync(join(__dirname, 'scout-filters.graphql'), 'utf-8'));
const operations = document.definitions.filter((d): d is OperationDefinitionNode => d.kind === Kind.OPERATION_DEFINITION);
const fragments = document.definitions.filter((d): d is FragmentDefinitionNode => d.kind === Kind.FRAGMENT_DEFINITION);

const topFields = (set: SelectionSetNode) => set.selections.flatMap((s) => (s.kind === Kind.FIELD ? [s.name.value] : []));
const operation = (name: string) => operations.find((o) => o.name?.value === name)!;

describe('scout-filters.graphql', () => {
  it('holds exactly the four documents of Story 16.8 and the bell of Story 16.11', () => {
    expect(operations.map((o) => o.name?.value).sort()).toEqual(['createScoutFilter', 'deleteScoutFilter', 'getMyScoutFilters', 'setScoutFilterNotification', 'updateScoutFilter']);
  });

  it('has one fragment with every ScoutFilter field except deletedAt', () => {
    expect(fragments).toHaveLength(1);
    expect(fragments[0].name.value).toBe('ScoutFilterFields');
    const fields = topFields(fragments[0].selectionSet);
    expect(fields).toEqual(['id', 'position', 'types', 'categories', 'keyword', 'time', 'location', 'notificationRequested', 'createdAt', 'updatedAt']);
    expect(fields).not.toContain('deletedAt');
  });

  it('deleteScoutFilter returns the filter and interestChange', () => {
    const root = operation('deleteScoutFilter').selectionSet.selections[0];
    expect(root.kind).toBe(Kind.FIELD);
    if (root.kind !== Kind.FIELD || !root.selectionSet) throw new Error('no selection');
    expect(topFields(root.selectionSet).sort()).toEqual(['filter', 'interestChange']);
  });

  it('setScoutFilterNotification takes id and requested only and returns the filter and interestChange', () => {
    const op = operation('setScoutFilterNotification');
    expect(op.variableDefinitions?.map((v) => v.variable.name.value).sort()).toEqual(['id', 'requested']);
    const root = op.selectionSet.selections[0];
    if (root.kind !== Kind.FIELD || !root.selectionSet) throw new Error('no selection');
    expect(root.name.value).toBe('setScoutFilterNotification');
    expect(topFields(root.selectionSet).sort()).toEqual(['filter', 'interestChange']);
  });

  it('every operation uses the fragment and the list also asks for the limit', () => {
    const source = readFileSync(join(__dirname, 'scout-filters.graphql'), 'utf-8');
    expect(source.match(/\.\.\.ScoutFilterFields/g)).toHaveLength(5);
    expect(source).toMatch(/limit/);
  });
});
