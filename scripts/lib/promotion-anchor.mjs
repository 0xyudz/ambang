/**
 * Reading the operator's trust anchor from the environment, for the promotion gate.
 *
 * ## Why this is a separate module
 *
 * `application/simulation-api/trust-anchor-config.ts` does the same job for the runtime, but
 * `scripts/` may not import `application/` (the layer rules forbid it, and rightly: a build
 * script that shared a module with the runtime could be changed to relax the runtime). So the
 * parsing is here, deliberately narrow, and the *contract* it feeds — `core/registry/
 * trust-anchor.ts` — is the same one the runtime uses. Two spellings of the environment, one
 * verification.
 *
 * ## Why the private key is read here and nowhere else
 *
 * Signing is the promotion script's only use of a private key, and it must not travel: it is
 * not written to a file, not put in a manifest, not printed, and not passed to any function
 * that could log it. It arrives in `AMBANG_REGISTRY_SIGNING_KEY`, is used to sign one message,
 * and is discarded when the process exits. The manifest it produces carries the *public* key
 * id, which is what the deployment provisions.
 *
 * ## Why an unprovisioned anchor is not an error
 *
 * This repository has no operator key and no channel to deliver one, so `readAnchor` returns
 * `ok: true` with empty keys and a null key — and the gate then refuses, naming the variable.
 * That is the honest state and it is what a run here should report: not "the script is
 * broken", but "provision a key". A *malformed* value is different and is reported as such,
 * because a typo in a key would otherwise look like a missing one.
 */

/** The env names this script reads. Nothing else in the repository reads the last one. */
export const ENV_TRUSTED_KEYS = "AMBANG_TRUSTED_REGISTRY_KEYS";
export const ENV_SIGNING_KEY = "AMBANG_REGISTRY_SIGNING_KEY";
export const ENV_MANIFEST = "AMBANG_REGISTRY_MANIFEST_PATH";

/**
 * The anchor, or the sentence naming what to fix.
 *
 * `keys` is empty and `signingKeyHex` is null when nothing is provisioned; the gate treats
 * both as refusals. `manifestPath` is where the previous manifest is read from and where the
 * new one is written, so a promotion is chained to what is already published.
 */
export function readAnchor(env) {
  const keys = parseKeys(env[ENV_TRUSTED_KEYS]);
  if (!keys.ok) return keys;

  const signingKeyHex = parseSigningKey(env[ENV_SIGNING_KEY]);
  if (!signingKeyHex.ok) return signingKeyHex;

  return {
    ok: true,
    keys: keys.keys,
    signingKeyHex: signingKeyHex.value,
    manifestPath: textOf(env[ENV_MANIFEST]),
  };
}

/** Parses the trusted-key list, strictly, as `application/simulation-api` does. */
function parseKeys(raw) {
  if (raw === undefined || raw === null || raw === "") return { ok: true, keys: [] };
  if (typeof raw !== "string") return { ok: false, reason: `${ENV_TRUSTED_KEYS} must be a JSON string.` };

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, reason: `${ENV_TRUSTED_KEYS} is not valid JSON.` };
  }

  if (!Array.isArray(parsed)) return { ok: false, reason: `${ENV_TRUSTED_KEYS} must be a JSON array.` };

  const keys = [];
  for (const entry of parsed) {
    if (typeof entry !== "object" || entry === null) return { ok: false, reason: malformedKey() };

    const { keyId, publicKeyHex } = entry;
    if (typeof keyId !== "string" || keyId === "") return { ok: false, reason: malformedKey() };
    if (typeof publicKeyHex !== "string" || !/^[0-9a-f]{64}$/.test(publicKeyHex)) {
      return { ok: false, reason: malformedKey() };
    }

    keys.push({ keyId, publicKeyHex });
  }

  return { ok: true, keys };
}

function malformedKey() {
  return (
    `${ENV_TRUSTED_KEYS} entries must be objects with a string keyId and a 64-hex publicKeyHex, ` +
    'e.g. [{"keyId":"ops-2026-01","publicKeyHex":"ab..."}].'
  );
}

/**
 * The signing seed, or `null` when absent.
 *
 * Absence is `ok: true` with `null` so the gate reports "no key provisioned" rather than a
 * parse failure. A present value that is not 32 bytes of lowercase hex is a mistake and is
 * reported here, before any signature is attempted.
 */
function parseSigningKey(raw) {
  if (raw === undefined || raw === null || raw === "") return { ok: true, value: null };
  if (typeof raw !== "string" || !/^[0-9a-f]{64}$/.test(raw)) {
    return {
      ok: false,
      reason: `${ENV_SIGNING_KEY} must be 32 bytes of lowercase hex (an ed25519 seed).`,
    };
  }

  return { ok: true, value: raw };
}

function textOf(value) {
  return typeof value === "string" && value !== "" ? value : null;
}
