/**
 * Independently re-checks captured evidence against declared expectations.
 *
 * Run with `npm run verify:evidence`. Read-only: it opens files and prints a report.
 * It writes nothing, and it never imports the capture script — the point of an
 * independent verifier is that a defect in the writer cannot hide inside it.
 *
 * ## What this checks, and the order it reports in
 *
 * Each artifact is checked on the axes that must not be merged: byte integrity,
 * source provenance, account identity, cluster, program ownership, program identity,
 * and protocol shape (size + discriminator). A matching digest is reported as byte
 * integrity and nothing more; a matching discriminator is reported as a byte comparison
 * and nothing more. Neither is promoted to "authentic".
 *
 * ## Where each expectation comes from
 *
 * Every check says which side of the comparison it read, because a check whose two sides
 * came from one file proves only that the file agrees with itself. Phase 10.9.3 found
 * exactly that in the program-deployment path: the expected address was `record.request
 * .address` and the expected digest was `record.artifactDigest`, both written by the
 * capture tool from the artifact under test. A program-deployment record carries no
 * program id, so the old verifier had nothing else to reach for.
 *
 * Now the program path reads its expectation from `config/registry-expectations.json`,
 * keyed by **program id**, and derives the expected ProgramData address from that program
 * id and its declared loader. An artifact can write any address it likes; only the one
 * configuration derives is accepted. `program-identity` reports `unknown` — which blocks —
 * when no expectation names the program, when no deriver is wired, or when the pinned
 * address disagrees with the derivation. It never falls back to the artifact's claims.
 *
 * What remains record-relative is the digest, and that is stated rather than hidden: an
 * offline verifier cannot independently establish that bytes match the chain (H1), and
 * pinning a digest by copying it out of the artifact would launder the same defect. See
 * `docs/PHASE_10_9_3_VERIFIER_HARDENING_REPORT.md` for the operator decision that closes it.
 *
 * ## The pool payload, added in Phase 10.9.4
 *
 * The program path has a payload anchor (`programDataHash`). The pool path had none, and
 * Phase 10.9.3 §5 measured what that costs: an artifact carrying the configured
 * owner/space/discriminator with an arbitrary payload and a regenerated record digest
 * passed every check and printed `1/1 verified`, exit 0. Those three facts are public and
 * copyable, so nothing in the report distinguished a real capture from a forgery.
 *
 * `payload-authenticity` asks the missing question. When `accounts[address].payloadHash`
 * is configured it compares `sha256` over the payload text; when it is absent it reports
 * `unknown`, which blocks. No pool payload digest is pinned today — the accounts are
 * mutable and a pin would go stale on the next swap — so every pool artifact now fails
 * closed rather than passing on copyable facts. `docs/PHASE_10_9_4_POOL_EVIDENCE_ADR.md`
 * records why pinning is not the right answer and what the real one requires.
 *
 * ## What it refuses to answer
 *
 * Planner eligibility. This script does not call `classify`, does not read a
 * registry, and has no concept of an authorization. An artifact can pass every check
 * here and the pool can still be `unresolved/R31` — that is the runtime's decision
 * and it belongs to the runtime.
 *
 * ## Exit codes
 *
 *   0  every artifact verified and every record was consistent
 *   1  at least one check failed, or a record/artifact pair disagreed
 *   2  no capture directory, or it held nothing to verify
 */
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { sha256 } from "../adapters/storage/sha256.ts";
import { readJsonFile } from "../adapters/storage/evidence-writer.ts";
import { deriveProgramAddress } from "../adapters/solana/program-address.ts";
import { clusterAgreementOf, isCaptureRecord } from "../core/registry/capture-record.ts";
import { verifyArtifact } from "../core/registry/verify-artifact.ts";
import { discriminatorOf, dataByteLengthOf } from "../core/registry/evidence-artifact.ts";
import { GENESIS_HASHES } from "../adapters/solana/rpc-target.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_DIR = path.join(ROOT, "data", "capture");
const EXPECTATIONS_PATH = path.join(ROOT, "config", "registry-expectations.json");

