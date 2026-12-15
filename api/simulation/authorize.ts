/**
 * `POST /api/simulation/authorize`
 *
 * A Vercel Node.js function. Everything it does is delegate: the environment values it needs
 * are read here and nowhere else, and the decision about what to answer is made in
 * `application/simulation-api/`, which `tsc` typechecks and `vitest` drives.
 *
 * ## Why this is a second route rather than a parameter on the first
 *
 * The browser needs the server's authorization *before* it can offer a Run control, and the
 * run route performs a run. Asking the run route "may I?" would simulate, mint a receipt and
 * discard it — work and an artifact for a question that precedes both. So the decision has its
 * own address, computed by the same `authorizeSimulation` the run uses.
 *
 * ## Why the environment contract is identical to the run route
 *
 * Because it must be. The decision is only authoritative if it is computed from the same
 * merged policy, the same trust anchor, the same cluster and the same clock the run will use.
 * A route that read a different subset of the environment would be a second opinion, which is
 * the defect this route exists to remove. The two files are kept in step by being the same
 * list; `tests/integration/r36-server-authority.test.ts` asserts they read the same variables.
 *
 * ## Why this file is a delegate, and what enforces that
 *
 * `api/` is in `tsconfig`, so this file is typechecked like the rest of the product, and
 * `check-arch.mjs`'s `api delegation` check refuses any **value** import that does not resolve
 * into `application/`. A future edit that reached for `core/` or an adapter would fail the
 * architecture gate rather than pass review.
 */
import { handleAuthorization } from "../../application/simulation-api/authorize.js";
import { resolveDataDir } from "../../application/simulation-api/config.js";

function handler(request: Request): Promise<Response> {
  return handleAuthorization(request, {
    dataDir: resolveDataDir(process.env, process.cwd()),
    // R36: the approved freshness policy. All three values are required together, because the
    // policy names both evidence kinds plus a skew allowance; a partial policy is refused by
    // name at startup rather than silently bounding only one kind. Absent means "no policy",
    // and R36 refuses every pool until an operator supplies it.
    maxEvidenceAgeDays: process.env.AMBANG_MAX_EVIDENCE_AGE_DAYS,
    programEvidenceAgeDays: process.env.AMBANG_PROGRAM_EVIDENCE_AGE_DAYS,
    clockSkewSeconds: process.env.AMBANG_CLOCK_SKEW_SECONDS,
    // C-9: the minimum acceptable RPC commitment level. Absent means "no policy".
    minCommitmentLevel: process.env.AMBANG_MIN_COMMITMENT_LEVEL,
    // P2-e: comma-separated approved provider hosts. Absent means "no policy".
    approvedProviders: process.env.AMBANG_APPROVED_PROVIDERS,
    // R49: the trusted registry signing keys, as a JSON array. Absent means the deployment
    // has provisioned no anchor, and R49 refuses every run by name — the correct state for a
    // repository that commits no key. These must be supplied from outside the tree; a key
    // committed beside the registry it protects would be rewritable by the same edit.
    trustedRegistryKeys: process.env.AMBANG_TRUSTED_REGISTRY_KEYS,
    // R49: where the signed manifest lives. It should be outside `data/registry/` for the
    // same reason: a manifest beside the registry is protected by nothing more.
    registryManifestPath: process.env.AMBANG_REGISTRY_MANIFEST_PATH,
    // R49: where the revocation list lives. Optional — a deployment that has withdrawn no key
    // has nothing to list — but when it is set the file must parse, because an operator who
    // configured a list and then lost it has silently un-revoked every key on it.
    registryRevocationsPath: process.env.AMBANG_REGISTRY_REVOCATIONS_PATH,
    // R50: the cluster this deployment claims. Absent or unrecognised is a configuration
    // refusal rather than a default, because a default would declare a cluster nobody chose.
    cluster: process.env.AMBANG_CLUSTER,
    // R50: the RPC variables the genesis measurement uses. Passed as a record rather than
    // read inside `application/`, so no module there depends on the ambient environment.
    rpcEnv: {
      SOLANA_RPC_URL: process.env.SOLANA_RPC_URL,
      SOLANA_RPC_AUTH_HEADER: process.env.SOLANA_RPC_AUTH_HEADER,
      SOLANA_RPC_AUTH_VALUE: process.env.SOLANA_RPC_AUTH_VALUE,
    },
  });
}

export default {
  fetch(request: Request): Promise<Response> {
    return handler(request);
  },
};
