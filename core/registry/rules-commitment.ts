/**
 * R46 (C-9) — commitment enforcement, inside the classifier.
 *
 * ## Where the observed commitment comes from
 *
 * From the **artifact's own `request.commitment`**, which is the commitment the capture
 * actually requested and the node answered under. This rule runs after R13–R15, so the
 * artifact's bytes have already been hashed and compared to the digest the registry
 * records: an editor cannot change the commitment without also changing that digest.
 *
 * The evidence *record* has no `request` field at all — it carries `observedAt`,
 * `artifactPath` and `artifactDigest` — so the record cannot answer this question. Reading
 * the commitment from the record would have meant reading `undefined` and refusing every
 * pool, which is why the placement matters and not just the source.
 *
 * A value supplied by a client is not consulted anywhere in this chain.
 *
 * ## Why the policy lives in the registry, not the environment at call time
 *
 * R01 hashes the whole registry document. A policy merged into the registry *before* the
 * hash is therefore bound to `registryHash`, and `registryHash` is inside every
 * authorization and receipt. Reading `process.env` here instead would let two runs share
 * a `registryHash` while being authorized under different commitment policies, and a
 * receipt could not say which one it was issued under.
 *
 * ## The three states
 *
 * - policy absent → no enforcement (the deployment has not opted in)
 * - policy present but not a known level → refusal (a misspelt policy must not silently
 *   disable the check, exactly as R36 distinguishes "absent" from "invalid")
 * - policy present and valid → the observed level must be at least as strong
 *
 * ## What this does not establish
 *
 * That the node truly served the state at that commitment. The request is a claim the
 * capture made; nothing here can re-ask the node. This rule enforces the claim's
 * consistency with the deployment's minimum, which is the whole of what a stored
 * commitment can support.
 */
import { refusalOf } from "./rules.js";
import { isRecord, passed, stopped } from "./guards.js";
import type { Stage } from "./guards.js";
import type { LayoutContext } from "../types/registry.js";

/** The commitment levels, weakest to strongest. Order is the comparison. */
const LEVELS: Readonly<Record<string, number>> = {
  processed: 0,
  confirmed: 1,
  finalized: 2,
};

/** The only evidence kind that makes an RPC request with a commitment. */
const POOL_SELECTOR = "pool-selector";

/**
 * R46: the artifact's requested commitment meets the registry's minimum.
 *
 * Runs after R15 proved the artifact's digest, so the `request` read here is a value the
 * registry agreed to. It reads the **artifact**, not the evidence record.
 */
export function checkCommitmentPolicy(context: LayoutContext): Stage<LayoutContext> {
  if (context.evidence.kind !== POOL_SELECTOR) return passed(context);

  const required = requiredLevelOf(context.registry.minCommitmentLevel);
  if (required === "absent") return passed(context);
  if (required === "invalid") return stopped(refusalOf("R46", "min-commitment-level-malformed"));

  const observed = commitmentOf(context.artifact);
  if (observed === null) return stopped(refusalOf("R46", "commitment-not-recorded"));

  if (!meets(observed, required)) {
    return stopped(refusalOf("R46", `${observed}-below-${required}`));
  }

  return passed(context);
}

/**
 * The required level, or the reason there is none to apply.
 *
 * `absent` and `invalid` are kept distinct on purpose. A blank value is a deployment that
 * has not opted in; a value of the wrong shape is a deployment that believes it opted in
 * and did not. Collapsing them would let `"Confirmed"` (capital C) pass as "no policy"
 * and disable the check silently.
 */
function requiredLevelOf(value: unknown): string | "absent" | "invalid" {
  if (value === undefined || value === null) return "absent";
  if (typeof value !== "string") return "invalid";

  const trimmed = value.trim();
  if (trimmed === "") return "absent";

  return Object.hasOwn(LEVELS, trimmed) ? trimmed : "invalid";
}

/** The artifact's requested commitment, or `null` when it does not state a usable one. */
function commitmentOf(artifact: Readonly<Record<string, unknown>>): string | null {
  const request = artifact.request;
  if (!isRecord(request)) return null;

  const commitment = request.commitment;
  if (typeof commitment !== "string") return null;

  return Object.hasOwn(LEVELS, commitment) ? commitment : null;
}

/** Whether `observed` is at least as strong as `required`. */
function meets(observed: string, required: string): boolean {
  const observedRank = LEVELS[observed];
  const requiredRank = LEVELS[required];

  if (observedRank === undefined || requiredRank === undefined) return false;

  return observedRank >= requiredRank;
}
