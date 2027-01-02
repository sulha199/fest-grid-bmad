import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  parse,
  Kind,
  type DocumentNode,
  type OperationDefinitionNode,
  type SelectionSetNode,
} from 'graphql';

// Story 3.7c AC1 — event list/grid surfaces must never request a profile image.
// The four list-view operations that feed EventListView/masonry + standard cards.
const LIST_VIEW_QUERY_NAMES = [
  'getEvents',
  'getEventsForCalendar',
  'getEventsForMyCalendar',
  'getArchivedEvents',
] as const;

const queriesSource = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'queries.graphql'),
  'utf-8'
);

// The only field paths `profileImageUrl` can be nested under in an event query is
// `sourceSocialMediaAccountProfile` (see `mapper.ts`'s getEventBySlug detail mapping).
// Guard both so a future editor can't sneak the profile image onto a card.
const FORBIDDEN_FIELD_NAMES = ['sourceSocialMediaAccountProfile', 'profileImageUrl'];

/** Recursively collect every field name selected by an operation's selection set. */
function collectSelectedFieldNames(selectionSet: SelectionSetNode, names: string[] = []): string[] {
  for (const selection of selectionSet.selections) {
    if (selection.kind === Kind.FIELD) {
      names.push(selection.name.value);
      if (selection.selectionSet) {
        collectSelectedFieldNames(selection.selectionSet, names);
      }
    } else if (selection.kind === Kind.INLINE_FRAGMENT) {
      collectSelectedFieldNames(selection.selectionSet, names);
    }
    // Fragment spreads are not used in queries.graphql; if one is introduced a
    // name-collection miss is acceptable for this guard's purpose.
  }
  return names;
}

function operationDefinitions(documentNode: DocumentNode): OperationDefinitionNode[] {
  return documentNode.definitions.filter(
    (definition): definition is OperationDefinitionNode =>
      definition.kind === Kind.OPERATION_DEFINITION
  );
}

function findOperation(documentNode: DocumentNode, name: string): OperationDefinitionNode | undefined {
  return operationDefinitions(documentNode).find((definition) => definition.name?.value === name);
}

describe('Event list/grid queries never select a source account profile image (Story 3.7c AC1)', () => {
  const documentNode = parse(queriesSource);

  it.each(LIST_VIEW_QUERY_NAMES)(
    'includes the %s list-view operation in queries.graphql',
    (queryName) => {
      expect(findOperation(documentNode, queryName)).toBeDefined();
    }
  );

  it.each(LIST_VIEW_QUERY_NAMES)(
    '%s never selects sourceSocialMediaAccountProfile or profileImageUrl',
    (queryName) => {
      const operation = findOperation(documentNode, queryName);
      expect(operation).toBeDefined();

      const names = collectSelectedFieldNames(operation!.selectionSet);
      for (const forbidden of FORBIDDEN_FIELD_NAMES) {
        expect(names).not.toContain(forbidden);
      }
    }
  );

  // Deliberately excludes `getEventBySlug` — it is the event-detail query (Story 3.7d's
  // page), not a list/grid surface, and legitimately selects profileImageUrl for the
  // account-attribution avatar there. If it ever stops doing so, this guard is unaffected.
});

// Story 12.4 part B (B-AC1): the event page reads event links as opaque descriptors only. The document selects
// exactly `id`, `label` and `host` under `links` and never `url`, so the destination cannot reach the page.
describe('getEventBySlug selects event links as descriptors, never the destination (Story 12.4 B-AC1)', () => {
  const operation = findOperation(parse(queriesSource), 'getEventBySlug');

  function findField(selectionSet: SelectionSetNode, name: string) {
    return selectionSet.selections.find(
      (selection) => selection.kind === Kind.FIELD && selection.name.value === name
    );
  }

  it('selects links with exactly id, label and host', () => {
    expect(operation).toBeDefined();
    const eventBySlug = findField(operation!.selectionSet, 'eventBySlug');
    expect(eventBySlug?.kind === Kind.FIELD && eventBySlug.selectionSet).toBeTruthy();
    const links = findField((eventBySlug as { selectionSet: SelectionSetNode }).selectionSet, 'links');
    expect(links?.kind === Kind.FIELD && links.selectionSet).toBeTruthy();
    const names = (links as { selectionSet: SelectionSetNode }).selectionSet.selections.map(
      (selection) => (selection.kind === Kind.FIELD ? selection.name.value : selection.kind)
    );
    expect(names).toEqual(['id', 'label', 'host']);
  });

  it('selects no field named url anywhere under eventBySlug', () => {
    expect(collectSelectedFieldNames(operation!.selectionSet)).not.toContain('url');
  });
});

