/**
 * Whether this pool may be simulated, stated on the configure step.
 *
 * ## Why this panel exists at all
 *
 * Before Phase 2, a reader could fill in four fields, press Run, and land on a result
 * screen that refused them. The refusal was correct and arrived too late: the reader had
 * spent the effort of choosing a range before learning the choice could not be run. This
 * panel states the decision *before* the form, so the form is a research exercise with a
 * known ending rather than a trap.
 *
 * ## Why it says what evidence is missing
 *
 * `Research only` plus a rule id is traceable but not actionable. The three facts a
 * reader needs are: which state this is, why the check failed, and what would have to
 * exist for it to pass. The third is `evidenceGap`, keyed by the classifier's own rule
 * id, so the panel cannot describe a gap the classifier did not find.
 *
 * ## Why the wording is the shared wording
 *
 * `refusalMessage` is the sentence `useRunSimulation` prints on the result screen, and
 * `capabilityFromGate` produces the chip and reason Discover renders. Both are imported
 * rather than restated: two descriptions of one decision is how a product ends up telling
 * a reader two different things about the same pool.
 *
 * ## Why the three states are not a boolean
 *
 * "Still checking", "refused" and "granted" are three different claims. A boolean would
 * make the first read as the second, and a reader would be told their pool is refused
 * while the evidence was still being read.
 *
 * ## Why the rule id is Advanced-only but the refusal is not
 *
 * The refusal sentence already carries `(rule R01)`, so hiding it in Basic would not hide
 * the id — it would only hide the sentence that explains the state. Basic therefore keeps
 * the whole refusal and the missing-evidence block; Advanced adds the registry revision
 * and mechanism an authorised run would record, which is detail about *how* the decision
 * was made rather than *what* it was.
 */
import { CapabilityStatus } from "../../components/CapabilityStatus.js";
import {
  CAPABILITY_DETAIL,
  capabilityDetail,
  capabilityFromGate,
} from "../../state/capability.js";
import { evidenceGap } from "../../state/evidence-gap.js";
import { refusalMessage } from "../../state/refusal-message.js";
import type { Capability } from "../../state/capability.js";
import type { RunGate } from "../../../../core/types/authorization.js";

export function AuthorizationPanel({
  gate,
  unavailable = null,
  refusal = null,
}: {
  readonly gate: RunGate | null;
  /**
   * The sentence explaining that the server could not be asked at all.
   *
   * ## Why this is a separate prop and not a `RunGate` refusal
   *
   * A refusal is a decision: a rule fired and the pool is not authorized. `unavailable` is
   * the absence of a decision: the deployment has no authorization service, or answered
   * something that was not one. Rendering it as a refusal would print a rule id for a check
   * that never ran — a fabricated R36 for an outage — so it gets its own sentence and its own
   * shape, and it never blocks anything: the Run control is offered, and the server decides
   * when the reader clicks.
   */
  readonly unavailable?: string | null;
  /**
   * Why this pool cannot be simulated, when no classifier ever ran.
   *
   * ## Why this is neither `gate` nor `unavailable`
   *
   * A live CoinGecko reading has no committed snapshot and no registry entry, so there is nothing
   * for `useRunGate` to ask about and no rule to name. The gate for such a subject is
   * `{status: "refused"}` — a refusal with a sentence and no rule id — and it reaches this panel as
   * a plain string. The panel then prints the state, the sentence and the consequence, and prints
   * **no** rule row and **no** evidence gap: both would describe a check that did not run.
   */
  readonly refusal?: string | null;
}) {
  if (refusal !== null) return <ResearchOnly reason={refusal} />;
  if (unavailable !== null) return <Unavailable message={unavailable} />;
  if (gate === null) return <Checking />;
  if (gate.ok) return <Granted gate={gate} />;
  return <Refused gate={gate} />;
}

/**
 * A pool that can be researched and estimated but not receipted, for a reason with no rule
 * behind it.
 *
 * ## Why there is no rule row here
 *
 * Every other refusal on this panel is a classifier decision and names the rule that fired. This
 * one is the opposite: no check ran, because the subject is a live reading with no committed
 * snapshot and no registry entry to classify. A rule id would be a fabricated R-number, and an
 * "evidence missing" row would describe an evidence kind that does not apply.
 *
 * ## Why the detail is not `CAPABILITY_DETAIL["research-only"]`
 *
 * That sentence says Ambang cannot simulate the pool. On the live path a position can be
 * estimated from the live series; what is absent is the authorization and the receipt. Saying
 * otherwise would contradict the control directly below this panel.
 *
 * ## Why the alert is here and not only in the Run control
 *
 * This panel sits above the form, so it is the first thing a screen reader meets after the head.
 * The live control states the same limitation below the form, so one decision is announced once
 * and restated where the action is.
 */
