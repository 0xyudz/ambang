# Session 4 â€” canonicalization and hashing

Read: `docs/brief/02-architecture.md` sections 6 and 7.

Create four files:

```
core/hash/canonicalize.ts
core/hash/canonical-number.ts
core/hash/digest.ts
adapters/storage/sha256.ts
tests/unit/hash/canonicalize.test.ts
tests/unit/hash/canonical-number.test.ts
```

Six files, and that is the whole session. Split the number formatter out from the start â€”
it has the most edge cases and deserves its own test file.

## The problem this solves

The result hash must be identical on my machine and on a judge's machine. Any nondeterminism
â€” key order, number formatting, whitespace â€” breaks verification. So serialization is a
specified function, not `JSON.stringify`.

## `canonicalize.ts`

```ts
export function canonicalize(value: unknown): string;
```

Rules, in order:

- `null` â†’ `null`. Never omitted, never turned into `undefined`.
- `undefined` inside an object â†’ **throw**. Silent omission would change the hash between
  two runs that differ only in a missing field.
- Numbers: reject `NaN`, `Infinity`, `-Infinity`. Reject `-0`, or normalize it to `0` â€”
  pick one and document it in a comment. No exponent notation: `1e-7` must serialize as
  `0.0000001`. No trailing zeros: `1.50` is `1.5`.
- Strings: `JSON.stringify` escaping, kept verbatim otherwise.
- Arrays: order preserved, elements canonicalized.
- Objects: keys sorted lexicographically by UTF-16 code unit, values canonicalized.
- Booleans as-is.
- No whitespace anywhere.
- Any other type (`function`, `symbol`, `bigint`, class instance, `Date`) â†’ throw with the
  type name.

`Date` must throw. If a date is needed in a hash input it is a string by then. That is
deliberate: it forces the caller to decide the format once.

Implement the number formatter yourself. `String(1e-7)` gives `"1e-7"`; that is exactly the
nondeterminism this function exists to prevent.

Keep it under 150 lines. The object-key sorting and the number formatting are separate
concerns â€” the number formatter lives in `core/hash/canonical-number.ts` and has its own
test. Do not compress the rules.

## `digest.ts`

```ts
export type Hasher = (input: string) => string;
export function digestWith(hasher: Hasher, value: unknown): string {
  return hasher(canonicalize(value));
}
```

The Node implementation is `adapters/storage/sha256.ts`:

```ts
export function sha256(input: string): string; // returns "sha256:<hex>"
```

using `node:crypto` `createHash("sha256")`.

Why it is split: `core/` must not import `node:*`, and `scripts/verify.mjs` must run the
same canonicalization a judge's machine can run. Keeping `core/hash/digest.ts` as an
interface with an injected hasher keeps `core/` pure and lets the browser use WebCrypto
later without touching the hash logic.

Do this. Do not add an eslint exception for `node:crypto` inside `core/`.

## `canonicalize.test.ts`

Test 8, plus the rules above:

- Two objects with the same pairs in different insertion order produce the same string.
- Nested objects sort at every level.
- `null` survives; `undefined` in an object throws.
- Running `canonicalize` twice on the same input gives byte-identical output.
- A `Date` throws.
- `digestWith` with a stub hasher returns `canonicalize` of the value passed through it.

Use a deterministic stub hasher in the test, not `node:crypto`. The test must not depend on
Node.

## `canonical-number.test.ts`

- `1e-7` â†’ `0.0000001`
- `1.5` â†’ `1.5`, `1.50` â†’ `1.5`
- `100` â†’ `100`, not `1e2`
- `0.1 + 0.2` serializes as whatever `String()` gives, and that is asserted explicitly so a
  future change is a visible diff
- `NaN`, `Infinity`, `-Infinity` throw
- `-0` behaves as documented
- `Number.MAX_SAFE_INTEGER` round-trips
- A value like `1234567890123` does not become exponent notation

## Finish

```bash
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards
```

Paste the full output.

Suggested commit: `session-4: deterministic canonicalization and hash interface`
