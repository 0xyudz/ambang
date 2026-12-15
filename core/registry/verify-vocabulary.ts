/**
 * The vocabulary a verification is written in: what a check is, and how to read an
 * artifact that may be malformed in any of a dozen ways.
 *
 * ## Why this is separate from the checks themselves
 *
 * The eight checks in `verify-artifact.ts` are short and each says one thing. What is
 * not short is the defensive reading they all share: `response.result.value.data` is
 * four nested property accesses on a value that came off a filesystem, and any of
 * those four can be missing, `null`, an array or a string. Writing that out eight
 * times would make the checks unreadable and give eight chances to disagree about
 * what "the data field" means.
 *
 * So the reading lives here, once, and every check reads through it.
 *
 * ## Why every accessor returns `null` rather than throwing
 *
 * `classify` is total and never throws (Phase 3.12 §6.7), and this module is held to
 * the same standard for the same reason: a caller that catches broadly reads a
 * `TypeError` as "no answer" and continues. A verifier that crashed on a corrupt
 * artifact could not tell a reader whether the file was tampered with or merely
 * unreadable, and those are different findings.
 */
import { decodeBase64 } from "./account-bytes.js";
import { MAX_MEASURABLE_CHARACTERS } from "./evidence-artifact.js";
import { isRecord } from "./guards.js";

/** The number of leading bytes an Anchor discriminator occupies. Matches R23. */
export const DISCRIMINATOR_BYTES = 8;

/**
 * A check's answer. `unknown` is not a pass, and neither is `not-applicable`.
 *
 * ## Why three non-pass states and not one
 *
 * Phase 10.3 established this distinction for window observations and the reasoning
 * transfers exactly: "we did not ask this question" and "we asked and could not
 * tell" send a reader to different places. A programdata account has no layout
 * `space` to compare, so `account-size` is **not applicable** — reporting that as
 * `unknown` would suggest a measurement failed, and a reader would go looking for a
 * decoder bug that does not exist.
 *
 * Only `pass` counts as a pass. `not-applicable` is excluded from the verdict by
 * being *not applicable to this evidence kind*, never by being silently dropped: the
 * check is still reported, with its state named.
 */
export type CheckState = "pass" | "fail" | "unknown" | "not-applicable";

export type Check = {
  /** Stable identifier, so a report can be diffed across runs. */
  readonly id: string;
  readonly state: CheckState;
  /** One sentence a reader can act on. Never contains a credential. */
  readonly detail: string;
};

/**
 * What the caller independently expects a program's **deployment** to be.
 *
 * Used for two purposes, both of which compare the artifact against configuration rather than
 * against itself: `program-identity` (for a `program-deployment` artifact) and
 * `payload-authenticity` (for a `pool-selector` artifact, which reads only `programDataHash`).
 *
 * ## Why every field here is a caller input and not a reading of the artifact
 *
 * Phase 10.9.3 found `verify-evidence.mjs` building these values out of the record it was
 * checking: `address: record.request.address`, `expectedDigest: record.artifactDigest`.
 * A program-deployment record carries **no program id**, so the old verifier had nothing
 * else to reach for — and an artifact that was asked to confirm its own address duly did.
 *
 * So the expectation is keyed by program id in configuration, and the address to compare
 * against is *derived* from `programId` and `loaderProgramId` here. Both derivation inputs
 * are configuration, which is what makes the comparison a binding rather than a
 * restatement. Nothing in this type is read from the artifact under test.
 *
 * ## Why `programDataAddress` and `programDataHash` are both needed
 *
 * The address alone cannot bind identity, and Phase 10.9.3 measured why. Any expectation
 * has to be *selected* by something in the record, and the only selector available is the
 * address the artifact was requested against. So a forger who rewrites `request.address`
 * to another configured program's pinned address simply claims to be that program, and an
 * address-only check agrees with them — the selection and the claim are the same field.
 *
 * The payload digest breaks that circle. Configuration pins the bytes each program's
 * deployment should have, so claiming a different program's address means claiming its
 * digest too, and the substituted bytes no longer match. This is the same pair R35 uses
 * (`programs[id].programDataHash`), so the online and offline paths check the same two
 * facts and a divergence between them is a test failure rather than a silent gap.
 *
 * ## What the pinned digest does and does not establish
 *
 * It is fixed now, so any *later* substitution of different bytes fails — that is the
 * forward-looking property, and it is the one that matters for an artifact set that is
 * re-verified over time. It does not retroactively prove the captured bytes are the chain's
 * bytes today; nothing offline can (H1, and S2 for currency). The provenance of each pin is
 * recorded in the expectations file.
 */
export type ProgramExpectation = {
  /** The program whose deployment this artifact should be. The key, not a claim. */
  readonly programId: string;
  /** The loader that should own the programdata account, and the second derivation seed. */
  readonly loaderProgramId: string;
  /**
   * The programdata address the expectation file pins, when one is recorded.
   *
   * Cross-checked against the derivation rather than used in its place. Two independent
   * routes to one address mean a broken or substituted deriver is caught here instead of
   * silently producing an address that agrees with a forged artifact.
   */
  readonly programDataAddress: string | null;
  /**
   * `sha256` over the programdata payload **text**, as R35 compares it, or `null`.
   *
   * This is the value that stops a substituted artifact from choosing its own identity:
   * the address selects which program is being claimed, and this digest is what the claim
   * must then satisfy.
   */
  readonly programDataHash: string | null;
};

