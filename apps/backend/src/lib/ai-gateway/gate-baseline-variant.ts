/*
 * Story 11.2 (AD-61, AC 1, 2): arm A of the replay gate, "the production prompt as released", built from the request-lock fixtures at a
 * git ref and NOT from the working tree. On the branch of a story that changes the prompt (Story 11.27) the working-tree production
 * variant already carries the new text, so it cannot be the old arm. The fixtures hold the byte-exact released prompt and schema; this
 * module renders the one fixture text for a post's publish date and event cap and hashes it with the ratchet's own `fingerprintOf`.
 *
 * Library code: no gateway client, no network. `git show` runs through `execFile` with an argument array (no shell).
 */
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import type { Schema } from 'ajv';
import { extractedEventSchema } from '../../validation/extracted-event.schema.js';
import type { ExtractionPromptContext, ExtractionVariant } from '../ai-processor/extraction-variant.js';
import { prepareEvalEnv } from './extraction-eval-run.js';

/** Repository root, from this file (apps/backend/src/lib/ai-gateway), not the working directory. */
export const REPO_ROOT = resolve(__dirname, '..', '..', '..', '..', '..');

export const LOCK_FIXTURE_DIR = 'apps/backend/src/lib/ai-processor/__fixtures__/extraction-request-lock';
export const FINGERPRINTS_FILE = 'apps/backend/src/lib/ai-processor/extraction-fingerprints.ts';

/** Reads one repository file as it is at a git ref. Injected in unit tests (no git there). */
export type ReadAtRef = (ref: string, repoPath: string) => string;

const SAFE_REF = /^[A-Za-z0-9][A-Za-z0-9._/@~^-]*$/;

