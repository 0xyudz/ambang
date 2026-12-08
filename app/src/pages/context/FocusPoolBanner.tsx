/**
 * The line every section landing page prints about the pool it would open.
 *
 * ## Why the capability is repeated on three pages
 *
 * Planner and Intelligence both lead into screens that refuse an unauthorised pool, and
 * a reader who learns that only after clicking has been wasted a click. The component is
 * shared so the three pages cannot describe the same state three ways - the failure mode
 * a copy-paste would produce, and the one a reader would notice last.
 *
 * ## Why the state is a chip and a sentence
 *
 * `Research only` alone reads as a judgement about the pool. The detail line says it is
 * a gap in Ambang's evidence, which is the claim the product is allowed to make. Both
 * come from `state/capability.ts`, and the chip comes from `CapabilityStatus`, so the
 * wording and the tone have one home each.
 *
 * ## Why the states are four small functions
 *
 * Loading, empty, error and ready are four different claims, and each has its own
 * component below. The alternative is one render with three early returns, which is what
 * pushed this past the function-size budget and made the ready case - the only one with
 * content - the hardest part to find.
 */
import { CapabilityStatus } from "../../components/CapabilityStatus.js";
import { Loading } from "../../components/Loading.js";
import { RuleLine } from "../../components/RuleLine.js";
import { CAPABILITY_DETAIL } from "../../state/capability.js";
import type { FocusPool } from "./useFocusPool.js";

export function FocusPoolBanner({ focus }: { readonly focus: FocusPool }) {
  if (focus.status === "loading") return <Loading>Reading the newest committed snapshot.</Loading>;
  if (focus.status === "empty") return <Empty />;
  if (focus.status === "error") return <Failed message={focus.message} />;

  return <Ready focus={focus} />;
}

function Empty() {
  return (
    <p className="ui-empty">
      No snapshot is committed for that pool. Pick one on <a href="#/discover">Discover</a>,
      or run <code>npm run snapshot</code> to record it.
    </p>
  );
}

function Failed({ message }: { readonly message: string }) {
  return (
    <p className="ui-empty ui-empty--error" role="alert">
      Could not read the catalogue: {message}
    </p>
  );
}

/** The pool, its date, its capability and the rule that decided it. */
function Ready({ focus }: { readonly focus: Extract<FocusPool, { status: "ready" }> }) {
  return (
    <div className="focus-pool">
      <p className="focus-pool__name">
        <span className="focus-pool__label">Pool in context</span>
        <a href={`#/pool/${encodeURIComponent(focus.entry.pool)}`}>{focus.entry.name}</a>
        <span className="focus-pool__date num">{focus.entry.date}</span>
      </p>
      <CapabilityStatus state={focus.capability.state} />
      <p className="focus-pool__detail">{CAPABILITY_DETAIL[focus.capability.state]}</p>
      <RuleLine capability={focus.capability} className="focus-pool__rule" />
    </div>
  );
}
