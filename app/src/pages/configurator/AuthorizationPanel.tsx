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
import { CAPABILITY_DETAIL, capabilityFromGate } from "../../state/capability.js";
import { evidenceGap } from "../../state/evidence-gap.js";
import { refusalMessage } from "../../state/refusal-message.js";
import type { RunGate } from "../../../../core/types/authorization.js";

export function AuthorizationPanel({ gate }: { readonly gate: RunGate | null }) {
  if (gate === null) return <Checking />;
  if (gate.ok) return <Granted gate={gate} />;
  return <Refused gate={gate} />;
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
      <p className="authorization__detail">{CAPABILITY_DETAIL[capability.state]}</p>
      <p className="authorization__refusal" role="alert">
        {refusalMessage(gate)}
      </p>
      {gap === null ? null : <Gap text={gap} />}
      <p className="authorization__consequence">
        You can still size the position. The bounds and the historical window below are
        computed from the committed snapshot and need no authorization; the run is what this
        decision withholds.
      </p>
    </div>
  );
}

/** The evidence that would have to exist for the check to pass, or a pointer to the reason. */
function Gap({ text }: { readonly text: string }) {
  return (
    <div className="authorization__gap">
      <p className="authorization__gap-label">What is missing</p>
      <p className="authorization__gap-text">{text}</p>
    </div>
  );
}
