import {
  buildASTSchema,
  GraphQLError,
  Kind,
  NoUnusedFragmentsRule,
  parse,
  Source,
  specifiedRules,
  validate,
  type DefinitionNode,
  type DocumentNode,
  type GraphQLSchema,
} from 'graphql';

/** One `.graphql` file: its repository-relative path and its text. */
export interface SourceFile {
  path: string;
  text: string;
}

/** What one side of the comparison holds: the API schema files and the web document files. */
export interface SourceSet {
  schemaFiles: SourceFile[];
  documentFiles: SourceFile[];
}

/** `head-documents-vs-base-schema` is direction A, `base-documents-vs-head-schema` is direction B. */
export type SkewDirection = 'head-documents-vs-base-schema' | 'base-documents-vs-head-schema';

export const SKEW_DIRECTIONS: readonly SkewDirection[] = [
  'head-documents-vs-base-schema',
  'base-documents-vs-head-schema',
];

export interface SkewException {
  name: string;
  direction: SkewDirection;
  document: string;
  /** The validator's message, exact. */
  message: string;
  reason: string;
  source: string;
}

export interface SkewFinding {
  direction: SkewDirection;
  document: string;
  line: number | null;
  message: string;
  fix: string;
}

export interface SkewResult {
  findings: SkewFinding[];
  accepted: Array<{ exception: SkewException; finding: SkewFinding }>;
  /** Exceptions that matched no finding in this run (a warning, never a failure). */
  unmatchedExceptions: SkewException[];
  counts: { headDocumentFiles: number; baseDocumentFiles: number; headSchemaFiles: number; baseSchemaFiles: number };
}

const FIX_HEAD_DOCUMENTS =
  'Fix: put the API addition in an earlier pull request and merge this web change only after that ' +
  "pull request's `deploy-infrastructure` job is green (the web goes live about 2.5 to 3 minutes before the API). " +
  'If the break is accepted, add a named entry with a reason and a source to apps/web/graphql-skew-exceptions.json.';

const FIX_BASE_DOCUMENTS =
  'Fix: stop reading the field, argument or type in a web pull request before an API pull request removes it ' +
  '(or return null from a nullable field instead of removing it). The deployed web and stale open tabs keep sending ' +
  'this document after the API deploys. If the break is accepted, add a named entry with a reason and a source to ' +
  'apps/web/graphql-skew-exceptions.json.';

/**
 * Builds a schema from SDL files the way the API does: every file joined (apps/backend/src/server.ts),
 * where graphql-yoga's merge accepts a scalar declared in more than one file (`scalar JSON` is declared
 * in events.graphql and unprocessed-payloads.graphql) but `buildASTSchema` rejects it. Only a repeated
 * `scalar` declaration is merged; any other duplicate stays an error.
 */
export function buildSchemaFromSdl(files: SourceFile[]): GraphQLSchema {
  const definitions: DefinitionNode[] = [];
  const seenScalars = new Set<string>();
  for (const file of files) {
    let document: DocumentNode;
    try {
      document = parse(new Source(file.text, file.path));
    } catch (error) {
      throw new Error(`Cannot parse schema file ${file.path}: ${error instanceof Error ? error.message : String(error)}`);
    }
    for (const definition of document.definitions) {
      if (definition.kind === Kind.SCALAR_TYPE_DEFINITION) {
        if (seenScalars.has(definition.name.value)) continue;
        seenScalars.add(definition.name.value);
      }
      definitions.push(definition);
    }
  }
  return buildASTSchema({ kind: Kind.DOCUMENT, definitions });
}

/** All web document files as one document, as codegen reads them (fragments may be used across files). */
function combineDocuments(files: SourceFile[]): DocumentNode {
  const definitions: DefinitionNode[] = [];
  for (const file of files) {
    try {
      definitions.push(...parse(new Source(file.text, file.path)).definitions);
    } catch (error) {
      throw new Error(`Cannot parse document ${file.path}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return { kind: Kind.DOCUMENT, definitions };
}

// An unused fragment is not a skew.
const RULES = specifiedRules.filter((rule) => rule !== NoUnusedFragmentsRule);

function toFinding(error: GraphQLError, direction: SkewDirection, fix: string): SkewFinding {
  return {
    direction,
    document: error.source?.name ?? '(unknown document)',
    line: error.locations?.[0]?.line ?? null,
    message: error.message,
    fix,
  };
}

function validateSide(
  schemaFiles: SourceFile[],
  documentFiles: SourceFile[],
  direction: SkewDirection,
  fix: string,
): SkewFinding[] {
  const schema = buildSchemaFromSdl(schemaFiles);
  return validate(schema, combineDocuments(documentFiles), RULES).map((error) => toFinding(error, direction, fix));
}

/**
 * (A) head documents against the base schema: the new web is live while the API deploy still runs.
 * (B) base documents against the head schema: the deployed web and stale tabs after the API deploys.
 */
export function checkSkew({
  base,
  head,
  exceptions = [],
}: {
  base: SourceSet;
  head: SourceSet;
  exceptions?: SkewException[];
}): SkewResult {
  const all = [
    ...validateSide(base.schemaFiles, head.documentFiles, 'head-documents-vs-base-schema', FIX_HEAD_DOCUMENTS),
    ...validateSide(head.schemaFiles, base.documentFiles, 'base-documents-vs-head-schema', FIX_BASE_DOCUMENTS),
  ];

  const findings: SkewFinding[] = [];
  const accepted: SkewResult['accepted'] = [];
  const matched = new Set<SkewException>();
  for (const finding of all) {
    const exception = exceptions.find(
      (candidate) =>
        candidate.direction === finding.direction &&
        candidate.document === finding.document &&
        candidate.message === finding.message,
    );
    if (exception) {
      matched.add(exception);
      accepted.push({ exception, finding });
    } else {
      findings.push(finding);
    }
  }

  return {
    findings,
    accepted,
    unmatchedExceptions: exceptions.filter((exception) => !matched.has(exception)),
    counts: {
      headDocumentFiles: head.documentFiles.length,
      baseDocumentFiles: base.documentFiles.length,
      headSchemaFiles: head.schemaFiles.length,
      baseSchemaFiles: base.schemaFiles.length,
    },
  };
}

export function formatFinding(finding: SkewFinding): string {
  const where = finding.line === null ? finding.document : `${finding.document}:${finding.line}`;
  return `  ${where} [${finding.direction}]\n    ${finding.message}\n    ${finding.fix}`;
}
