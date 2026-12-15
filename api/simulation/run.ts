/**
 * `POST /api/simulation/run`
 *
 * A Vercel Node.js function. Everything it does is delegate: the two environment
 * values it needs are read here and nowhere else, and the decision about what to
 * answer is made in `application/simulation-api/`, which `tsc` typechecks and
 * `vitest` drives.
 *
 * ## Why this file is a delegate, and what enforces that
 *
 * Before Phase 10.9.8 this comment said "any logic written here would be the one part of the
 * product with no type check and no test". The second half was accurate and the first was not
 * enforced by anything: `check-arch.mjs` never scanned `api/`, and `api/` was absent from
 * `tsconfig.json`'s include list. So the sentence described a hazard and named no fence.
 *
 * Both are now mechanical. `api/` is in `tsconfig`, so this file is typechecked like the rest
 * of the product, and `check-arch.mjs`'s `api delegation` check refuses any **value** import
 * that does not resolve into `application/`. A future edit that reached for `core/` or an
 * adapter would fail the architecture gate rather than pass review.
 *
 * ## Why this route exists at all
 *
 * Before it, the browser called `runSimulation` directly. That made the browser
 * the authority: it read the snapshot, it read the evidence, it computed the
 * authorization and it minted the receipt. A reader who modified the page, or who
 * posted to nothing at all because there was no endpoint, could obtain any of it.
 * The authorization was real code, but it ran in the same process as the party it
 * was supposed to constrain.
 *
 * Now the receipt can only be minted here. The browser may still compute a gate
 * for display, and it does — but the gate it computes is a courtesy that decides
 * whether to send a request, not a decision the server trusts.
 */
import { handleSimulation } from "../../application/simulation-api/handler.js";
import { resolveDataDir } from "../../application/simulation-api/config.js";

function handler(request: Request): Promise<Response> {
  return handleSimulation(request, {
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
