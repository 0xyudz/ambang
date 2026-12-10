/**
 * Captures `getAccountInfo` evidence for an explicit list of accounts.
 *
 * Run with `npm run capture:evidence -- --cluster mainnet-beta`. The `--import` flag
 * in that npm script is required for the same reason `npm run snapshot` needs it:
 * see `scripts/lib/ts-resolve.mjs`.
 *
 * ## What this script is, and what it is not
 *
 * It is an **evidence collection utility**. It writes files a human then reviews. It
 * does not build a registry, does not write to `data/registry/` or `data/evidence/`,
 * and does not call `classify`. A successful capture is not a classification and it
 * is emphatically not an authorization: a pool whose account was captured perfectly
 * can still be `unresolved/R31` because its snapshot says `unknown`. Nothing here
 * can change that, which is the point.
 *
 * ## Why the output directory is not a runtime location
 *
 * `data/registry/` and `data/evidence/` are what the app serves. Writing captures
 * there would wire a runtime registry by side effect — the exact thing this phase
 * must not do. Captures go to a separate directory (`data/capture/` by default) that
 * no loader reads. Promoting a capture to runtime evidence stays a deliberate,
 * separate act.
 *
 * ## Failure policy
 *
 * One unreachable account must not cost the others, so each is attempted in order
 * and a failure is recorded and stepped over. Two conditions stop the run:
 *
 *   - **No target.** A missing `SOLANA_RPC_URL` means nothing can succeed.
 *   - **Every account failed.** A run that captured nothing is not a partial
 *     success; exiting 0 would let a cron believe it recorded evidence.
 *
 * The exit code is 1 when anything failed, so a caller alerts without parsing text.
 * A transport failure is reported as such and never recorded as an artifact: "the
 * account is absent" is a fact about the chain, and claiming it after a timeout
 * would be inventing evidence.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { PublicKey } from "@solana/web3.js";

import {
  buildArtifact,
  dataByteLengthOf,
  discriminatorOf,
} from "../core/registry/evidence-artifact.ts";
import { buildRecord, isCaptureRecord, wouldWeakenClusterProof } from "../core/registry/capture-record.ts";
import { isGenesisHashShaped, isTrustedGenesisHash } from "../core/registry/genesis-proof.ts";
import { sha256 } from "../adapters/storage/sha256.ts";
import { readJsonFile, writeJsonFile } from "../adapters/storage/evidence-writer.ts";
import { getAccountInfo, getGenesisHash } from "../adapters/solana/get-account-info.ts";
import { GENESIS_HASHES, readTarget, redactEndpoint } from "../adapters/solana/rpc-target.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ENV_PATH = path.join(ROOT, ".env");
const DEFAULT_OUT = path.join(ROOT, "data", "capture");
const DEFAULT_ADDRESSES = path.join(ROOT, "config", "registry-candidates.json");
const BPF_LOADER = "BPFLoaderUpgradeab1e11111111111111111111111";
const TIMEOUT_MS = 30_000;

try {
  process.exitCode = await run();
} catch (error) {
  console.error(`capture aborted: ${describe(error)}`);
  process.exitCode = 1;
}

async function run() {
  if (existsSync(ENV_PATH)) process.loadEnvFile(ENV_PATH);

  const options = parseArgs(process.argv.slice(2));
  const target = readTarget(options.cluster, process.env);
  if (!target.ok) throw new Error(target.detail);

  const genesisHash = await readGenesisHash(target.target);
  const candidates = readCandidates(options.addresses);

  // Fail closed before any account is read or any file is written.
  const refusal = refuseUnprovableForce(candidates, genesisHash, options);
  if (refusal !== null) {
    console.error(`refused  ${refusal}`);
    console.error(`nothing was written; ${options.out} is unchanged`);
    return 1;
  }

  const summary = await captureAll(candidates, target.target, genesisHash, options);

  report(summary, options);

  // Exit 1 only when something failed or when nothing at all was recorded. A run where
  // every entry was skipped recorded nothing *new*, but it also did not fail: the
  // directory already holds the evidence and the guard declined to replace it. That is
  // a successful no-op, and exiting 1 would make a cron alert on a healthy state.
  return summary.failed > 0 || summary.ok + summary.skipped === 0 ? 1 : 0;
}

/**
 * A reason this whole run must not start, or `null` when it may.
 *
 * ## Why the check is per-run and not per-record
 *
 * `regressionOf` asks the same question, but only after an account has been read, and
 * only for the record it is about to replace. That leaves two gaps the Phase 10.4.1
 * audit measured the shape of: the run still spends network calls on a capture it will
 * refuse, and — more importantly — a *transient* genesis failure can present itself
 * per-record, so the outcome depends on which record was reached first. Asking once,
 * before anything is read or written, makes the refusal deterministic and cheap.
 *
 * ## Why this refuses rather than warns
 *
 * Without a measured genesis hash, every record this run would write carries
 * `genesisHash: null`, and `--force` would replace records that prove their cluster
 * with records that cannot. That is the exact downgrade `wouldWeakenClusterProof`
 * exists to prevent, so a run that cannot measure must not begin. The operator can
 * still replace a specific file by deleting it, which is the explicit act the guard is
 * meant to require.
 *
 * ## Why it only applies with `--force`
 *
 * A first capture into an empty directory loses nothing by having no cluster proof: the
 * record says `unknown` and the verifier blocks, which is the honest outcome and is
 * already reported. It is *replacement* that destroys a proof.
 */
