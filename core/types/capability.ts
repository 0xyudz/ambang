/**
 * The five capabilities Ambang assesses, and the statuses one of them can have.
 *
 * ## Why capability is a first-class noun
 *
 * The product used to answer one question — "may this pool be simulated?" — and render every
 * other answer as a shade of no. That collapsed four different findings into one sentence: a
 * missing snapshot, a provider that could not be reached, a security control that refused the
 * run, and a mechanism the engine has no model for all read as "Research only". A reader
 * cannot act on that, because the four remedies belong to different people.
 *
 * So each capability is assessed on its own, from its own inputs, and each returns one
 * status. The property that makes this worth doing: **a missing input for one capability must
 * not disable another.** Research reads market data; Verified Execution reads committed
 * evidence. A deployment with no registry has no execution and still has a complete research
 * surface, and the model has to be able to say that.
 *
 * ## Why the statuses are these six
 *
 * They are the *remedies*, not severities. The five the mission names, plus one:
 *
 *   - `available`                          — act.
 *   - `available-with-limitations`         — act, and know what the data cannot support.
 *   - `insufficient-data`                  — no more can be done with what is here.
 *   - `security-requirement-not-satisfied` — an operator must satisfy a control first.
 *   - `provider-unavailable`               — retry; the provider, not the data, is the issue.
 *   - `unsupported-by-this-build`          — the work is understood and this build cannot do it.
 *
 * Collapsing any two sends a reader to the wrong remedy, which is the defect this module
 * exists to prevent. `insufficient-data` and `provider-unavailable` are separated because
 * "the pool has no history" and "CoinGecko could not be reached" have opposite next steps.
 * `security-requirement-not-satisfied` is separated from both because no amount of data
 * closes it.
 *
 * ## Why `unsupported-by-this-build` is a sixth status and not folded into a fifth
 *
 * The mission forbids conflating "unsupported functionality" with the other four, and R41
 * (`model-not-implemented`) is exactly that: the mechanism was identified correctly, the
 * data is present and readable, and the engine has no model for it. Reporting that as
 * `insufficient-data` would tell a reader to go and record more evidence, which cannot help;
 * reporting it as `available-with-limitations` would offer a door that does not open. It is
 * a distinct remedy — "this build does not model this mechanism" — so it is a distinct
 * status. Every one of the five statuses the mission names is present; this is the sixth
 * the non-conflation clause requires.
 *
 * ## Why `core/types/`
 *
 * These are declarations only. Every decision built on them is in `core/capability/`, which
 * `check-arch` requires to have a test.
 */
import type { Classification } from "./classification.js";

/**
 * The five capabilities. Ordered from the least to the most demanding, which is also the
 * order `assessCapabilities` reports them in.
 */
export type CapabilityId =
  | "research"
  | "historical-analysis"
  | "intelligence"
  | "simulation"
  | "verified-execution";

/** The outcomes. Each names a different remedy; see the header. */
export type CapabilityStatus =
  | "available"
  | "available-with-limitations"
  | "insufficient-data"
  | "security-requirement-not-satisfied"
  | "provider-unavailable"
  | "unsupported-by-this-build";

/**
 * One capability's answer, with the evidence for it.
 *
 * `limitations` is carried rather than folded into `reason` so a screen can list them and a
 * caller can test them. It is never empty when the status is `available-with-limitations`,
 * and always empty otherwise — an `available` verdict that carried a caveat would be
 * self-contradictory, and `withLimitations` refuses to build one.
 */
export type CapabilityVerdict = {
  readonly capability: CapabilityId;
  readonly status: CapabilityStatus;
  /** One sentence for a reader. Never empty. */
  readonly reason: string;
  /** The rule that decided it, when a rule did. `null` when no rule ran. */
  readonly rule: string | null;
  readonly limitations: readonly string[];
};

/** All five verdicts, in `CapabilityId` order. */
export type Assessment = readonly CapabilityVerdict[];

/**
 * Whether a committed snapshot was read.
 *
 * `unreadable` is distinct from `absent` on purpose: the index naming a file that cannot be
 * read is a broken deployment, while an index that does not name the pool is a pool nobody
 * recorded. They are both "no snapshot", and only the first is a defect.
 */
export type SnapshotPresenceState = "present" | "absent" | "unreadable";

/**
 * Whether the snapshot carries any candle series at all.
 *
 * Separate from `snapshot` because a snapshot can be present and hold no series — a young
 * pool recorded before its first candle — and Historical Analysis must be able to say "there
 * is a file, and no history in it".
 */
export type SeriesPresenceState = "present" | "absent";

/**
 * Whether a live market record was read.
 *
 * `unavailable` is a provider outcome — a quota, a credential, an outage — and is the only
 * input that produces `provider-unavailable`. `absent` means the provider answered and had
 * no record, which is a fact about the pool and not about the provider.
 */
export type MarketPresenceState = "present" | "absent" | "unavailable";

/**
 * The deployment controls that gate Verified Execution and are **not** part of `classify`.
 *
 * ## Why this is a separate input rather than a fourth classification state
 *
 * R49 (the registry's signature verified against a trusted key) and R50 (the RPC is the
 * cluster it claims) are decided at the application boundary, in `runSimulation`, *before*
 * `gateRun` is called. They are facts about the deployment and its connection, not about the
 * pool, which is why they never became classifier rules — the classifier is a pure function
 * over evidence and cannot read a genesis hash.
 *
 * The consequence for this model is that a capability assessment built only from
 * `classification` would report Verified Execution as available for a deployment whose trust
 * anchor is empty. That is the over-claim this field exists to prevent. `not-checked` is a
 * distinct value from `satisfied` because a browser rendering a chip has not run either
 * check, and treating "I did not ask" as "it passed" is the same defect in a different place.
 */
export type BoundaryTrust = "satisfied" | "unsatisfied" | "not-checked";

/**
 * Everything the assessment reads.
 *
 * `classification` is the classifier's own output, passed through unchanged so the execution
 * capabilities report the rule that fired rather than a paraphrase of it. It is `null` when
 * the classifier never ran, which is the ordinary state of a live-only pool — and the read
 * capabilities must not care, because market data needs no classification.
 *
 * `limitations` are named limitations already measured from the data present, such as a
 * gapped hourly series or an incomplete search. They are inputs rather than something this
 * module derives, because measuring them needs the series itself, and a verdict should not
 * silently depend on data the caller did not pass.
 */
export type AssessmentInput = {
  readonly snapshot: SnapshotPresenceState;
  readonly series: SeriesPresenceState;
  readonly market: MarketPresenceState;
  readonly classification: Classification | null;
  readonly boundaryTrust: BoundaryTrust;
  readonly limitations: readonly string[];
};
