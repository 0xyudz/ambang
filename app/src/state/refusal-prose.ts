/**
 * A refusal reason, in a reader's words.
 *
 * ## The defect this module fixes
 *
 * `core/registry/rules.ts` builds a refusal as `` `${reason}:${detail}` `` — a machine slug
 * such as `evidence-age-limit-unset:freshness-policy-malformed`. That is the right shape for
 * the classifier: the first half names the check, the second narrows it, and both are stable
 * identifiers a test can assert on.
 *
 * It is the wrong shape for a page. Intelligence rendered it verbatim:
 *
 *     Rule R36: evidence-age-limit-unset:freshness-policy-malformed.
 *
 * A reader is told that a rule fired and is then handed two hyphenated tokens. Neither says
 * what is missing, what it means, or what would fix it. The rule id is genuinely useful —
 * it is the handle for the Phase 3.12 table — so it stays; what changes is that the sentence
 * beside it is written in English.
 *
 * ## Why this is a translation and not a rewrite
 *
 * The classifier's slug is the only key that cannot drift: it is emitted by the code that
 * decides the refusal. So this module keys its table on the *whole* reason string the
 * classifier produced, and translates it. A reason this table does not know is returned
 * unchanged rather than replaced with a generic sentence — a translation that guessed would
 * be worse than the slug, because a reader may act on it.
 *
 * ## Why `absent` and `malformed` are different sentences
 *
 * `R01` fires both for a registry that is missing and for one that is not a document. The
 * first is the ordinary state of this repository; the second is a broken file. Collapsing
 * them into "the registry is missing" would tell an operator to create a file that already
 * exists, so each detail keeps its own sentence.
 *
 * ## Why the subject is named
 *
 * Every sentence names the *thing* (registry, evidence artifact, freshness policy) before
 * the finding. "No observation can be judged fresh" alone does not say whose fault it is;
 * "the registry sets no age limit" does, and that is what a reader needs to act.
 */

/** The classifier's reason string -> the sentence a page prints instead. */
const PROSE: Readonly<Record<string, string>> = {
  // R01 — the registry document itself.
  "registry-malformed": "The registry document could not be read as a registry.",
  "registry-malformed:absent": "No registry is committed at data/registry/registry.json.",
  "registry-malformed:network": "The registry does not record which network it describes.",
  "registry-malformed:mechanisms": "The registry has no mechanisms section.",
  "registry-malformed:capabilities": "The registry has no capabilities section.",
  "registry-malformed:pools": "The registry has no pools section.",
  "registry-malformed:evidence": "The registry has no evidence section.",
  "registry-malformed:layouts": "The registry has no layouts section.",
  "registry-malformed:programs": "The registry has no programs section.",
  "registry-malformed:maxEvidenceAgeDays": "The registry has no maxEvidenceAgeDays section.",
  "registry-malformed:not-canonicalisable":
    "The registry holds a value that cannot be hashed, so no revision can be bound to it.",

  // R04 — the registry is a document, but says nothing about this pool.
  "registry-entry-absent": "The registry holds no entry for this pool address.",

  // R31 — the snapshot exists; the mechanism was never recorded.
  "pool-type-unrecorded":
    "The snapshot does not record what mechanism this pool uses, so no model can be selected.",

  // R36 — the freshness policy. Every detail names the exact part that is wrong.
  "evidence-age-limit-unset": "The registry carries no freshness policy.",
  "evidence-age-limit-unset:freshness-policy-malformed":
    "The registry's freshness policy is not a document this build can read.",
  "evidence-age-limit-unset:freshness-policy-schema-unsupported":
    "The registry's freshness policy declares a schema version this build does not read.",
  "evidence-age-limit-unset:freshness-max-age-malformed":
    "The registry's freshness policy has no usable maxAgeDays block.",
  "evidence-age-limit-unset:freshness-clock-skew-missing-or-invalid":
    "The registry's freshness policy does not set a usable clock-skew allowance.",
  "evidence-age-limit-unset:freshness-policy-kind-unknown":
    "The evidence being judged is of a kind the freshness policy has no limit for.",

  // R41 — a real gap in Ambang, not a finding about the pool.
  "model-not-implemented": "The mechanism was identified, but the engine has no model for it.",
  "model-not-implemented:capability-contradicts-engine":
    "The registry records a model for this mechanism that the engine does not implement.",
  "model-not-implemented:classification-carries-no-authorization":
    "The classification reported this pool as supported without carrying an authorization.",

  // R49 — registry trust. The detail names which input is missing.
  "registry-trust-unverified": "The registry's signature could not be verified.",
  "registry-trust-unverified:trust-anchor-empty":
    "No trusted signing key is configured, so no registry can be verified.",
  "registry-trust-unverified:manifest-absent":
    "No registry manifest is configured, so there is no signed revision to verify.",
  "registry-trust-unverified:manifest-malformed": "The registry manifest is malformed.",

  // R50 — the RPC is not the cluster it claims to be.
  "genesis-cluster-unverified": "The RPC's genesis hash could not be checked.",
  "genesis-cluster-unverified:no-genesis-reader":
    "This deployment has no way to read the RPC's genesis hash.",
  "genesis-cluster-unverified:unrecognised-genesis":
    "The RPC's genesis hash matches no known Solana cluster.",

  // R51 — the artifact predates the provenance contract.
  "evidence-provenance-unrecorded": "The evidence artifact records no source identity.",
  "evidence-provenance-unrecorded:source-identity-absent":
    "The evidence artifact records no source identity, so its origin cannot be shown.",
  "evidence-provenance-unrecorded:source-identity-malformed":
    "The evidence artifact's source identity is malformed, so its origin cannot be shown.",
  "evidence-provenance-unrecorded:slot-absent":
    "The evidence artifact records no response slot, so the state it read cannot be placed.",
};