function refuseUnprovableForce(candidates, genesisHash, options) {
  if (!options.force) return null;
  if (genesisHash !== null) return null;

  const out = options.out;
  const wouldReplace = candidates.some((candidate) => isCaptureRecord(readJsonFile(out, `${candidate.id}.record.json`)));

  if (!wouldReplace) return null;

  return "genesis hash could not be measured, so a --force recapture would replace records that prove their cluster with ones that cannot";
}

/**
 * The network's own identity, read once per run.
 *
 * ## Why once, and not once per account
 *
 * The genesis hash is a constant for a given endpoint; re-reading it per account would
 * multiply the request count for no extra proof. If the endpoint were load-balanced
 * across networks — which would be a broken provider — a single read would miss it,
 * and that residual is stated rather than hidden.
 *
 * ## Why a failure is a warning, not an abort
 *
 * The account reads are still worth performing and recording. What is lost is the
 * cluster proof, and the record says `genesisHash: null` so the verifier reports
 * `cluster-genesis` as `unknown` and blocks. A missing proof must not silently become
 * an assumed one.
 *
 * ## Why a *well-formed but unrecognised* hash is also a warning
 *
 * `getGenesisHash` returns whatever string the endpoint put in `result`. An endpoint
 * on a chain this build does not know — or a proxy answering nonsense in the right
 * shape — yields a hash that is syntactically perfect and names no network we trust.
 * Recording it as a measurement would be recording a claim we cannot check, so it is
 * downgraded to `null` with its own warning. The value is not stored: a reader cannot
 * be asked to tell a trusted hash from a merely plausible one.
 */
async function readGenesisHash(target) {
  const result = await getGenesisHash({ target, timeoutMs: TIMEOUT_MS, fetchImpl: fetch });
  if (!result.ok) {
    console.log(`warn     genesis hash unavailable (${result.detail}); cluster will verify as unknown`);
    return null;
  }

  const trusted = Object.values(GENESIS_HASHES);
  if (!isTrustedGenesisHash(result.genesisHash, trusted)) {
    const shape = isGenesisHashShaped(result.genesisHash) ? "well-formed but unrecognised" : "malformed";
    console.log(`warn     genesis hash is ${shape}; cluster will verify as unknown`);
    return null;
  }

  return result.genesisHash;
}

/**
 * Parses the flags. Unknown flags are refused rather than ignored: a typo like
 * `--adresses` would otherwise silently fall back to the default list and capture
 * the wrong accounts, which is worse than not running.
 */
function parseArgs(argv) {
  const known = ["--cluster", "--out", "--addresses", "--commitment", "--force"];
  const options = {
    cluster: "mainnet-beta",
    out: DEFAULT_OUT,
    addresses: DEFAULT_ADDRESSES,
    commitment: "confirmed",
    force: argv.includes("--force"),
  };

  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (flag === "--force") continue;
    if (!known.includes(flag)) throw new Error(`unknown flag ${flag}. Known: ${known.join(", ")}`);

    const value = argv[index + 1];
    if (typeof value !== "string" || value.startsWith("--")) {
      throw new Error(`${flag} needs a value`);
    }
    options[flag.slice(2)] = value;
    index += 1;
  }

  if (!["processed", "confirmed", "finalized"].includes(options.commitment)) {
    throw new Error(`--commitment must be processed, confirmed or finalized`);
  }
  options.out = path.resolve(options.out);
  options.addresses = path.resolve(options.addresses);

  return options;
}

/** Reads the explicit candidate list. An empty list is an error, not a no-op run. */
function readCandidates(filePath) {
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(filePath, "utf8"));
  } catch (error) {
    throw new Error(`could not read ${filePath}: ${describe(error)}`);
  }

  const captures = parsed?.captures;
  if (!Array.isArray(captures) || captures.length === 0) {
    throw new Error(`${filePath} has no captures array`);
  }

  return captures.map((entry, index) => candidateOf(entry, index));
}

