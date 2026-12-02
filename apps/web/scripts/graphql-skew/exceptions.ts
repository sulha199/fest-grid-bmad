import { readFileSync } from 'node:fs';
import { SKEW_DIRECTIONS, type SkewDirection, type SkewException } from './check-skew';

const KEYS = ['name', 'direction', 'document', 'message', 'reason', 'source'] as const;

/** Validates the parsed content of the exceptions file. Throws a message that names the entry and the problem. */
export function validateExceptions(value: unknown): SkewException[] {
  if (!Array.isArray(value)) {
    throw new Error('graphql-skew-exceptions.json must hold a JSON array of entries');
  }
  return value.map((entry: unknown, index) => {
    const label = `graphql-skew-exceptions.json entry ${index + 1}`;
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new Error(`${label} must be an object`);
    }
    const record = entry as Record<string, unknown>;
    for (const key of Object.keys(record)) {
      if (!(KEYS as readonly string[]).includes(key)) {
        throw new Error(`${label} has an unknown key "${key}" (allowed: ${KEYS.join(', ')})`);
      }
    }
    for (const key of KEYS) {
      const field = record[key];
      if (typeof field !== 'string' || field.trim() === '') {
        throw new Error(`${label} needs a non-blank "${key}"${key === 'reason' || key === 'source' ? ' (an exception must say why and where from)' : ''}`);
      }
    }
    if (!(SKEW_DIRECTIONS as readonly string[]).includes(record.direction as string)) {
      throw new Error(`${label} has an unknown direction "${String(record.direction)}" (allowed: ${SKEW_DIRECTIONS.join(', ')})`);
    }
    return {
      name: record.name as string,
      direction: record.direction as SkewDirection,
      document: record.document as string,
      message: record.message as string,
      reason: record.reason as string,
      source: record.source as string,
    };
  });
}

export function loadExceptions(filePath: string): SkewException[] {
  let raw: string;
  try {
    raw = readFileSync(filePath, 'utf8');
  } catch (error) {
    throw new Error(`Cannot read the exceptions file ${filePath}: ${error instanceof Error ? error.message : String(error)}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(`The exceptions file ${filePath} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  return validateExceptions(parsed);
}
