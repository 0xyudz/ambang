# Session 18 â€” Solana memo stamping

Read: `docs/brief/04-features.md` T2 and T3.

Create three files:

```
adapters/solana/memo.ts
adapters/solana/rpc.ts
scripts/stamp.mjs
```

## What gets written on-chain

One memo transaction per simulation the user chooses to stamp. The memo is the `resultHash`
plus the `resultId`. That is it. No funds move, no program is invoked, nothing is signed on
the user's behalf.

Why a memo and not a program: a memo is the cheapest permanent, timestamped, public record on
Solana, and it is readable by anyone with an RPC URL and no key. A custom program would add
deploy cost and audit surface for zero extra trust.

Cost: roughly 5,000 lamports per memo. A dedicated throwaway keypair signs, funded with a
small amount of SOL. It holds no user money.

## `adapters/solana/memo.ts`

```ts
export type MemoStamp = {
  readonly signature: string;
  readonly memo: string;
  readonly slot: number | null;
};

export function buildMemoText(receipt: Receipt): string;
export async function writeMemo(deps: {
  readonly connection: Connection;
  readonly signer: Keypair;
  readonly memoText: string;
}): Promise<MemoStamp>;
```

`buildMemoText` returns a compact, parseable string:

```
ambang:v1:<resultId>:<resultHash>
```

Why this shape: colon-delimited, versioned, and the hash is the last field so a reader can
split from the right. Keep it under 566 bytes, which is the memo instruction limit.

`writeMemo` builds a transaction with a single `MemoSpl` instruction
(`MemoSplProgram.programId`), sets the signer as fee payer, sends and confirms, and returns
the signature.

- Do not use `sendAndConfirmTransaction` without a commitment level. Pass
  `{ commitment: "confirmed" }`.
- Handle the case where confirmation times out: return the signature anyway with
  `slot: null`, because the transaction may still land. Do not report failure for an
  unknown state.

Dependencies: `@solana/web3.js` and `@solana/spl-memo`. Add them with
`npm install @solana/web3.js @solana/spl-memo`. This is the only place they are used, and
`core/` must never import them.

## `adapters/solana/rpc.ts`

```ts
export async function readMemo(connection: Connection, signature: string): Promise<ReceiptRef | null>;
```

Fetches the parsed transaction and extracts the memo. Parses `ambang:v1:` and returns
`{ resultId, resultHash }`. Returns `null` for a transaction that is not an Ambang memo.

This is what lets a judge take a signature from the UI and check it independently. The
`verify.mjs` script does not call this â€” verification must work offline â€” but the app's
"cek receipt" page does.

## `scripts/stamp.mjs`

Reads `.env` for `SOLANA_RPC_URL` and `MEMO_SIGNER_SECRET_KEY`, reads a receipt JSON from a
file path argument, writes the memo, prints the signature and the explorer URL.

- Refuse to run if `MEMO_SIGNER_SECRET_KEY` is absent. Do not fall back to a random keypair â€”
  a random keypair means the stamp is unlinkable to the project and worthless.
- Print the wallet's balance before sending and refuse if it is below 0.01 SOL, with a clear
  message. Running out mid-demo is worse than not stamping.
- Print the memo text so it can be compared against the receipt.

## Config

Add to `config/config.json`:

```json
"solana": { "memoPrefix": "ambang:v1", "commitment": "confirmed", "minBalanceSol": 0.01 }
```

## Tests

No network in tests. Test `buildMemoText` only:

- Format is exactly `ambang:v1:<id>:<hash>`.
- Length stays under 566 bytes for realistic ids and hashes.
- The hash is the last colon-separated field.
- A round trip through a parser recovers both fields.

Add `tests/unit/adapters/memo-text.test.ts` for that. Four files this session total.

## Do not

- Do not sign anything on behalf of a user. The signer is the project's own throwaway wallet.
- Do not put the params or the full result in the memo. The hash is enough; the snapshot and
  params are committed in the repo and referenced by it.
- Do not make `stamp.mjs` part of the build or CI. It costs real SOL.

## Finish

```bash
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards
```

Paste the full output. Do not run `stamp.mjs` â€” I will run it myself after funding the
wallet.

Suggested commit: `session-18: Solana memo stamping and memo reader`
