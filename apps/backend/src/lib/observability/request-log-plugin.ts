/**
 * Yoga plugin: one `request` JSON line when the operation of a GraphQL request is parsed (`phase: "start"`) and one when its
 * result is ready (`phase: "end"`). Field list: docs/infrastructure/2-backend.md, "API request log lines".
 *
 * Lines carry only names of operations and root fields, timing, outcome and an error code: never variables, query text,
 * headers, bodies or error messages. Nothing is written without a Lambda request id (local dev, tests of other features).
 */
import { Kind, type DocumentNode, type OperationDefinitionNode, type SelectionSetNode } from 'graphql';
import type { Plugin } from 'graphql-yoga';
import { setRequestOperation, type OperationSummary } from './request-tracker.js';

const MAX_NAME_LENGTH = 64;
const MAX_ROOT_FIELDS = 10;
// Control characters, line separators, zero-width characters and bidirectional overrides.
const UNSAFE_CHARACTERS = /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028\u2029\ufeff\u202a-\u202e\u2066-\u2069]/g;

export function sanitizeName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  // Cut by code point, so the cap never leaves half a surrogate pair.
  return Array.from(value.replace(UNSAFE_CHARACTERS, '')).slice(0, MAX_NAME_LENGTH).join('') || null;
}

function collectRootFields(document: DocumentNode, selectionSet: SelectionSetNode): string[] {
  const fields = new Set<string>();
  const visitedFragments = new Set<string>();
  const visit = (set: SelectionSetNode): void => {
    for (const selection of set.selections) {
      if (fields.size >= MAX_ROOT_FIELDS) return;
      if (selection.kind === Kind.FIELD) {
        const name = sanitizeName(selection.name.value);
        if (name) fields.add(name);
      } else if (selection.kind === Kind.INLINE_FRAGMENT) {
        visit(selection.selectionSet);
      } else if (!visitedFragments.has(selection.name.value)) {
        visitedFragments.add(selection.name.value);
        const fragment = document.definitions.find(
          (definition) => definition.kind === Kind.FRAGMENT_DEFINITION && definition.name.value === selection.name.value
        );
        if (fragment?.kind === Kind.FRAGMENT_DEFINITION) visit(fragment.selectionSet);
      }
    }
  };
  visit(selectionSet);
  return [...fields];
}

export function summarizeOperation(document: DocumentNode | null, requestedName: unknown): OperationSummary {
  const operations = (document?.definitions ?? []).filter(
    (definition): definition is OperationDefinitionNode => definition.kind === Kind.OPERATION_DEFINITION
  );
  const operation = requestedName
    ? operations.find((candidate) => candidate.name?.value === requestedName)
    : operations.length === 1
      ? operations[0]
      : undefined;
  return {
    operationName: sanitizeName(operation?.name?.value ?? requestedName),
    operationType: operation?.operation ?? null,
    rootFields: document && operation ? collectRootFields(document, operation.selectionSet) : [],
  };
}

type ResultError = { extensions?: Record<string, unknown> };

export function classifyResult(result: unknown): { outcome: 'ok' | 'graphql_error' | 'exception'; errorCode: string | null } {
  const results = (Array.isArray(result) ? result : [result]) as Array<{ errors?: readonly ResultError[] } | undefined>;
  const errors = results.flatMap((entry) => entry?.errors ?? []);
  if (errors.length === 0) return { outcome: 'ok', errorCode: null };
  // Yoga has already masked unexpected throws here: they carry this code.
  const unexpected = errors.find(
    (error) => error.extensions?.code === 'INTERNAL_SERVER_ERROR' || error.extensions?.unexpected === true
  );
  // The code belongs to the error that decided the outcome, else to the first one.
  return {
    outcome: unexpected ? 'exception' : 'graphql_error',
    errorCode: sanitizeName((unexpected ?? errors[0]).extensions?.code),
  };
}

type ServerContext = { context?: { awsRequestId?: string } };
type RequestState = { startedAt: number; awsRequestId: string; operation: OperationSummary | null };

export function useRequestLog(): Plugin {
  const states = new WeakMap<Request, RequestState>();

  return {
    onRequestParse({ request, serverContext }) {
      const awsRequestId = (serverContext as ServerContext).context?.awsRequestId;
      if (awsRequestId) states.set(request, { startedAt: Date.now(), awsRequestId, operation: null });
    },
    onParse({ context }) {
      const { request, params } = context as unknown as { request: Request; params?: { operationName?: unknown } };
      return ({ result }) => {
        const state = states.get(request);
        if (!state || state.operation) return;
        const document = result && !(result instanceof Error) ? (result as DocumentNode) : null;
        state.operation = summarizeOperation(document, params?.operationName);
        setRequestOperation(state.operation);
        console.log(
          JSON.stringify({ log: 'request', phase: 'start', awsRequestId: state.awsRequestId, ...state.operation })
        );
      };
    },
    onResultProcess({ request, result }) {
      const state = states.get(request);
      if (!state) return;
      states.delete(request);
      const operation = state.operation ?? { operationName: null, operationType: null, rootFields: [] };
      console.log(
        JSON.stringify({
          log: 'request',
          phase: 'end',
          awsRequestId: state.awsRequestId,
          ...operation,
          durationMs: Date.now() - state.startedAt,
          ...classifyResult(result),
        })
      );
    },
  };
}
