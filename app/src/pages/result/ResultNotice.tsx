/**
 * A run that did not happen, in the two shapes it can take.
 *
 * ## The defect this replaces
 *
 * The screen rendered one thing for every failure: a bare `.state--error` box holding
 * whatever string the client produced. When the server refused the pool, that string was
 * `SimulationRefused`'s own `message` — `registry-trust-unverified:trust-anchor-empty (rule
 * R49).` — so the product's most important screen printed a machine slug in red and called it
 * an explanation. `refusalProse` had the English sentence all along
 * ("No trusted signing key is configured, so no registry can be verified."); the Result page
 * simply never asked it.
 *
 * ## Why a refusal is `RunRefusal` and not the blocked card
 *
 * `#/stability` and `#/rolling` already print a refusal through `RunRefusal`, which states the
 * three facts a reader needs: the reason in English with the rule id beside it, the evidence
 * that would close the gap, and what the screen would have shown. This page's refusal is the
 * same decision from the same server, so it is the same component — the sentence cannot drift
 * between the three screens because there is only one of it.
 *
 * ## Why the second shape exists at all
 *
 * An outage is not a refusal. `requestRun` reports `unavailable` when the deployment has no
 * function at this address or answers nonsense, and `network` when the request never landed;
 * neither carries a rule id, and inventing one would claim a classification that never ran.
 * Those get the shared `Blocked` card, which names the failure as a fact about this deployment
 * and states plainly that nothing was simulated and no receipt was minted.
 */
import { Blocked } from "../../components/Blocked.js";
import { RefusalWithWays } from "../../components/RunRefusal.js";
import type { Way } from "../../components/Blocked.js";
import type { RefusedGate } from "../../state/refusal-message.js";

/**
 * The pool was refused by the server, so no card exists to show.
 *
 * The consequence sentence is specific to this screen: the result card is a measurement of one
 * position, and a position nobody classified has no measurement to report. It is passed rather
 * than written inside `RunRefusal` because that component serves three screens and a generic
 * sentence there would be true everywhere and useful nowhere.
 */
export function ResultRefusal({ gate }: { readonly gate: RefusedGate }) {
  return (
    <RefusalWithWays
      gate={gate}
      consequence="The card would report a position nobody classified, so there is no figure to show."
      ways={[
        { href: "#/discover", label: "Pick a different pool" },
        { href: "#/methodology", label: "What the rules check" },
      ]}
    />
  );
}

/**
 * The run could not be started, for a reason that is not a decision about the pool.
 *
 * `title` is the caller's because only the caller knows which failure it is holding — an
 * incomplete link, an unreadable snapshot, an unreachable service — and one generic title
 * ("Something went wrong") would tell a reader less than the sentence beneath it.
 */
export function ResultUnavailable({
  title,
  message,
  note,
  ways,
}: {
  readonly title: string;
  readonly message: string;
  /** What is still true. Required: a blocked screen must say what it did *not* do. */
  readonly note: string;
  readonly ways: readonly Way[];
}) {
  return <Blocked title={title} message={message} note={note} ways={ways} />;
}