/**
 * The sentence a page prints for a refusal reason, or the reason unchanged.
 *
 * ## Why the prefix tables exist
 *
 * Three details carry a value the table cannot enumerate: an unknown registry key
 * (`entry-unknown-key:observedAt`), a provider that was not approved
 * (`provider-not-approved:<url>`), and a missing age limit for a named kind
 * (`freshness-max-age-missing-or-invalid:program-deployment`). Each is translated by its
 * prefix so the value survives into the sentence — dropping it would leave a reader unable
 * to tell which key or which kind was wrong, which is the whole reason the classifier
 * appended it.
 */
const PREFIX_PROSE: readonly (readonly [string, (detail: string) => string])[] = [
  [
    "freshness-policy-unknown-key:",
    (key) =>
      `The registry's freshness policy carries an unrecognised key (${key}), so this build ` +
      "cannot tell what it was meant to configure.",
  ],
  [
    "freshness-max-age-unknown-kind:",
    (kind) =>
      `The registry's freshness policy sets an age limit for ${kind}, which is not an evidence ` +
      "kind this build measures.",
  ],
  [
    "freshness-max-age-missing-or-invalid:",
    (kind) =>
      `The registry's freshness policy sets no usable age limit for ${kind} evidence, so no ` +
      "observation of that kind can be judged fresh.",
  ],
  [
    "entry-unknown-key:",
    (key) =>
      `The registry's entry for this pool carries an unrecognised field (${key}), so this build ` +
      "cannot tell what it was meant to record.",
  ],
  [
    "provider-not-approved:",
    (endpoint) =>
      `The evidence was read from ${endpoint}, which this deployment has not approved as a ` +
      "source.",
  ],
  [
    "cluster-mismatch:",
    (cluster) =>
      `The RPC reports the ${cluster} cluster, which is not the cluster this deployment ` +
      "expects.",
  ],
  [
    "read-failed:",
    (detail) => `The RPC's genesis hash could not be read: ${detail}.`,
  ],
  [
    "key-revoked:",
    (detail) => `The key that signed this registry has been revoked (${detail}).`,
  ],
  [
    "key-revocation-unscoped:",
    (keyId) => `The revocation list withdraws ${keyId} without scoping it to a moment.`,
  ],
  [
    "evidence-key-revoked:",
    (detail) => `The key that captured this evidence has since been revoked (${detail}).`,
  ],
];

/**
 * The sentence a reader sees for a classifier reason. Never empty.
 *
 * ## Why the result starts lowercase
 *
 * These sentences are always printed *after* a colon — `Rule R36: …`, `This pool is not
 * authorized to be simulated: …` — so a leading capital would read as a new sentence glued
 * to the previous one. The table above is written with capitals because it is easier to
 * read and review that way; `lowerFirst` is what makes the printed form grammatical. A
 * reason beginning with a word that is legitimately capitalised (a provider name, an
 * acronym) is left alone by the same rule, because it is only the *first character of the
 * whole sentence* that is lowered.
 */
export function refusalProse(reason: string): string {
  const known = PROSE[reason];
  if (known !== undefined) return lowerFirst(known);

  for (const [prefix, translate] of PREFIX_PROSE) {
    if (reason.startsWith(prefix)) {
      return lowerFirst(translate(reason.slice(prefix.length)));
    }
  }

  return reason;
}

/**
 * The first character lowered, unless doing so would corrupt a proper noun.
 *
 * A short allow-list rather than a general rule: the only capitalised words these sentences
 * can begin with are ones that name a product or a cluster, and lowering `Solana` to
 * `solana` would look like a bug in the product. Everything else — `The`, `No`, `A` — is a
 * sentence opener and belongs lowercase after a colon.
 */
const KEEP_CAPITAL = new Set(["Solana", "CoinGecko", "Ambang", "RPC"]);

function lowerFirst(sentence: string): string {
  const firstWord = sentence.split(/[\s,:;]/, 1)[0] ?? "";
  if (KEEP_CAPITAL.has(firstWord)) return sentence;

  return sentence.charAt(0).toLowerCase() + sentence.slice(1);
}