function ResearchOnly({ reason }: { readonly reason: string }) {
  return (
    <div className="authorization authorization--refused">
      <p className="authorization__head">
        <span className="authorization__label">Authorization</span> <CapabilityStatus state="research-only" />
      </p>
      <p className="authorization__detail">
        Ambang can estimate this position from the live series, but cannot issue a receipt for it: the pool has no committed snapshot and no registry entry to authorize.
      </p>
      <p className="authorization__refusal" role="alert">{reason}</p>
      <p className="authorization__consequence">
        You can still size the position and run a live estimate. The bounds, the historical window and the estimate are computed from the live series and need no authorization; the receipted run is what this decision withholds.
      </p>
    </div>
  );
}

/**
 * The decision could not be obtained.
 *
 * ## Why the Run control is still offered from here
 *
 * Because nothing has refused the pool. The reader may still ask, and the run route will
 * answer — it may succeed, or it will refuse for a reason it can name. Withholding the
 * control here would be this screen inventing a decision it does not have, which is exactly
 * the defect this whole change removes.
 */
function Unavailable({ message }: { readonly message: string }) {
  return (
    <div className="authorization authorization--unknown" role="status">
      <p className="authorization__head">
        <span className="authorization__label">Authorization</span>
        <span className="ui-status ui-status--absent">Not available</span>
      </p>
      <p className="authorization__detail">
        The authorization service could not be asked, so no decision is claimed here.
      </p>
      <p className="authorization__refusal">{message}</p>
      <p className="authorization__consequence">
        This is a failure of this deployment, not a verdict on the pool. You can still size the
        position; a run will be authorized or refused by the server when you ask for one.
      </p>
    </div>
  );
}

/**
 * The panel while the evidence is being read.
 *
 * It says what it is reading rather than "loading", because the difference between a slow
 * read and a stuck one is what the reader needs in order to decide whether to wait.
 */
function Checking() {
  return (
    <div className="authorization" role="status">
      <p className="authorization__head">
        <span className="authorization__label">Authorization</span>
        <span className="ui-status ui-status--absent">Checking</span>
      </p>
      <p className="authorization__detail">
        Reading the committed registry and its evidence artifacts to decide whether this pool
        may be simulated.
      </p>
    </div>
  );
}

/**
 * The authorised case.
 *
 * It names the mechanism and the registry revision the decision rests on, because an
 * authorization a reader cannot inspect is indistinguishable from no check at all. Both
 * values are inside the receipt's `authorization`, so a reader who downloads the receipt
 * finds the same strings.
 */
function Granted({ gate }: { readonly gate: Extract<RunGate, { ok: true }> }) {
  const { mechanismId, registryVersion } = gate.authorization;

  return (
    <div className="authorization authorization--grant">
      <p className="authorization__head">
        <span className="authorization__label">Authorization</span>
        <CapabilityStatus state="simulation-available" />
      </p>
      <p className="authorization__detail">{CAPABILITY_DETAIL["simulation-available"]}</p>
      <p className="authorization__grant">
        Mechanism <code>{mechanismId}</code> · registry <code>{registryVersion}</code>
      </p>
    </div>
  );
}

/**
 * The refused case: the state, the reason, the rule, and what is missing.
 *
 * The full `refusalMessage` is printed rather than `RuleLine`, because it is the exact
 * sentence the result screen prints and matching it is the point. It ends in `(rule R…)`
 * already, so the id is not repeated.
 *
 * ## Why the panel names the rule and the kind of evidence separately
 *
 * `(rule R01)` in a sentence is traceable and easy to skim past. Two facts decide what a
 * reader does next, and neither is derivable from the sentence alone:
 *
 *   - **which check failed** — the rule id, printed as its own identifier; and
 *   - **what kind of evidence is absent** — a Registry document, a recorded artifact, or
 *     a market-data snapshot.
 *
 * The second is the one that was missing. On this repository every pool stops at R01
 * because `data/registry/` was never committed, while the *market data* for the same pool
 * is present and is what the bounds above are computed from. A reader who could not tell
 * those apart would reasonably conclude the prices on the screen were unavailable too.
 * So the panel states which of the two is absent, and never implies the other.
 */
