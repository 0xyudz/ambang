/**
 * The promotion gate: a registry may only be written if a trusted key signed it.
 *
 * ## The defect this closes
 *
 * `scripts/registry-promote.mjs` writes `data/registry/registry.json` and `data/evidence/`.
 * Every rule R01–R48 is applied at *runtime*, over whatever bytes are committed — so the
 * promotion path was the one place a registry entered the tree without any of them being
 * consulted, and without anything establishing who authorised it. A forger with write access
 * to `data/capture-gen3/` could promote a fabricated capture set and the runtime would then
 * correctly verify a registry nobody had vouched for.
 *
 * R49 closes the runtime half: a run refuses unless a trusted key signed the committed
 * registry digest. That leaves the other half, which is what this module is: **the promotion
 * itself must be authorised**, so an unauthorised registry never reaches the tree and the
 * runtime's refusal is a backstop rather than the only defence.
 *
 * ## Why the gate is here and not inside the script
 *
 * `scripts/` is not in the test tree's habit of being unit-tested directly, and a decision
 * buried in a `main()` is a decision nobody can call. So the check is a function of values —
 * the registry about to be written, the anchor, the previous manifest — and the script only
 * supplies them and acts on the verdict. That is also what lets the *refusal* cases be tested
 * without spawning a process that writes to `data/`.
 *
 * ## What it does not establish
 *
 * That the captures are true. A valid signature over a fabricated registry is still a valid
 * signature (residual H1): the gate proves an operator holding the key approved these bytes,
 * not that the bytes describe the chain. Nor does it protect the key: an operator who signs a
 * forged registry has authorised it. The gate moves the trust question from "can I rewrite
 * this file" to "who holds the key", which is the only place it can honestly live.
 */
import {
  buildRegistryManifest,
  manifestDigest,
  verifyTrustedRegistry,
} from "../../core/registry/trust-anchor.ts";

/**
 * The verdict of a promotion attempt.
 *
 * `ok: false` carries a sentence an operator can act on, and `stage` names which half failed
 * so a reader can tell "your anchor is not provisioned" from "your registry is not signed".
 */
export function promotionGate(input) {
  const anchor = anchorProblems(input);
  if (anchor.length > 0) return { ok: false, stage: "anchor", problems: anchor };

  const manifest = input.manifest;
  if (!isObject(manifest)) {
    return {
      ok: false,
      stage: "manifest",
      problems: [
        "no signed registry manifest was supplied, so nothing authorises these bytes. " +
          "Promotion requires a manifest signed by a trusted operator key.",
      ],
    };
  }

  const verdict = verifyTrustedRegistry({
    registry: input.registry,
    manifest,
    trustedKeys: input.trustedKeys,
    verifySignature: input.verifySignature,
    hasher: input.hasher,
  });
  if (!verdict.ok) {
    return { ok: false, stage: "signature", problems: [`the manifest does not authorise this registry: ${verdict.reason}`] };
  }

  const chain = chainProblems(verdict, input.previousManifest);
  if (chain.length > 0) return { ok: false, stage: "chain", problems: chain };

  return { ok: true, registryDigest: verdict.registryDigest, keyId: verdict.keyId };
}

/**
 * The manifest to write, chained to whatever was published before.
 *
 * `previousManifestDigest` is computed from the *previous* manifest's signed body, not from
 * its signature, so an attacker cannot re-point a manifest at a different predecessor without
 * invalidating it. `null` means "this is the first manifest", which is a state an operator
 * reaches exactly once and which the chain check below refuses to let them re-enter.
 */
export function manifestForPromotion(input) {
  const { payload, message } = buildRegistryManifest({
    registryDigest: input.registryDigest,
    registryVersion: input.registryVersion,
    signedAt: input.signedAt,
    previousManifestDigest: input.previousManifestDigest,
    keyId: input.keyId,
  });

  return { payload, message };
}

/** True when the anchor is a non-empty key list and a callable verifier. */
function anchorProblems(input) {
  const problems = [];

  if (!Array.isArray(input.trustedKeys) || input.trustedKeys.length === 0) {
    problems.push(
      "no trusted registry key is provisioned, so a signature could not be checked. " +
        "Set AMBANG_TRUSTED_REGISTRY_KEYS to the operator's public key before promoting.",
    );
  }
  if (typeof input.verifySignature !== "function") {
    problems.push("no signature verifier is wired, so the manifest could not be checked.");
  }
  if (typeof input.hasher !== "function") {
    problems.push("no hasher is wired, so the registry digest could not be computed.");
  }

  return problems;
}

/**
 * The append-only chain, checked against the manifest currently published.
 *
 * Two rules, and both are refusals rather than warnings:
 *
 *   - A **re-published** manifest must chain to the one it replaces. An operator promoting a
 *     second registry who passes `null` would reset the chain, which is exactly what an
 *     attacker replacing the registry would do to make the edit look like a fresh start.
 *   - A manifest claiming a predecessor must **name the published one**. A digest that matches
 *     nothing in the tree is a chain to a document that does not exist here.
 *
 * When there is no published manifest (the first promotion) a `null` predecessor is correct
 * and a non-null one is a claim about a document nobody has.
 */
function chainProblems(verdict, previousManifest) {
  const previousDigest = previousManifestDigestOf(previousManifest);

  if (previousDigest === null) {
    return verdict.previousManifestDigest === null
      ? []
      : [
          `the manifest chains to ${verdict.previousManifestDigest}, but no manifest is published ` +
            "here to chain to.",
        ];
  }

  if (verdict.previousManifestDigest === null) {
    return [
      "a manifest is already published, so this one must chain to it by naming its digest in " +
        `previousManifestDigest. Expected ${previousDigest}.`,
    ];
  }
  if (verdict.previousManifestDigest !== previousDigest) {
    return [
      `the manifest chains to ${verdict.previousManifestDigest}, but the published manifest's ` +
        `digest is ${previousDigest}.`,
    ];
  }

  return [];
}

/** The published manifest's signed-body digest, or `null` when nothing is published. */
function previousManifestDigestOf(previousManifest) {
  if (!isObject(previousManifest) || typeof previousManifest.hasher !== "function") return null;

  return manifestDigest(previousManifest.hasher, previousManifest.manifest);
}

function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