try {
  process.exitCode = verify(process.argv.slice(2));
} catch (error) {
  console.error(`verify aborted: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}

/**
 * Verifies every record in the directory.
 *
 * Records are discovered by suffix rather than by a manifest index, so a record that
 * a failed run left behind is still checked. An artifact nothing names is reported
 * as orphaned rather than ignored: a file in an evidence directory that no record
 * accounts for is exactly what a reviewer needs to see.
 */
function verify(argv) {
  const dir = path.resolve(valueOf(argv, "--dir") ?? DEFAULT_DIR);
  const names = listNames(dir);
  if (names === null) {
    console.error(`no capture directory at ${path.relative(ROOT, dir)}`);
    return 2;
  }

  const records = names.filter((name) => name.endsWith(".record.json"));
  if (records.length === 0) {
    console.error(`no capture records in ${path.relative(ROOT, dir)}`);
    return 2;
  }

  const expectations = readExpectations(path.resolve(valueOf(argv, "--expectations") ?? EXPECTATIONS_PATH));
  const results = records.map((name) => verifyOne(dir, name, expectations));
  report(results, dir, names);

  return results.every((result) => result.ok) ? 0 : 1;
}

/** One record and the artifact it names. */
function verifyOne(dir, recordName, expectations) {
  const record = readJsonFile(dir, recordName);
  if (!isCaptureRecord(record)) {
    return { ok: false, label: recordName, lines: [`  FAIL  record is not a capture record`] };
  }

  const artifact = readJsonFile(dir, record.artifactPath);
  const expected = expectationsOf(record, expectations);
  const verdict = verifyArtifact(artifact, expected, sha256, deriveProgramAddress);
  const crossChecks = crossCheckRecord(record, artifact, expected);
  const ok =
    verdict.verified &&
    crossChecks.every((check) => check.state === "pass" || check.state === "not-applicable");

  return {
    ok,
    label: recordName.replace(/\.record\.json$/, ""),
    lines: render(verdict, crossChecks, expected),
    // Carried so the report can print the disclaimer. It is a constant per build, but a
    // reader who sees `ok` lines is exactly the reader who needs to know what those lines
    // did not establish, so it belongs in the output rather than only in the module docs.
    notEstablished: verdict.notEstablished,
  };
}

/**
 * Expectations for one record, with every independently-declared value taking precedence.
 *
 * ## What changed in Phase 10.9.3, and why it was a defect
 *
 * This function used to set `address: record.request.address` and
 * `expectedDigest: record.artifactDigest`. Both of those are values the capture tool wrote
 * from the artifact, so the checks that consumed them compared the artifact to itself. The
 * defect was not that the comparison was wrong — it was that no independent expectation
 * existed to compare against, and the fallback made that invisible: a report full of
 * `ok` lines looked the same whether an expectation had been checked or not.
 *
 * Two things follow from that, and both are visible in the returned object:
 *
 *   1. **Account expectations come from the file.** An address present in `accounts` is
 *      checked against that entry. An address absent from it has no declared owner, size
 *      or discriminator, so those expectations are `null` and the checks report `unknown`
 *      rather than silently borrowing the record's claims. `unknown` blocks.
 *
 *   2. **Program expectations are keyed by program id, not by address.** A
 *      program-deployment record has no program id, and its `request.address` is the
 *      derived ProgramData PDA, so there is nothing in the record that could name the
 *      program. The record's `id` is the only link, and an id is a file name — not an
 *      identity. So the program expectation is resolved from the pinned address: the
 *      `programs` entry whose `programDataAddress` is the one this artifact was requested
 *      against. That is the *claim being tested*, and the identity check then derives the
 *      address from that entry's program id and loader and asks whether the two agree.
 *
 *      Resolving by pinned address rather than by record id is what keeps the expectation
 *      outside the artifact's control — but the address alone is not enough, because the
 *      address is also the selector: a forger who rewrites `request.address` to another
 *      configured program's PDA is *claiming* to be that program, and an address-only check
 *      would agree. Phase 10.9.3 measured exactly that. So the expectation also carries the
 *      pinned programdata digest, and claiming a program's address means having to produce
 *      its bytes. That pair — derived address plus pinned digest — is the same pair R35 and
 *      R42 use online, so the two paths check the same facts.
 *
 * ## Why the digest is still record-relative, stated plainly
 *
 * `expectedDigest` comes from the record. That is a genuine limitation and it is reported
 * as one: the digest check proves the file is the file the record describes, which is
 * consistency, not authenticity. Making it independent would require pinning digests in
 * configuration, and that is an operator decision because it converts every re-capture
 * into a config edit. The report's `notEstablished` says so on every run.
 *
 * `expectedPayloadHash` is the *separate* question added in Phase 10.9.4 — "are these the
 * account's bytes", answered against configuration rather than against the record. It is
 * `null` when no pin exists, which blocks. The two are deliberately not merged: a
 * regenerated record digest must never be able to satisfy the payload anchor, and it
 * cannot, because the anchor is not read from the record at all.
 */
function expectationsOf(record, expectations) {
  const declared = expectations.accounts[record.request.address] ?? null;
  const program = programExpectationFor(record, expectations.programs);

  return {
    // Still the record's address: this is the *question* the check asks ("was the read
    // made against the address we meant"), and for a program-deployment the answer is
    // tested independently by `program-identity`, which does not read it from here.
    address: record.request.address,
    cluster: record.sourceIdentity.cluster,
    kind: record.kind,
    // `null`, not the record's value, when nothing is declared. A check with no
    // expectation reports `unknown`; a check handed the record's own claim reports `pass`.
    //
    // A deployment's expected owner is its configured loader. That is an independent
    // expectation and not a reading of the artifact: the loader is what the derivation
    // seed came from, so the same configuration value answers both questions.
    expectedOwner: declared?.owner ?? program?.loaderProgramId ?? null,
    expectedSpace: declared?.space ?? null,
    expectedDiscriminator: declared?.discriminator ?? null,
    expectedDigest: record.artifactDigest,
    // The pool payload anchor. `null` unless configuration pins one, because a value read
    // from the artifact would be the Phase 10.9.3 defect again. No pool payload digest is
    // pinned today, so this reports `unknown` and blocks — which is why the measured attack
    // (three copied public facts + a regenerated digest) no longer reaches `1/1 verified`.
    // Supplying one is operator decision 12 in the 10.9.3 report and is not made here.
    expectedPayloadHash: declared?.payloadHash ?? null,
    program,
  };
}

/**
 * The declared program identity for a deployment artifact, or `null` when none applies.
 *
 * Keyed by the address the artifact was requested against, because that is the only field
 * in a program-deployment record that can be matched to configuration without trusting the
 * record to name its own program. A pool artifact returns `null` immediately: the identity
 * question belongs to deployments, and `program-identity` reports `not-applicable` for the
 * rest by `kind`.
 */
function programExpectationFor(record, programs) {
  if (record.kind !== "program-deployment") return null;

  const entry = Object.entries(programs).find(
    ([, value]) => value?.programDataAddress === record.request.address,
  );

  if (entry === undefined) return null;

  return {
    // The key is the program id. It is not copied from the artifact or the record.
    programId: entry[0],
    loaderProgramId: entry[1].loaderProgramId,
    programDataAddress: entry[1].programDataAddress ?? null,
    programDataHash: entry[1].programDataHash ?? null,
  };
}

/**
 * Checks the record's own derived fields against the artifact it names.
 *
 * These are not the same as `verifyArtifact`'s checks: those compare the artifact to
 * expectations, and these compare the record to the artifact. A record claiming a
 * length the artifact does not decode to is a corrupt record even when the artifact
 * is internally consistent.
 *
 * A `program-deployment` is exempt from the length and discriminator cross-checks for
 * the same reason `verifyArtifact` reports them as `unknown`: loader programdata is
 * not an Anchor account, and R35 never decodes it.
 *
 * `expected.program` is threaded through so the record's own `owner` claim is compared to
 * the **configured** loader as well as to the artifact. Without that, a record and an
 * artifact that both named the wrong owner would agree with each other and pass — the same
 * self-authentication the program-identity check exists to close, one level down.
 */
function crossCheckRecord(record, artifact, expected) {
  const data = dataOf(artifact);
  const genesis = clusterGenesisCheck(record);
  if (record.kind === "program-deployment") {
    return [
      {
        id: "record-owner",
        state: data === null ? "fail" : String(data.owner) === String(record.owner) ? "pass" : "fail",
        detail: "record.owner agrees with the artifact",
      },
      loaderAgreesWithExpectation(data, expected.program),
      genesis,
      {
        id: "record-shape",
        state: "not-applicable",
        detail: "programdata has no layout space or discriminator to cross-check",
      },
    ];
  }

  const checks = [
    {
      id: "record-owner",
      state: data === null ? "fail" : String(data.owner) === String(record.owner) ? "pass" : "fail",
      detail: "record.owner agrees with the artifact",
    },
    genesis,
    {
      id: "record-length",
      state: data === null ? "fail" : dataByteLengthOf(data.data) === record.dataByteLength ? "pass" : "fail",
      detail: "record.dataByteLength agrees with the artifact",
    },
    {
      id: "record-discriminator",
      state: data === null ? "fail" : discriminatorOf(data.data) === record.discriminator ? "pass" : "fail",
      detail: "record.discriminator agrees with the artifact",
    },
    {
      id: "record-space",
      state: spaceAgrees(data, record) ? "pass" : "fail",
      detail: "record.space agrees with the node's own space field",
    },
  ];

  return checks;
}

/**
 * Whether the network's own identity is the cluster the capture declared.
 *
 * ## Why this check is different from `cluster-match`
 *
 * `cluster-match` compares the artifact's `network` field to the record's declared
 * cluster, and both were written from the same `--cluster` flag. It cannot fail for a
 * capture this tool produced: it confirms that two copies of one input agree.
 *
 * This check compares the **measured** genesis hash against the hash of the declared
 * cluster. That is the only comparison in the report where the two sides come from
 * different sources, and therefore the only one that can discover the operator pointed
 * `--cluster devnet` at a mainnet endpoint.
 */
function clusterGenesisCheck(record) {
  const declared = record.sourceIdentity.cluster;
  const expected = Object.hasOwn(GENESIS_HASHES, declared) ? GENESIS_HASHES[declared] : null;
  const state = clusterAgreementOf(record, expected);

  if (state === "unknown") {
    return {
      id: "cluster-genesis",
      state: "unknown",
      detail: "no measured genesis hash to compare against the declared cluster",
    };
  }
  if (state === "fail") {
    return {
      id: "cluster-genesis",
      state: "fail",
      detail: `measured genesis hash is not ${declared}`,
    };
  }

  return {
    id: "cluster-genesis",
    state: "pass",
    detail: `measured genesis hash is ${declared}`,
  };
}

/**
 * Whether the record's owner claim matches the configured loader.
 *
 * Three outcomes, and they are different findings:
 *
 *   `pass`           an expectation exists and the record's owner is it
 *   `fail`           an expectation exists and the record's owner is not it
 *   `not-applicable` no program expectation applies (a pool artifact)
 *   `unknown`        this is a deployment and no expectation named its program
 *
 * `unknown` blocks, so a deployment whose program is not configured cannot pass the
 * record cross-checks. That is the fail-closed reading: nobody declared what the owner
 * should be, so "the record and the artifact agree" is all that was measured.
 */
function loaderAgreesWithExpectation(data, program) {
  if (program === null) {
    return {
      id: "record-loader-expectation",
      state: "unknown",
      detail: "no configured program expectation names this artifact's programdata address",
    };
  }
  if (data === null) {
    return { id: "record-loader-expectation", state: "fail", detail: "artifact has no owner to compare" };
  }

  return {
    id: "record-loader-expectation",
    state: data.owner === program.loaderProgramId ? "pass" : "fail",
    detail: `record.owner is the loader configured for ${program.programId}`,
  };
}

function spaceAgrees(data, record) {
  if (data === null) return false;
  if (record.space === null) return true;

  // Compare the record against the artifact's own `space` field, not against the
  // decoded length. `verifyArtifact`'s `space-consistency` check already compares the
  // artifact's `space` to the decoded length; if this compared to the length too, a
  // record and an artifact that agreed with each other while both mislabelling `space`
  // would pass. Checking the pair directly closes that.
  return data.space === record.space;
}

function dataOf(artifact) {
  const value = artifact?.response?.result?.value;
  if (typeof value !== "object" || value === null) return null;
  if (typeof value.owner !== "string" || typeof value.data !== "string") return null;

  return {
    owner: value.owner,
    data: value.data,
    space: typeof value.space === "number" ? value.space : null,
  };
}

/** Prints one block per record. */
function report(results, dir, names) {
  console.log("");
  for (const result of results) {
    console.log(`${result.ok ? "PASS" : "FAIL"}  ${result.label}`);
    for (const line of result.lines) console.log(line);
  }

  const orphans = orphansOf(results, names);
  if (orphans.length > 0) {
    console.log("");
    console.log("orphaned artifacts (no record names them):");
    for (const name of orphans) console.log(`  ${name}`);
  }

  const passed = results.filter((result) => result.ok).length;
  console.log("");
  console.log(`${passed}/${results.length} verified in ${path.relative(ROOT, dir).split(path.sep).join("/")}`);
  console.log("planner eligibility is not decided here; see core/registry/classify.ts");
  printNotEstablished(results);
}

/**
 * Prints what a passing report did **not** establish.
 *
 * Every report carries `notEstablished` already, and the module header says so; until
 * Phase 10.9.3 the script never printed it, so a reader of the command saw `ok` lines and
 * an exit code and nothing else. That is the same class of defect as the tautology this
 * phase repaired: the honest sentence existed and did not reach the reader.
 *
 * Deduplicated, because the lines are constants and repeating them once per record would
 * bury the one line that varies. Printed on failure too — a reader deciding what to do
 * about a `FAIL` needs to know what the checks would not have established even if they had
 * passed.
 */
function printNotEstablished(results) {
  const lines = [...new Set(results.flatMap((result) => result.notEstablished ?? []))];
  if (lines.length === 0) return;

  console.log("");
  console.log("not established by this report:");
  for (const line of lines) console.log(`  - ${line}`);
}

/**
 * One block per record: the checks, the cross-checks, and where the expectation came from.
 *
 * The expectation line is not decoration. A report of `ok program-identity` is only worth
 * what its two sides are worth, and a reader cannot tell a check that compared the artifact
 * to configuration from one that compared it to itself unless the report says which. Phase
 * 10.9.3's defect survived because every line said `ok` and no line said what it was `ok`
 * against.
 */
function render(verdict, crossChecks, expected) {
  const lines = verdict.checks.map((check) => `  ${glyph(check.state)} ${check.id}: ${check.detail}`);
  const cross = crossChecks.map((check) => `  ${glyph(check.state)} ${check.id}: ${check.detail}`);

  return [...lines, ...cross, expectationLine(expected)];
}

/** Where this artifact's independent expectations came from, in one line. */
function expectationLine(expected) {
  const program = expected.program;
  if (program !== null) {
    return `  src  program-identity: config/registry-expectations.json programs["${program.programId}"], address derived from its programId + loaderProgramId`;
  }
  if (expected.kind === "program-deployment") {
    return "  src  program-identity: NO configured expectation names this artifact's programdata address (fails closed)";
  }

  // A pool artifact: say where the payload anchor came from, because a reader who sees
  // `???? payload-authenticity` needs to know whether the absence is a missing pin or a
  // missing file. Saying "no pin" is the honest answer today, and it is the sentence that
  // makes the residual visible instead of leaving it to a reader of this script.
  if (expected.expectedPayloadHash === null) {
    return "  src  payload-authenticity: NO payload digest is pinned for this account in config/registry-expectations.json (fails closed)";
  }

  return "  src  payload-authenticity: config/registry-expectations.json accounts[address].payloadHash";
}

function glyph(state) {
  if (state === "pass") return "ok  ";
  if (state === "fail") return "FAIL";
  if (state === "not-applicable") return "n/a ";

  return "????";
}

/** Artifacts in the directory that no record names. */
function orphansOf(results, names) {
  const artifacts = names.filter((name) => name.endsWith(".json") && !name.endsWith(".record.json"));
  const claimed = new Set(results.map((result) => `${result.label}.json`));

  return artifacts.filter((name) => !claimed.has(name));
}

function listNames(dir) {
  try {
    return readdirSync(dir).filter((name) => name.endsWith(".json"));
  } catch {
    return null;
  }
}

/**
 * The declared expectations, split into the two sections that answer different questions.
 *
 * `accounts` is keyed by account address and answers "what should the bytes at this address
 * look like". `programs` is keyed by program id and answers "which account is this program's
 * deployment" — a question an account-keyed section cannot answer, because the address in
 * question is the one being derived.
 *
 * Both default to `{}`. Absent expectations are not an error and are not silently tolerated
 * either: a missing entry makes the corresponding check report `unknown`, which blocks and
 * names the missing expectation in its detail. The alternative — falling back to the
 * record's own claims — is the defect this phase repairs.
 *
 * `expectationsPath` is a parameter rather than the module constant so the verifier can be
 * run against an alternative expectation set. That is not a test hook: an operator reviewing
 * a candidate registry needs to check captures against *that* registry's expectations
 * without editing the committed file, and a verifier that could only ever read one path
 * would force exactly that edit.
 */
function readExpectations(expectationsPath = EXPECTATIONS_PATH) {
  const parsed = readJsonFile(path.dirname(expectationsPath), path.basename(expectationsPath));
  if (typeof parsed !== "object" || parsed === null) return { accounts: {}, programs: {} };

  return { accounts: parsed.accounts ?? {}, programs: parsed.programs ?? {} };
}

function valueOf(argv, flag) {
  const index = argv.indexOf(flag);
  if (index === -1) return null;
  const value = argv[index + 1];

  return typeof value === "string" && !value.startsWith("--") ? value : null;
}