function candidateOf(entry, index) {
  const where = `captures[${index}]`;
  const address = entry?.address;
  const kind = entry?.kind;

  if (typeof address !== "string" || address === "") throw new Error(`${where}.address is missing`);
  if (kind !== "pool-selector" && kind !== "program-deployment") {
    throw new Error(`${where}.kind must be pool-selector or program-deployment`);
  }

  return {
    address,
    kind,
    id: typeof entry.id === "string" ? entry.id : `ev-${address.slice(0, 8)}`,
    label: typeof entry.label === "string" ? entry.label : address.slice(0, 8),
    // For a deployment, the account to read is the programdata PDA, derived from the
    // program id. Deriving it is not inventing it: the derivation is the loader's own
    // rule and a verifier can repeat it.
    readAddress: kind === "program-deployment" ? programDataAddress(address) : address,
  };
}

/**
 * The programdata address of an upgradeable program.
 *
 * `findProgramAddressSync([programId], BPFLoaderUpgradeab1e…)` is the loader's
 * documented derivation, not a guess. A malformed program id is refused by name.
 */
function programDataAddress(programId) {
  try {
    const [address] = PublicKey.findProgramAddressSync(
      [new PublicKey(programId).toBuffer()],
      new PublicKey(BPF_LOADER),
    );
    return address.toBase58();
  } catch (error) {
    throw new Error(`cannot derive programdata address for ${programId}: ${describe(error)}`);
  }
}

/** Captures every candidate, isolating failures. */
async function captureAll(candidates, target, genesisHash, options) {
  const summary = { ok: 0, failed: 0, skipped: 0, rows: [], capturedAt: new Date().toISOString() };

  for (const candidate of candidates) {
    const row = await captureOne(candidate, target, genesisHash, options);
    summary[row.status] += 1;
    summary.rows.push(row);
    console.log(`${row.status.padEnd(8)}${candidate.label}  ${row.detail}`);
  }

  return summary;
}

/**
 * One candidate: read, normalise, write.
 *
 * The artifact and the record are written as two files. The artifact is what the
 * registry contract reads; the record is what a reviewer audits. Writing the record
 * only after the artifact succeeded means a record always names a file that exists.
 */
async function captureOne(candidate, target, genesisHash, options) {
  const result = await getAccountInfo({
    target,
    address: candidate.readAddress,
    commitment: options.commitment,
    timeoutMs: TIMEOUT_MS,
    fetchImpl: fetch,
  });

  if (!result.ok) {
    // `absent` and `malformed` are facts about the chain and are recorded as such.
    // `transport` and `rpc` are infrastructure and are never turned into evidence.
    return failure(candidate, result.kind, result.detail);
  }

  const observation = result.observation;
  const observedAt = new Date().toISOString();
  const artifact = buildArtifact(observation, {
    id: candidate.id,
    kind: candidate.kind,
    network: target.cluster,
    commitment: options.commitment,
    observedAt,
  });
  const record = buildRecord(
    recordInputOf(candidate, observation, target, genesisHash, options, observedAt),
    artifact,
    sha256,
  );

  return writeBoth(candidate, artifact, record, options);
}

function recordInputOf(candidate, observation, target, genesisHash, options, observedAt) {
  // A programdata account is a loader blob: no Anchor discriminator, no layout
  // `space`, and 1.7–13.3 MB of base64 that R35 hashes as text and never decodes.
  // Measuring it would answer a question the contract does not ask.
  const shape =
    candidate.kind === "program-deployment"
      ? { discriminator: null, dataByteLength: null }
      : {
          discriminator: discriminatorOf(observation.data),
          dataByteLength: dataByteLengthOf(observation.data),
        };

  return {
    id: candidate.id,
    kind: candidate.kind,
    network: target.cluster,
    capturedAt: new Date().toISOString(),
    observedAt,
    sourceIdentity: {
      cluster: target.cluster,
      genesisHash,
      endpointHost: redactEndpoint(target.endpoint),
      authentication: target.auth === null ? "public" : "authenticated",
    },
    request: {
      method: "getAccountInfo",
      address: observation.address,
      commitment: options.commitment,
      encoding: "base64",
    },
    artifactPath: `${candidate.id}.json`,
    owner: observation.owner,
    space: observation.space,
    ...shape,
  };
}

/**
 * Writes the artifact then the record, both refusing to replace an existing file.
 *
 * If the artifact write is refused as `exists`, the record is not attempted: a
 * record naming an artifact this run did not write would misrepresent the directory.
 *
 * An `exists` refusal is reported as **skipped**, not as a failure. Nothing went
 * wrong — the directory already holds an observation and the tool declined to
 * replace it, which is the guard doing its job. Counting that as a failure would
 * make a second run of an unchanged capture look like a broken run, and a reader
 * would go looking for a network problem that does not exist.
 */
