/**
 * The production `RunSimulationDeps`, built from the instance's environment.
 *
 * ## What this file is for
 *
 * `runSimulation` needs several things it must not obtain for itself: a snapshot reader, a
 * hasher, a clock, an id source, the engine config, the committed evidence, and the
 * deployment's authorization policies. Here they are supplied by the process, and the
 * browser is not consulted about any of them.
 *
 * ## Why the deployment policies are validated here, at startup
 *
 * A policy that is present but malformed is a deployment mistake, and the only way an
 * operator learns it did not take is a configuration refusal that names the variable. So
 * each policy is resolved to a value-or-error **before** any request is handled: a bad
 * `AMBANG_MIN_COMMITMENT_LEVEL` returns a 503 rather
 * than silently disabling the check it was meant to enable. Absence is different — it means
 * the deployment has not opted into that policy, which each rule treats as its own case.
 *
 * ## Why the resolved policies are merged into the registry before hashing
 *
 * See `freshness-policy.ts`. In short: `classify` hashes the whole registry, so a policy
 * merged before the gate is bound to `registryHash` and therefore to every receipt issued
 * under it. Merging after would let two runs share a digest under different policies.
 *
 * ## Why the clock is `new Date()` and not the request
 *
 * Phase 3.12 H5. `asOf` decides whether evidence has expired, so a caller that could set it
 * could revive expired evidence by asking for a run "as of" last month. The instant is read
 * here, once per request, from the process clock.
 */
import { randomUUID } from "node:crypto";

import { sha256 } from "../../adapters/storage/sha256.js";
import { readRegistrySource } from "../../adapters/storage/registry-reader.js";
import { readSnapshot } from "../../adapters/storage/snapshot-reader.js";
import { deriveProgramAddress } from "../../adapters/solana/program-address.js";
import { isCluster } from "../../adapters/solana/rpc-target.js";
import { loadConfig } from "../../config/load-config.js";
import { resolveFreshnessPolicy } from "./config.js";
import { resolveCommitmentPolicy } from "./commitment-policy.js";
import { resolveProviderPolicy } from "./provider-policy.js";
import { applyDeploymentPolicies } from "./freshness-policy.js";
import { resolveTrustConfig } from "./trust-anchor-config.js";
import { buildGenesisReader } from "./genesis-reader.js";
import type { GateEvidence } from "../gate-run.js";
import type { FreshnessPolicy } from "../../core/registry/freshness-policy.js";
import type { RunSimulationDeps } from "../run-simulation.js";

/** What the boundary needs from its deployment, as values rather than globals. */
export type SimulationEnv = {
  /** Absolute path to the directory holding `registry/`, `evidence/`, `snapshots/`. */
  readonly dataDir: string;
  /**
   * R36: the approved pool-account freshness limit in whole days. `undefined`/`null`/`""`
   * means "no policy supplied", which leaves the registry's own map in force and lets R36
   * refuse every pool — fail-closed.
   */
  readonly maxEvidenceAgeDays?: unknown;
  /**
   * R36: the approved program-deployment freshness limit in whole days.
   *
   * Required alongside `maxEvidenceAgeDays`: R36's policy names both evidence kinds, and a
   * partial policy is a malformed one. Supplying only the pool limit leaves program evidence
   * bounded by nothing but R35's digest comparison, which bounds identity and not currency.
   */
  readonly programEvidenceAgeDays?: unknown;
  /**
   * R36: the clock-skew allowance in whole seconds.
   *
   * Required alongside the two limits, and legitimately zero: it bounds evidence dated in the
   * *future*, which every positive age limit would otherwise accept because its age is negative.
   */
  readonly clockSkewSeconds?: unknown;
  /**
   * C-9: the minimum acceptable RPC commitment level. Absent means the policy is not in
   * force; a malformed value is a configuration error (503).
   */
  readonly minCommitmentLevel?: unknown;
  /**
   * P2-e: a comma-separated list of approved provider hosts. Absent means the policy is not
   * in force; a malformed value is a configuration error (503).
   */
  readonly approvedProviders?: unknown;
  /**
   * R49: the public keys the deployment trusts to sign a registry manifest.
   *
   * ## Why this arrives from the environment and never from the repository
   *
   * The whole value of the anchor is that it is *not* in the tree it protects. A public key
   * committed beside `data/registry/registry.json` would be rewritable by whoever rewrote the
   * registry, so the signature would verify and prove nothing (the Model 1 defect rejected in
   * `docs/PHASE_10_9_6_9_TRUST_ROOT_DECISION.md`).
   *
   * The variable is read here, at startup, and the value never leaves this process. Absence is
   * not "no policy": it means the deployment cannot authorise any run, and R49 refuses every
   * pool by name.
   */
  readonly trustedRegistryKeys?: unknown;
  /**
   * R49: where the signed manifest lives, as an absolute path.
   *
   * It should live outside `data/registry/`, because a manifest stored beside the registry is
   * protected by nothing more than the registry was. Absence refuses at R49.
   */
  readonly registryManifestPath?: unknown;
  /**
   * R49: where the revocation list lives, as an absolute path.
   *
   * Optional, because a deployment that has withdrawn no key has nothing to list. When the path
   * is *set* it must resolve and parse: an operator who configured a list and then lost it has
   * silently un-revoked every key on it, which is worse than never having configured one.
   */
  readonly registryRevocationsPath?: unknown;
  /**
   * R50: the cluster the deployment declares. Absent or unrecognised refuses at R50 rather
   * than defaulting to mainnet — a default would be the deployment declaring a cluster nobody
   * chose, which is exactly the misconfiguration the check exists to catch.
   */
  readonly cluster?: unknown;
  /**
   * R50: the RPC environment the genesis measurement uses.
   *
   * Passed as a record rather than as three scalars because `readTarget` already takes one —
   * the same shape `capture-evidence.mjs` supplies — so the runtime and the capture tool
   * cannot disagree about which variable names the endpoint. It is a record and not
   * `process.env` by reference so a test can supply one without touching global state.
   */
  readonly rpcEnv?: Readonly<Record<string, string | undefined>>;
};