/** `git show <ref>:<path>`, argument array, no shell. A failure names the ref and the file and nothing else (git's own text is dropped). */
export const readFileAtGitRef: ReadAtRef = (ref, repoPath) => {
  if (!SAFE_REF.test(ref)) throw new Error(`--baseline-ref "${ref}" is not a usable git ref`);
  try {
    return execFileSync('git', ['show', `${ref}:${repoPath}`], { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    throw new Error(`cannot read ${repoPath} at git ref ${ref}`);
  }
};

const DATE_OCCURRENCE = /published on (\d{4}-\d{2}-\d{2})\./g;
const CAP_OCCURRENCE = /more than (\d+) events total/g;
const ANY_CAP_PHRASE = /more than \d+ events/g;
/** The category glossary block sits between these two anchors of the released text; arm A's check view splices a sentinel there. */
const GLOSSARY_START = 'rather than stacking every subject onto a single event entry:\n';
const GLOSSARY_END = '\n4. schedules: ';

const GLOSSARY_TOKEN = '<<GLOSSARY-TOKEN>>';

const count = (text: string, pattern: RegExp): number => [...text.matchAll(pattern)].length;

export interface FixtureTemplate {
  text: string;
  /** The publish date the fixture was rendered with. */
  date: string;
  /** The event cap the fixture was rendered with. */
  maxEvents: number;
}

/**
 * Reads the two interpolated values out of a fixture text. A fixture that holds a date or cap occurrence the renderer does not know
 * (a second one, or the date elsewhere) throws: never a silent partial replacement.
 */
export function parseFixtureTemplate(text: string, fixtureName: string): FixtureTemplate {
  const dates = [...text.matchAll(DATE_OCCURRENCE)];
  const caps = [...text.matchAll(CAP_OCCURRENCE)];
  if (dates.length !== 1) throw new Error(`${fixtureName}: expected exactly one "published on <date>." occurrence, found ${dates.length}`);
  if (caps.length !== 1) throw new Error(`${fixtureName}: expected exactly one "more than <n> events total" occurrence, found ${caps.length}`);
  if (count(text, ANY_CAP_PHRASE) !== 1) throw new Error(`${fixtureName}: holds an event-cap phrase the renderer does not know about`);
  const date = dates[0]![1]!;
  if (text.split(date).length - 1 !== 1) throw new Error(`${fixtureName}: the date ${date} occurs outside the one place the renderer knows`);
  return { text, date, maxEvents: Number(caps[0]![1]) };
}

/** The fixture text for another publish date and event cap: only the two interpolated values change. */
export function renderBaselineInstruction(template: FixtureTemplate, publishDate: string, maxEvents: number): string {
  return template.text.replace(DATE_OCCURRENCE, `published on ${publishDate}.`).replace(CAP_OCCURRENCE, `more than ${maxEvents} events total`);
}

export interface BaselineVariant {
  /** What the requests carry: the released text, glossary included, whatever the working tree's glossary says. */
  variant: ExtractionVariant;
  /** The same text with the context's glossary spliced where the released one sits, so `checkExtractionVariant` can read the glossary-before-date order. */
  checkView: ExtractionVariant;
  template: FixtureTemplate;
  /** The compact `JSON.stringify` of the released response schema (what the fingerprint hashes). */
  schemaText: string;
  ref: string;
}

/** Arm A from the lock fixtures at `ref`. `validationSchema` is the working-tree validator (the report says it is a superset when a candidate only adds enum values). */
export function buildBaselineVariant(readAtRef: ReadAtRef, ref: string, validationSchema: Schema = extractedEventSchema): BaselineVariant {
  const read = (name: string): string => readAtRef(ref, `${LOCK_FIXTURE_DIR}/${name}`);
  const template = parseFixtureTemplate(read('instruction-default.txt'), 'instruction-default.txt');
  const l2 = parseFixtureTemplate(read('instruction-L2.txt'), 'instruction-L2.txt');
  const schema: unknown = JSON.parse(read('response-schema.json'));
  const request = JSON.parse(read('request-L1.json')) as { maxOutputTokens?: unknown };
  if (typeof request.maxOutputTokens !== 'number') throw new Error('request-L1.json: maxOutputTokens must be a number');
  // The two fixtures are one prompt rendered twice: they must agree once the two values are put back (a drifted pair is not a released prompt).
  if (renderBaselineInstruction(l2, template.date, template.maxEvents) !== template.text) throw new Error('instruction-default.txt and instruction-L2.txt differ beyond the publish date and the event cap');

  const start = template.text.indexOf(GLOSSARY_START);
  const end = template.text.indexOf(GLOSSARY_END);
  if (start === -1 || end === -1 || end < start) throw new Error('arm A: the category glossary block cannot be located in the released instruction');
  const glossaryFrom = start + GLOSSARY_START.length;

  // The released text with its glossary block replaced by a token: the check view renders around it, then puts the context's glossary there.
  const spliced: FixtureTemplate = { ...template, text: template.text.slice(0, glossaryFrom) + GLOSSARY_TOKEN + template.text.slice(end) };
  const id = `baseline@${ref}`;
  const base = {
    id,
    buildResponseSchema: () => structuredClone(schema),
    validationSchema,
    maxOutputTokens: request.maxOutputTokens,
  };
  return {
    variant: { ...base, buildSystemInstruction: (context: ExtractionPromptContext) => renderBaselineInstruction(template, context.publishDate, context.maxEvents) },
    checkView: {
      ...base,
      buildSystemInstruction: (context: ExtractionPromptContext) =>
        renderBaselineInstruction(spliced, context.publishDate, context.maxEvents).replace(GLOSSARY_TOKEN, () => context.categoryGlossary),
    },
    template,
    schemaText: JSON.stringify(schema),
    ref,
  };
}

export interface MainFingerprint {
  system: string;
  schema: string;
}

/** `EXTRACTION_FINGERPRINTS.main` as written in `extraction-fingerprints.ts` (the text read at the ref, not the working tree's import). */
export function readRecordedMainFingerprint(fingerprintsSource: string): MainFingerprint {
  // Anchored at the start of a line, like the second-call reader: a comment or another key ending in `main` is not the record.
  const match = /^[ \t]*main:\s*\{\s*system:\s*'([0-9a-f]+)',\s*schema:\s*'([0-9a-f]+)'\s*\}/m.exec(fingerprintsSource);
  if (!match) throw new Error('extraction-fingerprints.ts: the recorded main fingerprint cannot be read');
  return { system: match[1]!, schema: match[2]! };
}

/** The date and cap the ratchet hashes the main call for. */
export const FINGERPRINT_PUBLISH_DATE = '2026-12-10';
export const FINGERPRINT_MAX_EVENTS = 10;

export interface BaselineProof {
  ok: boolean;
  /** `<system>+<schema>`, as the ratchet's findings print it. */
  actual: string;
  recorded: string;
}

/** Arm A must be the prompt the last gate passed: its rendered text and schema hash to the main fingerprint recorded at the same ref. */
export async function proveBaselineIsLastGate(baseline: BaselineVariant, fingerprintsSourceAtRef: string): Promise<BaselineProof> {
  prepareEvalEnv();
  const { fingerprintOf } = await import('../ai-processor/extraction-fingerprint-check.js');
  const recorded = readRecordedMainFingerprint(fingerprintsSourceAtRef);
  const system = renderBaselineInstruction(baseline.template, FINGERPRINT_PUBLISH_DATE, FINGERPRINT_MAX_EVENTS);
  const actual = fingerprintOf(system, baseline.schemaText);
  const recordedText = `${recorded.system}+${recorded.schema}`;
  return { ok: actual === recordedText, actual, recorded: recordedText };
}