/** What the caller expects the artifact to describe. */
export type Expectations = {
  /** The address that should have been requested. */
  readonly address: string;
  /** The cluster the capture declared. */
  readonly cluster: string;
  /** The program that should own the account, or `null` when unasserted. */
  readonly expectedOwner: string | null;
  /** The expected account length, or `null` when unasserted. */
  readonly expectedSpace: number | null;
  /** The expected eight-byte discriminator as lowercase hex, or `null`. */
  readonly expectedDiscriminator: string | null;
  /** The digest the evidence record recorded, or `null` when no record names one. */
  readonly expectedDigest: string | null;
  /**
   * The evidence kind, which decides whether a layout shape is even asked about.
   *
   * A `program-deployment` account is a loader-owned blob. It has no Anchor
   * discriminator and no layout `space`; R35 hashes its base64 text and nothing
   * else. Asking a 13 MB programdata account for its discriminator would be
   * measuring something the contract never reads.
   */
  readonly kind: string | null;
  /**
   * The independently declared program identity for this artifact's owner.
   *
   * ## Two checks read this field, for two different kinds
   *
   * `program-identity` reads it for a `program-deployment` artifact: the address to compare
   * against is *derived* from `programId` and `loaderProgramId`, so the comparison is a
   * binding to configuration rather than a restatement of the record.
   *
   * `payload-authenticity` reads it for a `pool-selector` artifact, and reads only
   * `programDataHash`. That pin is the **anchor** for account-type authenticity: it is what
   * makes "this payload is a well-formed instance of the declared type" a claim about a
   * program whose bytes are fixed rather than a claim about eight copied bytes. The lookup is
   * by the account's *declared owner*, so an artifact cannot select its own anchor by naming
   * an owner of its choosing — claiming an owner means having to satisfy that owner's pin.
   *
   * ## Why the pool path anchors to a deployment and not to a payload digest
   *
   * Phase 10.9.4 measured why a pinned pool payload digest is the wrong contract: `Whirlpool`,
   * `PoolState` and `LbPair` are hot mutable, so reserves, `feeGrowth`, `liquidity` and tick
   * state move on every swap. A payload pin would be stale within seconds and would refuse
   * every honest re-capture. A program's deployed bytes are stable between upgrades, so a pin
   * there is meaningful — which is the same reason R35 uses one.
   *
   * ## What the anchor does and does not establish
   *
   * It establishes the account **type** on a pinned program. It does not establish that the
   * bytes are the account's state now (S2), and it does not establish who served them (H1).
   * Both sentences are in every report's `notEstablished`.
   *
   * `null` when the caller supplied none — which both checks report as `unknown` and therefore
   * block. It is never defaulted from the artifact.
   */
  readonly program: ProgramExpectation | null;
};

/** One named check, in the shape a report carries it. */
export function check(id: string, state: CheckState, detail: string): Check {
  return { id, state, detail };
}

/** `value` as a plain record, or `null` for `null`, an array or a scalar. */
export function asRecord(value: unknown): Readonly<Record<string, unknown>> | null {
  return isRecord(value) ? value : null;
}

/** `response.result.value` as a record, or `null` at any missing step. */
export function valueOf(artifact: unknown): Readonly<Record<string, unknown>> | null {
  const record = asRecord(artifact);
  if (record === null) return null;
  const response = asRecord(record.response);
  if (response === null) return null;
  const result = asRecord(response.result);

  return result === null ? null : asRecord(result.value);
}

/** `request` as a record, or `null`. */
export function requestOf(artifact: unknown): Readonly<Record<string, unknown>> | null {
  const record = asRecord(artifact);

  return record === null ? null : asRecord(record.request);
}

/** `response.result.value[field]` when it is a string, else `null`. */
export function valueString(artifact: unknown, field: string): string | null {
  const value = valueOf(artifact);
  if (value === null) return null;
  const found = value[field];

  return typeof found === "string" ? found : null;
}

/**
 * The decoded account bytes, or `null` for every reason there are none.
 *
 * Delegates to `decodeBase64`, the repository's only decoder, so a length measured
 * here is the same length R22 measures. A second decoder would be a second opinion
 * and two opinions are how a structural check becomes a coin flip.
 *
 * The size ceiling is applied before the call: an oversized payload returns `null`
 * here rather than throwing, so a verifier run over a programdata directory cannot
 * crash on the one account this repository does not decode.
 */
export function decodedOf(artifact: unknown): readonly number[] | null {
  const data = valueString(artifact, "data");
  if (data === null) return null;
  if (data.length > MAX_MEASURABLE_CHARACTERS) return null;

  return decodeBase64(data);
}
