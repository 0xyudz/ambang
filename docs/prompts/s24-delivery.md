# Session 24 — README, docs, deployment

Read: `docs/brief/05-delivery.md` in full.

Create or update these files:

```
README.md
docs/methodology.md
docs/decisions.jsonl
LICENSE
```

Four files. No product code in this session.

## README — the sections, in this order

1. **The anti-reskin statement**, first, before anything else. This is the paragraph that
   decides whether a judge reads the rest:

   > Ambang is not a screener. The Long Tail `trading-screener` recipe picks tokens and
   > outputs Buy / Watch / Avoid. Ambang takes a pool you have already chosen and answers a
   > different question: how wide should your LP range be, what will it earn after fees and
   > slippage, and what happens if you are wrong. Every result is reproducible on your own
   > machine.

2. **What it looks like.** Two to four screenshots. Real ones, from the deployed app.

3. **Quick start.** Must work with **no `.env`**, using committed snapshots:

   ```bash
   npm install
   npm run dev
   ```

   Then a separate section for refreshing data, which does need a key.

4. **How Coingecko API is used.** A table:

   | Endpoint | Tier | Purpose |
   |---|---|---|
   | `/onchain/networks/{network}/pools` | All | pool discovery |
   | `/onchain/networks/{network}/pools/{address}` | All | pool metadata, fee tier |
   | `/onchain/networks/{network}/pools/{pool}/ohlcv/{timeframe}` | All | price and volume series |
   | `/onchain/networks/{network}/pools/{pool}/trades/range` | Analyst | measured fee check |
   | `/rwas/issuers/list` | — | tokenized-stock lane |
   | `/onchain/pools/megafilter` | Analyst | cross-check pool discovery |

   State plainly: all calls happen in `scripts/`, never in the browser, because
   `pro-api.coingecko.com` sends no CORS headers and the key must not ship to a client.

5. **How Solana is used.** Pool data by address, memo stamping for result receipts, and the
   optional read-only wallet pre-fill. State that nothing is signed on a user's behalf.

6. **Verification.** The command, what it does, and a real hash pair from a real run:

   ```bash
   npm run build:engine
   node scripts/verify.mjs tests/fixtures/receipt-sample.json
   ```

7. **Architecture.** The four layers, the dependency rule, and the four commands. Include the
   line counts per layer — it is a claim you can keep.

8. **Data limitations.** The same five items as the methodology page, plus the gate outcomes
   from `docs/gates.md` with their real numbers.

9. **Attribution.** Data by Coingecko API, linked, per the attribution guide.

## `docs/methodology.md`

The long-form version of the methodology page, in English. Formulas in code blocks, the
assumption table, the limitations, the test list, and the canonicalization spec so an
independent implementer could reproduce a hash.

## `docs/decisions.jsonl`

One JSON object per line, one per significant decision. Append-only. This is the file that
shows a judge the reasoning, which is what separates a considered build from a generated one.

```json
{"date":"2026-12-02","decision":"Reject token-level verdicts","reason":"The official trading-screener recipe already does Buy/Watch/Avoid. Repeating it would be a reskin, which the kit rules exclude from prizes.","alternative":"Add a token safety score for completeness","rejected_because":"Breaks the one-question contract and duplicates an existing recipe."}
```

Write at least twelve entries covering: the track choice, the product scope, the name, the
snapshot-first architecture, the injected clock, the memo over a program, the TVL band, the
plateau over a point optimum, the failure accounting in rolling entry, the IL-only fallback
plan, the decision not to route transactions, and the decision not to use the data MCP.

Include the decisions that were reversed. A decisions file with no reversals reads as
fiction.

## `LICENSE`

MIT, with the year and the author name I give you. If I have not given you a name, ask.

## Then

- Deploy to Vercel or Cloudflare Pages. Build command `npm run build`, output `dist`. Ensure
  `data/` is included in the output.
- Verify the deployed site works with no environment variables set.
- Take the screenshots from the deployed URL, not localhost.
- Record the three-minute video:
  1. The problem, 20 seconds: APR is a past number on someone else's range.
  2. The tool, 90 seconds: pick a pool, set a width, see the bounds, run it, read the card.
  3. The insight, 40 seconds: the dual curve and the cost-shifted optimum.
  4. The proof, 40 seconds: the judge lab, then the verifier on a terminal.
  5. Close, 10 seconds: the one-liner and the repo link.

## Finish

```powershell
npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards
```

Then run the full definition-of-done checklist from `05-delivery.md` section 3 and paste the
result of each line, with the actual command output where a command is involved. For the
checklist items that are not commands, paste the evidence: the URL, the screenshot filenames,
the memo signature.

`check:guards` must still report `All 13 guards held, 5 controls clean.` after 24 sessions. If
it does not, an earlier session loosened the fence and the README's architecture claims are
false. Say so rather than shipping the claim.

Suggested commit: `session-24: README, methodology, decision log, deployment`
