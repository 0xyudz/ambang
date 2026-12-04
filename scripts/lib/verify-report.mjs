/**
 * What the verifier found, as values, and how it says it.
 *
 * ## Why this is a module and not the body of `verify.mjs`
 *
 * `scripts/verify.mjs` owns process concerns: reading argv, loading the bundle,
 * choosing an exit code. The judgements — does the snapshot match its own hash,
 * does the memo on chain name this receipt, was the memo written before the
 * receipt existed — are pure functions over data, and pure functions are the
 * part worth testing. Keeping them here means
 * `tests/unit/scripts/verify-report.test.ts` can pin a mismatch without spawning
 * a process.
 *
 * ## Why findings are sentences
 *
 * The report is read by a judge, not parsed by a program. One sentence per
 * reason is the shape that makes a failure actionable: "resultHash differs"
 * alone says something is wrong, while "resultHash differs: the engine output,
 * the params, or the snapshot changed since the receipt was written" says what
 * to look at. The exit code is the machine-readable half.
 *
 * ## Why the chain findings are separate from the recomputation findings
 *
 * They answer different questions, and a verifier that merged them would let a
 * matching memo hide a broken recomputation — or the reverse. The memo proves a
 * hash was published; recomputing proves the hash is right. Neither implies the
 * other, so the report prints them under their own headings.
 */

/**
 * One sentence per reason the receipt does not recompute. Empty means match.
 *
 * `snapshotOk` is checked as well as `snapshotHash` because they are different
 * failures: the first says the committed file was edited after it was hashed,
 * the second says the receipt points at some other file entirely.
 */
export function compareReceipt({ receipt, config, actualSnapshotHash, snapshotOk, computedHash }) {
  const findings = [];

  if (!snapshotOk) {
    findings.push(
      `snapshot ${receipt.pool}/${receipt.date} does not match its stored canonicalHash.`,
    );
  }
  if (receipt.snapshotHash !== actualSnapshotHash) {
    findings.push(
      `receipt.snapshotHash names a different snapshot (receipt ${receipt.snapshotHash}, actual ${actualSnapshotHash}).`,
    );
  }
  if (receipt.engineVersion !== config.version) {
    findings.push(
      `receipt.engineVersion ${receipt.engineVersion} differs from this verifier's ${config.version}.`,
    );
  }
  if (computedHash !== receipt.resultHash) {
    findings.push(
      "resultHash differs: the engine output, the params, or the snapshot changed since the receipt was written.",
    );
  }

  return findings;
}

/**
 * One sentence per reason the chain does not corroborate the receipt.
 *
 * `chain` is a `readChainMemo` result. Only the decided outcomes reach here:
 * `unreachable` and `no-transaction` are the caller's to turn into "cannot
 * decide", because neither is evidence about the receipt.
 *
 * The landing-time check is the one that makes the memo more than a lookup. A
 * signature copied from somewhere else would name the right hash while proving
 * nothing about this receipt, so the memo's `blockTime` has to be at or after
 * the moment the receipt claims to have been created. A stamp that predates its
 * own receipt is a receipt that was edited after the memo was written.
 */
export function compareChain({ receipt, chain }) {
  if (chain.kind === "not-ours") {
    return ["the transaction carries no Ambang memo, so it does not stamp this receipt."];
  }
  if (chain.kind === "malformed-memo") {
    return [`the transaction's Ambang memo does not parse: ${chain.memoText}`];
  }
  if (chain.kind !== "memo") {
    return [];
  }

  const findings = [];
  if (chain.ref.resultId !== receipt.resultId) {
    findings.push(
      `the memo names resultId ${chain.ref.resultId}, not ${receipt.resultId}.`,
    );
  }
  if (chain.ref.resultHash !== receipt.resultHash) {
    findings.push(
      `the memo names resultHash ${chain.ref.resultHash}, not ${receipt.resultHash}.`,
    );
  }

  const finding = compareLandingTime(receipt, chain.blockTime);
  if (finding !== null) findings.push(finding);

  return findings;
}

/**
 * A memo that landed before the receipt existed did not stamp that receipt.
 *
 * `null` when the comparison cannot be made: a transaction with no `blockTime`
 * is not evidence either way, and inventing a verdict from a missing number is
 * the mistake this whole product is built to avoid.
 */
function compareLandingTime(receipt, blockTime) {
  if (blockTime === null) return null;

  const created = Date.parse(receipt.createdAt);
  if (!Number.isFinite(created)) return null;

  // One second of slack: `createdAt` is written by the app and `blockTime` by
  // the cluster, and a receipt created in the same second a memo landed is not
  // a finding. The claim being tested is "this memo is not older than this
  // receipt", not a precision contest between two clocks.
  if (blockTime * 1000 + 1_000 >= created) return null;

  return (
    `the memo landed at ${formatTime(blockTime)}, before the receipt's createdAt ` +
    `${receipt.createdAt}.`
  );
}

/** The offline half of the report: recomputation only. */
export function renderReport({ receipt, config, actualSnapshotHash, computedHash, findings, online }) {
  return [
    online
      ? "Ambang verifier — recomputation is offline; the chain check is the only network call"
      : "Ambang verifier — offline, no key, no network",
    `receipt          ${receipt.resultId} (${receipt.pool}/${receipt.date})`,
    `engine        ${receipt.engineVersion} (verifier ${config.version})`,
    `snapshotHash  stored   ${receipt.snapshotHash}`,
    `              computed ${actualSnapshotHash}`,
    `resultHash    stored   ${receipt.resultHash}`,
    `              computed ${computedHash}`,
    findings.length === 0 ? "MATCH" : "MISMATCH",
    ...findings.map((finding) => `  - ${finding}`),
  ];
}

/**
 * The chain half: what the RPC said, in the same shape as the offline half.
 *
 * Printed even when the recomputation already failed, so one run tells the
 * reader everything that is known rather than stopping at the first problem.
 */
export function renderChain(chain, findings) {
  const lines = ["", "chain check"];

  if (chain.kind === "unreachable") {
    return [...lines, `  UNDECIDED  ${chain.reason}`];
  }
  if (chain.kind === "no-transaction") {
    return [
      ...lines,
      "  UNDECIDED  the RPC has never seen this signature, so there is nothing to read.",
    ];
  }

  lines.push(`  memo        ${describeMemo(chain)}`);
  if (chain.kind === "memo") {
    lines.push(`  slot        ${chain.slot ?? "(not reported)"}`);
    lines.push(`  blockTime   ${chain.blockTime === null ? "(not reported)" : formatTime(chain.blockTime)}`);
  }
  lines.push(findings.length === 0 ? "  CHAIN MATCH" : "  CHAIN MISMATCH");

  return [...lines, ...findings.map((finding) => `    - ${finding}`)];
}

function describeMemo(chain) {
  if (chain.kind === "memo") return chain.memoText;
  if (chain.kind === "malformed-memo") return chain.memoText;

  return `(no Ambang memo among ${chain.memos.length} instruction${chain.memos.length === 1 ? "" : "s"})`;
}

/** Unix seconds to an ISO string, which is what the receipt's timestamps use. */
function formatTime(seconds) {
  return new Date(seconds * 1000).toISOString();
}
