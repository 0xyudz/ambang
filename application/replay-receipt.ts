/**
 * Replay: rebuilding a receipt's hash from the receipt and a re-run of the engine.
 *
 * ## The one property this module exists to guarantee
 *
 * **Replay cannot mint a receipt.** Not "does not", not "is not supposed to" —
 * cannot, because the return type has nowhere to put one:
 *
 *     ReplayOutcome =
 *         { kind: "recomputed"; shape; resultHash }
 *       | { kind: "malformed"; problems }
 *
 * There is no `resultId`, no `createdAt`, no `pool`, no `params`. A caller holding
 * a `ReplayOutcome` has a hash and a shape name, and that is all. Phase 3.12 §3.1
 * measured this: the key set of the return value is exactly `kind,resultHash,shape`.
 *
 * ## Why each replay function takes one argument
 *
 * Neither accepts an `Authorization`. There is no parameter through which a fresher
 * classification could be substituted, so a legacy receipt cannot be *upgraded* to
 * an issued one by calling replay with a better argument. Phase 3.12 measured both
 * arities as 1.
 *
 * ## Why each refuses the other's shape
 *
 * `recomputeLegacyReceipt` given a v2 receipt returns
 * `malformed/not-a-legacy-receipt:v2`, and the reverse likewise. Without that, a
 * caller could hand a v2 receipt to the legacy path and get a legacy hash back —
 * which is a receipt that verifies under a contract it was not issued under.
 *
 * ## Why `recomputeReceipt` dispatches rather than builds
 *
 * It exists so the two verifiers cannot disagree about which shape a receipt is.
 * It reads the shape once, then delegates. It never assembles a payload itself, so
 * there is one place per shape where the payload is defined
 * (`core/receipt/receipt-payload.ts`) and one place that decides the shape.
 */
import { recomputeIssuedHash, recomputeLegacyHash } from "./receipt-hash.js";
import { readReceiptShape } from "../core/receipt/receipt-shape.js";
import { asAuthorization } from "../core/receipt/receipt-shape.js";
import type { Hasher } from "../core/hash/digest.js";
import type { ReceiptShape } from "../core/receipt/receipt-shape.js";
import type { SimParams } from "../core/types/sim-params.js";
import type { SimulateOutput } from "../core/types/simulate-io.js";

/**
 * A receipt as replay reads it: the fields it hashes, plus the shape marker and the
 * authorization when present.
 *
 * `authorization` is `unknown` rather than `Authorization` because this type
 * describes *parsed input*, which has not been trusted. The shape reader validates
 * it before any replay function narrows it.
 *
 * The index signature is deliberate. A caller hands in JSON it has not validated —
 * that is the whole point of `readReceiptShape` — so the type must not refuse an
 * object merely because it carries a key replay does not read. The shape reader is
 * what decides whether those extra keys are acceptable, and it refuses them.
 */
export type ReplayReceipt = {
  readonly engineVersion: string;
  readonly snapshotHash: string;
  readonly params: SimParams;
  readonly authorization?: unknown;
  /** P2-a. `unknown` for the same reason as `authorization`: parsed, not yet trusted. */
  readonly configDigest?: unknown;
  readonly [key: string]: unknown;
};

/** What replay can return. No receipt fields exist in either variant. */
export type ReplayOutcome =
  | {
      readonly kind: "recomputed";
      readonly shape: "legacy" | "v2";
      readonly resultHash: string;
    }
  | { readonly kind: "malformed"; readonly problems: readonly string[] };

/** The input both replay functions and the dispatcher take. Exactly one argument. */
export type ReplayInput = {
  readonly receipt: ReplayReceipt;
  readonly result: SimulateOutput;
  readonly hasher: Hasher;
};

/**
 * Replays a legacy receipt.
 *
 * Takes the authorization from nowhere, because a legacy receipt has none and the
 * legacy payload does not cover one. Passing a v2 receipt here is refused rather
 * than quietly hashed with the wrong payload.
 */
export function recomputeLegacyReceipt(input: ReplayInput): ReplayOutcome {
  const shape = readReceiptShape(input.receipt);
  if (shape.kind !== "legacy") return refused(`not-a-legacy-receipt:${shape.kind}`);

  return {
    kind: "recomputed",
    shape: "legacy",
    resultHash: recomputeLegacyHash({
      fields: {
        engineVersion: input.receipt.engineVersion,
        snapshotHash: input.receipt.snapshotHash,
        params: input.receipt.params,
        result: input.result,
      },
      hasher: input.hasher,
    }),
  };
}

/**
 * Replays an issued receipt.
 *
 * The authorization and the config digest are read **from the receipt**, which is what
 * makes both part of the claim: editing either changes the hash this function returns,
 * so the receipt stops matching itself. Neither can be supplied by the caller, so
 * replay cannot be used to launder a substituted config.
 */
export function recomputeIssuedReceipt(input: ReplayInput): ReplayOutcome {
  const shape = readReceiptShape(input.receipt);
  if (shape.kind !== "v2") return refused(`not-a-v2-receipt:${shape.kind}`);

  return {
    kind: "recomputed",
    shape: "v2",
    resultHash: recomputeIssuedHash({
      fields: {
        engineVersion: input.receipt.engineVersion,
        snapshotHash: input.receipt.snapshotHash,
        params: input.receipt.params,
        result: input.result,
        authorization: asAuthorization(input.receipt.authorization),
        configDigest: asConfigDigest(input.receipt.configDigest),
      },
      hasher: input.hasher,
    }),
  };
}

/**
 * The only entry point the two verifiers use.
 *
 * Dispatches on the shape and delegates; it never builds a payload. A malformed
 * receipt stops here, so neither shape-specific function has to repeat the key-set
 * checks.
 */
export function recomputeReceipt(input: ReplayInput): ReplayOutcome {
  const shape: ReceiptShape = readReceiptShape(input.receipt);
  if (shape.kind === "malformed") return { kind: "malformed", problems: shape.problems };
  if (shape.kind === "legacy") return recomputeLegacyReceipt(input);

  return recomputeIssuedReceipt(input);
}

function refused(problem: string): ReplayOutcome {
  return { kind: "malformed", problems: [problem] };
}

/**
 * Narrows a config digest for a caller that has already read the shape.
 *
 * The shape reader has validated its form, so this is the cast that follows a check
 * rather than one that replaces it — the same arrangement as `asAuthorization`. The
 * guard is kept because `readReceiptShape` is not the only way to reach this module
 * from untyped code, and a digest that is not a string must not be hashed as one.
 */
function asConfigDigest(value: unknown): string {
  if (typeof value !== "string" || !/^sha256:[0-9a-f]{64}$/.test(value)) {
    throw new Error("asConfigDigest: called on a config digest that was not validated first.");
  }

  return value;
}
