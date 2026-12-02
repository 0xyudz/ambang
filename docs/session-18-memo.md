# Session 18 — Solana memo stamping and the memo reader

## The claim this session makes

A receipt can be made public without a server, a database, or a custom program.
One memo transaction carries the two fields a stranger needs — `resultId` and
`resultHash` — and anyone with an RPC URL can read them back. The memo costs
about 5,000 lamports and moves no funds.

The offline verifier from session 17 still does the actual checking. The memo is
the public timestamp and the public copy of the hash, not a replacement for
recomputation.

## The format

```
ambang:v1:<resultId>:<resultHash>
```

`resultHash` is `sha256:<64 lowercase hex>`, so it contains a colon of its own.
A naive `text.split(":").at(-1)` returns only the hex and loses the `sha256:`
tag. The parser therefore searches for the **last** `":sha256:"` marker and
validates the whole tagged digest. A `resultId` may contain colons, including
the marker text, because the last occurrence is the one that belongs to the hash.

The writer refuses a memo that does not round-trip through that parser, and
refuses anything over 566 bytes, the memo instruction data limit.

## Files

| File | Effective lines | Responsibility |
|---|---|---|
| `adapters/solana/memo.ts` | 112 | memo text, round-trip parser, write + confirm |
| `adapters/solana/rpc.ts` | 52 | read a memo back from a signature |
| `scripts/stamp.mjs` | 83 | manual stamp CLI, refuses an unfunded wallet |
| `config/parse-solana.ts` | 34 | validates the `solana` config section |
| `tests/unit/adapters/memo-text.test.ts` | 66 | format, byte limit, colon edge cases |
| `tests/unit/config/parse-solana.test.ts` | 41 | section validation |

## Config

`config/config.json` gains:

```json
"solana": { "memoPrefix": "ambang:v1", "commitment": "confirmed", "minBalanceSol": 0.01 }
```

`parseSolana` rejects an empty prefix, whitespace in the prefix, a prefix ending
in `:`, a commitment outside `processed | confirmed | finalized`, and a
non-positive minimum balance. Unknown and missing keys are reported by name.

## Writing

`writeMemo` builds one `Transaction` with a single memo instruction, sets the
project wallet as fee payer, sends it, and waits for the configured commitment.

- A confirmed transaction with `value.err` throws: that is a known failure.
- A confirmation timeout returns the signature with `slot: null`: the
  transaction may still land, and reporting it as failed would be a lie about an
  unknown state.
- No user is ever asked to sign. The signer is the project's own throwaway
  wallet, and the script refuses to invent one.

## Reading

`readMemo` fetches the parsed transaction and returns the first Ambang memo it
finds, or `null`. It handles both RPC shapes: an instruction already parsed to a
string, and raw base58 `data` decoded with `bs58` and `TextDecoder`.

`getParsedTransaction` only accepts `confirmed` or `finalized` finality, so a
`processed` config reads at `confirmed`. That is the earliest level a memo can
be fetched back at, and it is stated in the code rather than silently narrowed.

## Deviations from the contract

1. **`buildMemoText(receipt, memoPrefix)`, not `buildMemoText(receipt)`.** The prefix
   is config, and the config is the single source of truth. A hardcoded prefix
   in the adapter could drift from the reader's prefix.
2. **`writeMemo` takes `commitment`.** Same reason: the config already names the
   commitment, and the transaction must use it rather than a second default.
3. **`readMemo(connection, signature, { memoPrefix, commitment })`.** Same
   reason, plus the reader needs the prefix to decide whether a memo is ours.
4. **`parseMemoText` is exported.** The tests must prove a round trip, and a
   parser hidden behind the RPC is a parser nobody can test without a network.
5. **The adapter takes a two-field `ReceiptRef`, not `Receipt`.** `Receipt` lives in
   `application/`, and `adapters/` may not import upward. A full `Receipt` is
   structurally assignable to `ReceiptRef`, so the dependency arrow stays down.
6. **`parseSolana` lives in `config/parse-solana.ts`.** `parse-sections.ts` was
   already at the 150-line ceiling; the honest response to a size limit is a new
   module, not a raised limit.
7. **`MEMO_PROGRAM_ID` and `createMemoInstruction` from `@solana/spl-memo`.**
   The contract's `MemoSplProgram.programId` does not exist in the package. The
   exported id is the v4 memo program,
   `Memo4c2pN8afCj432Lb7RMVKi9PbQnnW7ewFFaV3oAH`; the legacy program is
   `MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`.
8. **`@solana/web3.js@1.99.0`, not v3.** `@solana/spl-memo@0.3.1` declares a peer
   of `@solana/web3.js@^1.95.5`; v3 is a different API and does not satisfy it.

## Tests

`tests/unit/adapters/memo-text.test.ts` has 14 cases: exact format, byte limit,
tagged-hash suffix, round trip, colons in `resultId`, a `resultId` containing
`:sha256:`, wrong prefix, missing marker, uppercase hex, empty id, foreign memo,
oversized memo, empty id at build time, and an untagged hash at build time.

`tests/unit/config/parse-solana.test.ts` has 8 cases, one per way the section can
rot. `tests/unit/config/load-config.test.ts` gains one case proving the section
is parsed from the shipped file.

No network is used. `stamp.mjs` was not run; it spends real SOL and the wallet is
funded by hand.

## Sabotage checks

One file per script, backup restored in the same command, markers asserted zero
after.

| Sabotage | File | Tests failed |
|---|---|---|
| Parser ignores the configured prefix | `memo.ts` | **1** |
| Parser uses a naive right-split on `:` | `memo.ts` | **6** |
| Byte limit removed | `memo.ts` | **1** |

The naive split is the loudest because it breaks both colon-containing
`resultId` cases and the normal round trip at once: it returns `alpha` instead of
`run:2026-12-03:alpha`, and `sha256:<hex>` instead of the tagged hash.

## Verification

```
lint        clean
typecheck   clean
test        970 passed (52 files)   — 947 before this session
check:arch  layer purity 53 files / file size 129 files, largest 322 /
            test coverage 45 source files, 39 tested, 6 exempt (types)
check:guards  13 held, 5 controls clean
```

`node --check scripts/stamp.mjs` passes, so the CLI parses without being run.

## Test 9

Not applicable in the purity sense: this session adds I/O adapters, not engine
code. The purity claim that matters is still the one `check:arch` enforces:
`core/` imports neither `@solana/*` nor `adapters/`. The memo adapter may import
both, and the receipt type it needs is a structural slice rather than an upward
import.