/**
 * Writes the artifact then the record, both refusing to replace an existing file.
 *
 * If the artifact write is refused as `exists`, the record is not attempted: a
 * record naming an artifact this run did not write would misrepresent the directory.
 *
 * An `exists` refusal is reported as **skipped**, not as a failure. Nothing went
 * wrong — the directory already holds an observation and the tool declined to
 * replace it, which is the guard doing its job. Counting that as a failure would
 * make a second run of an unchanged capture look like a broken run, and a reader
 * would go looking for a network problem that does not exist.
 *
 * ## Why a `--force` write can still be refused
 *
 * A deliberate replacement must not *weaken* what it replaces. If this run could not
 * measure the genesis hash, its record cannot support a cluster claim, and writing it
 * over a record that could would silently downgrade the evidence while reporting
 * success. A measurement found exactly that: a transient genesis failure during a
 * `--force` recapture replaced ten good records with ten that verified as `unknown`.
 *
 * So the incoming record is compared to the one on disk first. A replacement is
 * refused when it drops a proof the stored record has. The operator can still force it
 * by removing the file, which is a decision they must make explicitly rather than one
 * this tool makes for them.
 */
function writeBoth(candidate, artifact, record, options) {
  const regressed = regressionOf(candidate, record, options);
  if (regressed !== null) return { status: "failed", label: candidate.label, detail: regressed };

  const artifactWrite = writeJsonFile({
    dir: options.out,
    name: `${candidate.id}.json`,
    value: artifact,
    force: options.force,
  });
  if (!artifactWrite.ok) return writeFailure(candidate, artifactWrite);

  const recordWrite = writeJsonFile({
    dir: options.out,
    name: `${candidate.id}.record.json`,
    value: record,
    force: options.force,
  });
  if (!recordWrite.ok) return writeFailure(candidate, recordWrite);

  return {
    status: "ok",
    label: candidate.label,
    detail: detailOf(candidate, record),
  };
}

/**
 * A reason this write would lose a proof the stored record already has, or `null`.
 *
 * Only `--force` is checked, because only `--force` can reach a stored record at all.
 * The comparison is deliberately narrow: it asks whether the **cluster proof** is
 * being dropped, not whether any field differs. A recapture legitimately changes
 * bytes, timestamps and digests; losing the genesis hash is not a legitimate change.
 *
 * The trusted set is passed through rather than assumed, so this guard and
 * `refuseUnprovableForce` agree about what "proves" means. Two notions of proof in one
 * script would be a guard that can be satisfied by editing the weaker one.
 */
function regressionOf(candidate, record, options) {
  if (!options.force) return null;

  const stored = readJsonFile(options.out, `${candidate.id}.record.json`);
  if (!isCaptureRecord(stored)) return null;
  if (!wouldWeakenClusterProof(stored, record, Object.values(GENESIS_HASHES))) return null;

  return "refusing to replace a record that proves its cluster with one that does not; retry, or remove the file to force it";
}

/** The one-line description of what was captured, by evidence kind. */
function detailOf(candidate, record) {
  if (candidate.kind === "program-deployment") {
    // Programdata is not decoded: R35 hashes its base64 text. Saying "undecodable"
    // would describe a failure that did not happen.
    return `${record.space ?? "?"} bytes of programdata, owner ${record.owner}`;
  }

  const bytes = record.dataByteLength === null ? "unmeasured" : `${record.dataByteLength} bytes`;
  return `${bytes}, owner ${record.owner}, discriminator ${record.discriminator ?? "none"}`;
}

function writeFailure(candidate, outcome) {
  if (outcome.reason === "exists") {
    return { status: "skipped", label: candidate.label, detail: "already captured; pass --force to replace" };
  }

  return { status: "failed", label: candidate.label, detail: `io: ${outcome.detail}` };
}

function failure(candidate, reason, detail) {
  return { status: "failed", label: candidate.label, detail: `${reason}: ${detail}` };
}

/**
 * The run summary.
 *
 * Written to stdout only. It names counts and per-candidate outcomes, and never the
 * endpoint: `redactEndpoint` is applied by the adapter and the raw URL is not in
 * scope here at all.
 */
function report(summary, options) {
  console.log("");
  console.log(`captured ${summary.ok}, skipped ${summary.skipped}, failed ${summary.failed} (cluster ${options.cluster})`);
  console.log(`output   ${path.relative(ROOT, options.out).split(path.sep).join("/")}`);
  if (summary.ok === 0 && summary.skipped === 0) {
    console.log("nothing was captured; this run recorded no evidence");
  }
  if (summary.skipped > 0) {
    console.log("skipped entries already exist and were left untouched; use --force to replace them");
  }
  if (summary.failed > 0) {
    console.log("failures above are infrastructure or absence findings, not classifications");
  }
}

function describe(error) {
  return error instanceof Error ? error.message : String(error);
}