/** A built dependency set, or the reason it could not be built. */
export type DepsOutcome =
  | { readonly ok: true; readonly deps: RunSimulationDeps }
  | { readonly ok: false; readonly reason: string };

/**
 * Builds the deps, or explains why it cannot.
 *
 * Every failure here is one an operator must fix, reported as a value so the route can
 * answer 503 with a sentence instead of a stack trace.
 */
export function createSimulationDeps(env: SimulationEnv): DepsOutcome {
  const config = readConfigOrNull();
  if (!config.ok) return config;

  const policies = resolvePolicies(env);
  if (!policies.ok) return policies;

  const trust = resolveTrustConfig({
    trustedRegistryKeys: env.trustedRegistryKeys,
    registryManifestPath: env.registryManifestPath,
    revocationListPath: env.registryRevocationsPath,
  });
  if (!trust.ok) return { ok: false, reason: trust.reason };

  // R50: an absent or unrecognised cluster is a configuration refusal, not a default. A
  // default would be the deployment declaring a cluster nobody chose, which is exactly the
  // misconfiguration the runtime check exists to catch.
  if (!isCluster(env.cluster)) {
    return {
      ok: false,
      reason: `AMBANG_CLUSTER must be one of mainnet-beta, devnet, testnet (got ${describe(env.cluster)}).`,
    };
  }

  return {
    ok: true,
    deps: {
      readSnapshot: (pool, date) => readSnapshot(env.dataDir, pool, date),
      hasher: sha256,
      now: () => new Date().toISOString(),
      newId: () => randomUUID(),
      engineVersion: config.value.version,
      config: config.value,
      readEvidence: evidenceReader(env, policies.value),
      deriveProgramAddress,
      trust: trust.trust,
      readGenesis: buildGenesisReader({ cluster: env.cluster, rpcEnv: env.rpcEnv ?? {} }),
      cluster: env.cluster,
    },
  };
}

/** The policy values, once each resolver has agreed they are usable. */
type PolicyValues = {
  readonly freshnessPolicy: FreshnessPolicy | null;
  readonly minCommitmentLevel: string | null;
  readonly approvedProviders: readonly string[] | null;
};

/**
 * Every supplied policy, or the first one that is present and malformed.
 *
 * Presence is checked here rather than left to each rule because a *typo* in a policy
 * variable must not read as "policy not supplied": both would refuse, but only one sends an
 * operator back to the variable they meant to set.
 */
function resolvePolicies(
  env: SimulationEnv,
): { readonly ok: true; readonly value: PolicyValues } | { readonly ok: false; readonly reason: string } {
  const freshness = resolveFreshnessPolicy({
    poolSelectorDays: env.maxEvidenceAgeDays,
    programDeploymentDays: env.programEvidenceAgeDays,
    clockSkewSeconds: env.clockSkewSeconds,
  });
  if (!freshness.ok) return { ok: false, reason: freshness.reason };

  const commitment = resolveCommitmentPolicy(env.minCommitmentLevel);
  if (!commitment.ok) return { ok: false, reason: commitment.reason };

  const provider = resolveProviderPolicy(env.approvedProviders);
  if (!provider.ok) return { ok: false, reason: provider.reason };

  return {
    ok: true,
    value: {
      freshnessPolicy: freshness.policy,
      minCommitmentLevel: commitment.level,
      approvedProviders: provider.providers,
    },
  };
}

/** The evidence reader, with every supplied policy merged before the gate hashes it. */
function evidenceReader(env: SimulationEnv, policies: PolicyValues): () => GateEvidence {
  return () => applyDeploymentPolicies(readRegistrySource(env.dataDir), policies);
}

/** The engine config, or the sentence explaining that it could not be read. */
function readConfigOrNull():
  | { readonly ok: true; readonly value: ReturnType<typeof loadConfig> }
  | { readonly ok: false; readonly reason: string } {
  try {
    return { ok: true, value: loadConfig() };
  } catch (error) {
    return {
      ok: false,
      reason:
        "The engine configuration could not be read, so no simulation can be authorized. " +
        `(${error instanceof Error ? error.message : String(error)})`,
    };
  }
}

/** A value as a short description, for a refusal sentence. Never echoes a secret: clusters are not. */
function describe(value: unknown): string {
  if (value === undefined || value === null || value === "") return "nothing";
  if (typeof value === "string") return `"${value}"`;

  return typeof value;
}
