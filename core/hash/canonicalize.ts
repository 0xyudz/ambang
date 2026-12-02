/**
 * One specified serialization, so a hash computed here can be recomputed
 * anywhere.
 *
 * `JSON.stringify` is not usable for this. It preserves insertion order, so two
 * objects with the same pairs hash differently; it silently drops `undefined`
 * fields, so a missing value and an absent key hash the same; it turns `NaN`
 * and `Infinity` into `null`; and it renders numbers in whatever notation the
 * engine prefers. Every one of those is a way for a judge's machine to compute
 * a different hash from identical data, which would make the whole
 * "verify it yourself" claim hollow.
 *
 * So the rules are explicit and this file is the only implementation:
 *
 *   null      -> null
 *   boolean   -> true / false
 *   number    -> plain decimal, no exponent, no trailing zeros
 *   string    -> JSON escaping, otherwise verbatim
 *   array     -> order preserved
 *   object    -> keys sorted by UTF-16 code unit, at every level
 *   anything  -> throw, naming the type
 *
 * No whitespace appears anywhere in the output.
 */
import { formatCanonicalNumber } from "./canonical-number.js";

/**
 * Serializes `value` to its canonical text form.
 *
 * Two calls on equal inputs produce byte-identical strings. Two objects with the
 * same pairs in a different order produce the same string, because key order is
 * discarded rather than respected.
 */
export function canonicalize(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number") return formatCanonicalNumber(value);
  if (typeof value === "boolean") return formatBoolean(value);
  if (Array.isArray(value)) return canonicalizeArray(value);
  if (isPlainObject(value)) return canonicalizeObject(value);

  throw new TypeError(
    `canonicalize: cannot serialize ${describeType(value)}. ` +
      "Allowed: null, boolean, number, string, array, plain object.",
  );
}

function formatBoolean(value: boolean): string {
  return value ? "true" : "false";
}

function canonicalizeArray(items: readonly unknown[]): string {
  return `[${items.map(canonicalizeArrayItem).join(",")}]`;
}

/**
 * `undefined` throws in an array as well as in an object.
 *
 * `JSON.stringify([undefined])` yields `"[null]"`, which fabricates a value that
 * was never there. An array slot that is missing is a bug in the caller, and the
 * hash should say so rather than paper over it with a null.
 */
function canonicalizeArrayItem(item: unknown, index: number): string {
  if (item === undefined) {
    throw new TypeError(
      `canonicalize: array element at index ${index} is undefined. ` +
        "Use null for an intentional absence; undefined is a missing value.",
    );
  }
  return canonicalize(item);
}

function canonicalizeObject(record: Record<string, unknown>): string {
  // Default `sort` compares UTF-16 code units, which is the ordering the
  // contract names. `localeCompare` would sort by language rules and change the
  // hash on a machine with a different locale.
  const keys = Object.keys(record).sort();
  const entries = keys.map((key) => `${JSON.stringify(key)}:${canonicalizeField(record, key)}`);
  return `{${entries.join(",")}}`;
}

function canonicalizeField(record: Record<string, unknown>, key: string): string {
  const field = record[key];
  if (field === undefined) {
    throw new TypeError(
      `canonicalize: field "${key}" is undefined. ` +
        "Use null for an intentional absence; undefined would be silently dropped and change the hash.",
    );
  }
  return canonicalize(field);
}

/**
 * A plain object is one whose prototype is `Object.prototype` or `null`.
 *
 * This is what makes `Date`, `Map`, `Set`, `Uint8Array` and class instances
 * throw instead of being serialized as `{}`. A `Date` reaching this function is
 * always a mistake: by the time a value is hashed, the decision about date
 * format has already been made and the value is an ISO string.
 */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function describeType(value: unknown): string {
  if (value === null) return "null";
  if (typeof value !== "object") return typeof value;

  const named = (value as { constructor?: { name?: string } }).constructor?.name;
  if (named !== undefined && named !== "Object") return named;

  return Object.prototype.toString.call(value).slice(8, -1);
}
