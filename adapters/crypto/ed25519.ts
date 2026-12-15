/**
 * ed25519, as the two functions the trust anchor needs: sign and verify.
 *
 * ## Why this is an adapter
 *
 * A signature is curve arithmetic, and `core/` may not import `@noble/curves` — the same
 * rule that keeps the PDA deriver out of `core/registry/program-binding.ts`. The classifier
 * has to run unchanged in the browser, in the offline verifier and in a unit test, and a
 * `core/` that reached for a crypto library would run in exactly one of those.
 *
 * So the primitive lives here and `core/registry/trust-anchor.ts` receives it as a
 * function. That is also what makes the contract testable with a verifier that is *known*
 * to accept a forged signature: a test can prove the rule refuses one without needing a
 * key, and the real verifier can be tested separately for the honest case.
 *
 * ## Why synchronous
 *
 * `@noble/curves` ed25519 is synchronous, and that matters: `classify` is a total pure
 * function, and an `await` inside it would turn the whole authorization path into a
 * promise and change every caller. The runtime genesis check is the one thing on this path
 * that must be asynchronous, and it lives in `application/` where that is allowed.
 *
 * ## What this does not do
 *
 * It does not hold a key, read a key, or generate one. `sign` takes a private key the
 * caller already has, and nothing in this repository calls it except the promotion script
 * with a key supplied from the environment. `verify` is the only function the runtime and
 * the verifier use, and it holds nothing.
 */
import { ed25519 } from "@noble/curves/ed25519";

/** Lowercase hex, which is the only encoding the manifest contract accepts. */
const HEX = /^(?:[0-9a-f]{2})*$/;

/**
 * Verifies one signature, answering `false` for anything that is not a valid one.
 *
 * The three inputs arrive from a file, so each is checked before it reaches the curve
 * library: a wrong-length hex string, an odd-length one, or a non-hex character would
 * otherwise throw, and a throw at this point would be reported as "the verifier crashed"
 * rather than "the signature is not valid". Those are different findings, and the second
 * is the one that must fail closed.
 */
export function verifyEd25519(message: string, signatureHex: string, publicKeyHex: string): boolean {
  if (!HEX.test(signatureHex) || !HEX.test(publicKeyHex)) return false;

  const signature = bytesOf(signatureHex);
  const publicKey = bytesOf(publicKeyHex);
  if (signature === null || publicKey === null) return false;

  try {
    return ed25519.verify(signature, new TextEncoder().encode(message), publicKey);
  } catch {
    return false;
  }
}

/**
 * Signs one message, returning lowercase hex.
 *
 * Called only by the promotion script, with a private key the operator supplies from the
 * environment. It is here rather than in `scripts/` so signing and verification are the
 * same library with the same encoding: a signer that disagreed with the verifier about hex
 * case or message encoding would produce manifests that fail closed, which is at least
 * safe, but only after wasting an operator's afternoon.
 */
export function signEd25519(message: string, privateKeyHex: string): string {
  if (!HEX.test(privateKeyHex)) throw new Error("signEd25519: private key is not lowercase hex");

  const privateKey = bytesOf(privateKeyHex);
  if (privateKey === null || privateKey.length !== 32) {
    throw new Error("signEd25519: private key must be 32 bytes of hex (a seed)");
  }

  return hexOf(ed25519.sign(new TextEncoder().encode(message), privateKey));
}

/** The public key for a private seed, so an operator can print what they will provision. */
export function publicKeyOf(privateKeyHex: string): string {
  if (!HEX.test(privateKeyHex)) throw new Error("publicKeyOf: private key is not lowercase hex");

  const privateKey = bytesOf(privateKeyHex);
  if (privateKey === null || privateKey.length !== 32) {
    throw new Error("publicKeyOf: private key must be 32 bytes of hex (a seed)");
  }

  return hexOf(ed25519.getPublicKey(privateKey));
}

/** Hex to bytes, or `null` for an odd length or a non-hex character. */
function bytesOf(hex: string): Uint8Array | null {
  if (hex.length % 2 !== 0) return null;

  const out = new Uint8Array(hex.length / 2);
  for (let index = 0; index < out.length; index += 1) {
    const byte = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
    if (Number.isNaN(byte)) return null;
    out[index] = byte;
  }

  return out;
}

function hexOf(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