// Story 11.13 (AC 20): every list and detail document requests the derived display fields of a schedule;
// only the detail document requests the highlight, and `highlightItems` never appears in a list document (AC 17).
describe('Event documents request the display fields (Story 11.13 AC 20)', () => {
  const documentNode = parse(queriesSource);
  const SCHEDULE_FIELDS = ['stage', 'isDisplay', 'displayStartDate', 'displayEndDate', 'displayIsDummy'];

  function scheduleFieldNames(operationName: string): string[] {
    const operation = findOperation(documentNode, operationName)!;
    const out: string[] = [];
    const visit = (set: SelectionSetNode, inSchedules: boolean) => {
      for (const sel of set.selections) {
        if (sel.kind !== Kind.FIELD) continue;
        if (inSchedules) out.push(sel.name.value);
        if (sel.selectionSet) visit(sel.selectionSet, inSchedules || sel.name.value === 'schedules');
      }
    };
    visit(operation.selectionSet, false);
    return out;
  }

  it.each([...LIST_VIEW_QUERY_NAMES, 'getEventBySlug'])('%s selects the five display fields on schedules', (name) => {
    const names = scheduleFieldNames(name);
    for (const field of SCHEDULE_FIELDS) expect(names).toContain(field);
  });

  // Story 11.33 part B: the web documents select the precision (no API change); the ICS export needs it to leave a month row out.
  it.each([...LIST_VIEW_QUERY_NAMES, 'getEventBySlug', 'getEventForIcsExport'])('%s selects datePrecision on schedules (Story 11.33 part B)', (name) => {
    expect(scheduleFieldNames(name)).toContain('datePrecision');
  });

  // Owner decision 2026-12-20 (neobrutalist grid card, takes over the card text of Story 11.14): the two documents that feed the
  // grid card request the stored `highlight` column (cheap: a physical column, no batched read). The detail list
  // (`highlightItems`, `highlightEntries`) is still never requested by a list document (AC 17), and the calendar documents,
  // whose cards show no highlight, still do not request `highlight`.
  const CARD_QUERY_NAMES = ['getEvents', 'getArchivedEvents'] as const;

  it.each(LIST_VIEW_QUERY_NAMES)('%s does not request highlightItems or highlightEntries', (name) => {
    const names = collectSelectedFieldNames(findOperation(documentNode, name)!.selectionSet);
    expect(names).not.toContain('highlightItems');
    expect(names).not.toContain('highlightEntries');
  });

  it.each(CARD_QUERY_NAMES)('%s requests the stored card highlight', (name) => {
    const names = collectSelectedFieldNames(findOperation(documentNode, name)!.selectionSet);
    expect(names).toContain('highlight');
  });

  it.each(LIST_VIEW_QUERY_NAMES.filter((n) => !(CARD_QUERY_NAMES as readonly string[]).includes(n)))(
    '%s (a calendar document) does not request highlight',
    (name) => {
      const names = collectSelectedFieldNames(findOperation(documentNode, name)!.selectionSet);
      expect(names).not.toContain('highlight');
    },
  );

  it('getEventBySlug requests highlight, highlightItems and highlightEntries (Story 11.25, decision HA)', () => {
    const names = collectSelectedFieldNames(findOperation(documentNode, 'getEventBySlug')!.selectionSet);
    expect(names).toContain('highlight');
    expect(names).toContain('highlightItems');
    expect(names).toContain('highlightEntries');
  });
});
