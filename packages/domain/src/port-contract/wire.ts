/*
 * The JSON form of a port call. Plain `JSON.stringify` loses values the ports use: `Infinity` (no date pair) becomes `null` and a `Date`
 * becomes a string. Both are tagged here and restored on the other side.
 */
import { PORT_METHODS, type PortName } from './ports.js';

export const WIRE_VERSION = 1;

export interface PortRequest {
  version: number;
  port: PortName;
  method: string;
  args: unknown[];
}

const TAG = '$wire';

export function encodeWire(value: unknown): string {
  return JSON.stringify(value, function (this: Record<string, unknown>, key: string, converted: unknown) {
    // `converted` is after `toJSON`; the holder still has the value itself.
    const raw = this[key];
    if (raw instanceof Date) return { [TAG]: 'date', v: Number.isNaN(raw.getTime()) ? null : raw.toISOString() };
    if (typeof raw === 'number' && !Number.isFinite(raw)) return { [TAG]: 'number', v: String(raw) };
    // Data with the tag key of its own would be read back as a tag.
    if (typeof raw === 'object' && raw !== null && TAG in raw) throw new TypeError('the key $wire is reserved by the wire form');
    if (raw instanceof Map || raw instanceof Set) throw new TypeError('a Map or a Set cannot cross the wire');
    return converted;
  });
}

export function decodeWire(text: string): unknown {
  return JSON.parse(text, (_key, value: unknown) => {
    if (typeof value !== 'object' || value === null || !(TAG in value)) return value;
    const { [TAG]: kind, v } = value as { [TAG]: unknown; v: string | null };
    if (kind === 'date') return new Date(v ?? Number.NaN);
    if (kind === 'number') return Number(v);
    throw new TypeError('unknown wire tag');
  });
}

/** True when `port` has a method called `method`. */
export function isPortMethod(port: unknown, method: unknown): boolean {
  return typeof port === 'string' && typeof method === 'string' && Object.hasOwn(PORT_METHODS, port) && Object.hasOwn(PORT_METHODS[port as PortName], method);
}

/** A batch method answers every input, or the call failed: throws on a short or long answer. */
export function assertBatchAnswered(port: PortName, method: string, args: readonly unknown[], result: unknown): void {
  if ((PORT_METHODS[port] as Record<string, boolean>)[method] !== true) return;
  const inputs = args[0];
  if (!Array.isArray(inputs) || !Array.isArray(result) || result.length !== inputs.length) {
    throw new Error(`${port}.${method} did not answer every input`);
  }
}
