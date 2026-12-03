/**
 * SHA-256, in plain TypeScript, so every environment computes the same digest.
 *
 * ## Why this exists
 *
 * `Hasher` is a **synchronous** `(input: string) => string`. That is a deliberate
 * design decision from session 4 and it is the right one: `digestWith` is called
 * inside pure functions, and a promise there would make `simulate`, `buildReceipt`
 * and every test that touches a hash asynchronous for no gain.
 *
 * The Node implementation lives in `adapters/storage/sha256.ts` and imports
 * `node:crypto`. The browser cannot. `crypto.subtle.digest` is the browser's
 * answer and it is asynchronous, which the synchronous `Hasher` type cannot
 * accept — and widening the type would ripple through the engine, the receipt
 * builder, the verifier and the whole test suite.
 *
 * So the algorithm is written out once, here, in a form that runs anywhere. This
 * is not a convenience wrapper: it is what lets the result page prove a fetched
 * snapshot matches its own hash and rebuild the `resultHash` that
 * `scripts/verify.mjs` rebuilds on a judge's machine — with one implementation
 * rather than two.
 *
 * ## How it is kept honest
 *
 * `tests/unit/hash/sha256.test.ts` pins the FIPS 180-2 vectors and then compares
 * this implementation against `node:crypto` across a corpus of awkward inputs:
 * empty, one byte, the padding boundaries at 55/56/63/64 bytes, multi-byte UTF-8
 * and a long string. An implementation that agreed only on `"abc"` would pass a
 * vector test and fail that comparison.
 *
 * The round constants and the initial state are the published FIPS 180-4 values,
 * transcribed rather than derived: deriving them would be a second implementation
 * of the thing under test.
 */

/** FIPS 180-4 §4.2.2: the first 32 bits of the fractional parts of the cube roots of the first 64 primes. */
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** FIPS 180-4 §5.3.3: the initial hash value. */
const INITIAL = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]);

/**
 * `"sha256:<hex>"` for the UTF-8 bytes of `input`.
 *
 * The tag is part of the return value for the same reason as in
 * `adapters/storage/sha256.ts`: a stored hash must say which algorithm made it,
 * or a reader comparing two digests is guessing.
 */
export function sha256(input: string): string {
  return `sha256:${hexOf(digestOf(new TextEncoder().encode(input)))}`;
}

/**
 * The padded message, as 32-bit big-endian words.
 *
 * Padding is `0x80`, then zeros, then the message length in bits as a 64-bit
 * big-endian integer, with the total a multiple of 64 bytes. The bit length is
 * split into a high and a low word rather than computed as one number, because a
 * message above 512 MiB would lose precision in a JavaScript `number` and the two
 * environments would then disagree about the same bytes.
 */
function paddedWords(bytes: Uint8Array): Uint32Array {
  const blockCount = Math.ceil((bytes.length + 9) / 64);
  const padded = new Uint8Array(blockCount * 64);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  const bitLength = bytes.length * 8;
  view.setUint32(padded.length - 8, Math.floor(bitLength / 0x1_0000_0000), false);
  view.setUint32(padded.length - 4, bitLength >>> 0, false);

  const words = new Uint32Array(blockCount * 16);
  for (let index = 0; index < words.length; index += 1) {
    words[index] = view.getUint32(index * 4, false);
  }
  return words;
}

/** The eight-word digest of `bytes`. */
function digestOf(bytes: Uint8Array): Uint32Array {
  const state = INITIAL.slice();
  const words = paddedWords(bytes);
  const schedule = new Uint32Array(64);

  for (let block = 0; block < words.length; block += 16) {
    compress(state, words, block, schedule);
  }
  return state;
}

/**
 * One 512-bit block: extend the schedule, run 64 rounds, fold the result in.
 *
 * The working variables live in a `Uint32Array` of eight rather than in eight
 * locals because the round then fits in one small function, and the round is the
 * only part of this file worth reading closely.
 */
function compress(
  state: Uint32Array,
  words: Uint32Array,
  block: number,
  schedule: Uint32Array,
): void {
  fillSchedule(schedule, words, block);

  const working = state.slice();
  for (let round = 0; round < 64; round += 1) {
    stepRound(working, schedule, round);
  }

  for (let index = 0; index < 8; index += 1) {
    state[index] = (state[index]! + working[index]!) >>> 0;
  }
}

/** The first sixteen words are the block; the rest are expanded in place. */
function fillSchedule(schedule: Uint32Array, words: Uint32Array, block: number): void {
  for (let index = 0; index < 16; index += 1) schedule[index] = words[block + index]!;
  for (let index = 16; index < 64; index += 1) schedule[index] = expandSchedule(schedule, index);
}

/** `W[t] = s1(W[t-2]) + W[t-7] + s0(W[t-15]) + W[t-16]`. */
function expandSchedule(schedule: Uint32Array, index: number): number {
  const older = schedule[index - 15]!;
  const newer = schedule[index - 2]!;
  const s0 = rotateRight(older, 7) ^ rotateRight(older, 18) ^ (older >>> 3);
  const s1 = rotateRight(newer, 17) ^ rotateRight(newer, 19) ^ (newer >>> 10);

  return (schedule[index - 16]! + s0 + schedule[index - 7]! + s1) >>> 0;
}

/**
 * One round, mutating the eight working words in place.
 *
 * `t1` and `t2` read the previous round's words, so both are computed before any
 * write. The shift then runs from `h` down to `a`: `e = d + t1` must see the old
 * `d`, and `d` is overwritten before `e` is.
 */
function stepRound(working: Uint32Array, schedule: Uint32Array, round: number): void {
  const e = working[4]!;
  const t1 =
    (working[7]! +
      bigSigma1(e) +
      choose(e, working[5]!, working[6]!) +
      K[round]! +
      schedule[round]!) >>>
    0;
  const t2 = (bigSigma0(working[0]!) + majority(working[0]!, working[1]!, working[2]!)) >>> 0;

  working[7] = working[6]!;
  working[6] = working[5]!;
  working[5] = working[4]!;
  working[4] = (working[3]! + t1) >>> 0;
  working[3] = working[2]!;
  working[2] = working[1]!;
  working[1] = working[0]!;
  working[0] = (t1 + t2) >>> 0;
}

/** `ROTR(x, n)`. `>>>` on the complement is a rotate, so no masking is needed. */
function rotateRight(value: number, places: number): number {
  return (value >>> places) | (value << (32 - places));
}

function bigSigma0(value: number): number {
  return rotateRight(value, 2) ^ rotateRight(value, 13) ^ rotateRight(value, 22);
}

function bigSigma1(value: number): number {
  return rotateRight(value, 6) ^ rotateRight(value, 11) ^ rotateRight(value, 25);
}

/** `Ch(e, f, g)`: pick `f` where `e` is set, `g` where it is clear. */
function choose(e: number, f: number, g: number): number {
  return (e & f) ^ (~e & g);
}

/** `Maj(a, b, c)`: the bits at least two of the three agree on. */
function majority(a: number, b: number, c: number): number {
  return (a & b) ^ (a & c) ^ (b & c);
}

/** Lowercase hex, eight characters per word. */
function hexOf(words: Uint32Array): string {
  let hex = "";
  for (const word of words) hex += word.toString(16).padStart(8, "0");
  return hex;
}