function Refused({ gate }: { readonly gate: Extract<RunGate, { ok: false }> }) {
  const capability = capabilityFromGate(gate);
  const gap = evidenceGap(capability);

  return (
    <div className="authorization authorization--refused">
      <p className="authorization__head">
        <span className="authorization__label">Authorization</span>
        <CapabilityStatus state={capability.state} />
      </p>
      <p className="authorization__detail">{capabilityDetail(capability)}</p>
      <p className="authorization__refusal" role="alert">
        {refusalMessage(gate)}
      </p>
      <RuleFacts capability={capability} />
      {gap === null ? null : <Gap text={gap} />}
      <p className="authorization__consequence">
        You can still size the position. The bounds and the historical window below are
        computed from the committed snapshot and need no authorization; the run is what this
        decision withholds.
      </p>
    </div>
  );
}

/**
 * The rule that refused, and the kind of evidence whose absence it reports.
 *
 * A `<dl>` rather than a sentence, because these are two labelled facts a reader scans
 * for — the same shape the provenance table uses for the same reason. The rule id keeps
 * the mono face; the domain is prose.
 */
function RuleFacts({ capability }: { readonly capability: Capability }) {
  if (capability.rule === null) return null;

  return (
    <dl className="authorization__facts">
      <div className="authorization__fact">
        <dt>Rule</dt>
        <dd>
          <code>{capability.rule}</code>
        </dd>
      </div>
      <div className="authorization__fact">
        <dt>Evidence missing</dt>
        <dd>{EVIDENCE_DOMAIN[capability.rule] ?? "Ambang's evidence for this pool."}</dd>
      </div>
    </dl>
  );
}

/**
 * Which body of evidence each rule is about.
 *
 * ## Why this table exists and why it is not in `state/`
 *
 * `state/evidence-gap.ts` says what a reader would have to *record* for a rule to pass.
 * This says which of two things is absent — the Registry's record of the pool, or the
 * market data for it — and that distinction is only meaningful on a screen that is
 * printing both. A rule this table does not know falls back to "Ambang's evidence for
 * this pool", which claims nothing it cannot support.
 *
 * ## Why the two domains are worded the way they are
 *
 * R31 is deliberately *not* "market data". The snapshot was recorded and its candles are
 * on the screen; what is absent is the pool's own mechanism record, so the wording says
 * the snapshot's record and not the snapshot. A reader who reads "market data missing"
 * there would disbelieve the prices above it.
 *
 * The freshness rules split the same way, and that split is the reason R36 is listed at
 * all. R36 fires when the *Registry* sets no age limit for an evidence kind — a gap in the
 * committed policy, not a stale observation. R38 and R39 fire when the recorded
 * observation is older than a limit that *is* set, which is a fact about the market data.
 * Collapsed into one sentence, "the evidence is too old" would accuse the snapshot of a
 * fault the Registry committed.
 */
const EVIDENCE_DOMAIN: Readonly<Record<string, string>> = {
  R01: "The Registry document — no registry is committed, so no pool entry can be read.",
  R04: "A Registry entry for this pool address.",
  R08: "A recorded response for the evidence kind the Registry names.",
  R09: "The committed evidence artifact the Registry names.",
  R13: "A readable evidence artifact — the committed file is not valid JSON.",
  R15: "An artifact that matches the digest the Registry records for it.",
  R31: "The mechanism record in this pool's snapshot; its market data is present.",
  R36: "The Registry's age limit for this evidence kind — none is set, so no observation can be judged fresh.",
  R37: "A parseable observation timestamp on the recorded evidence.",
  R38: "Evidence inside the Registry's age limit — the recorded observation is older than the limit it sets.",
  R39: "Evidence that has not passed its expiry — the observation is outside the window the Registry allows.",
  R41: "An engine model for this pool's mechanism — Ambang has none.",
};

/** The evidence that would have to exist for the check to pass, or a pointer to the reason. */
function Gap({ text }: { readonly text: string }) {
  return (
    <div className="authorization__gap">
      <p className="authorization__gap-label">What is missing</p>
      <p className="authorization__gap-text">{text}</p>
    </div>
  );
}
