/**
 * The failure that is not a refusal, worded as the fact it is.
 *
 * ## Why the wording is a table and not a chain of `if`s
 *
 * The four failure kinds are four different facts with four different remedies, and every one of
 * them has to state what did *not* happen: a bad link simulated nothing because there was nothing
 * to ask, an outage simulated nothing because the authority could not be reached, an unreadable
 * snapshot simulated nothing because the file the run would have hashed is not there. One shared
 * "nothing was simulated" would be true of all four and would tell a reader nothing about which one
 * they are looking at.
 *
 * ## Why the server's own sentence is kept as the body
 *
 * For `unavailable` and `network` the message names the deployment condition, and it is the only
 * thing that distinguishes "this build has no simulation service" from "the request never landed".
 * Rewording it here would be a second claim about a failure this module did not observe.
 *
 * ## Why this is its own module
 *
 * `ResultBody` was over the file cap with this table inside it, and the table is not part of the
 * body's job — the body decides *which* state renders, this decides what one of them says. Kept
 * apart, the six sentences can be read in one place without scrolling past four hooks.
 */
import type { Way } from "../../components/Blocked.js";
import type { RunFailureKind } from "../../state/simulation-client.js";
import type { SimulationRun } from "./useRunSimulation.js";

const FAILURE_COPY: Readonly<
  Record<RunFailureKind | "link", { title: string; note: string; ways: readonly Way[] }>
> = {
  link: {
    title: "This link does not describe a position",
    note: "Nothing was simulated and no receipt was minted.",
    ways: [
      { href: "#/discover", label: "Pick a pool" },
      { href: "#/planner", label: "Size a position" },
    ],
  },
  request: {
    title: "The request was not accepted",
    note: "Nothing was simulated and no receipt was minted.",
    ways: [{ href: "#/planner", label: "Size the position again" }],
  },
  authorization: {
    title: "The authorization could not be read",
    note:
      "Nothing was simulated and no receipt was minted. The server's decision is the only one " +
      "this screen acts on, so a decision it cannot state is not a decision.",
    ways: [{ href: "#/methodology", label: "What the rules check" }],
  },
  snapshot: {
    title: "The snapshot could not be used",
    note:
      "Nothing was simulated and no receipt was minted. A run is issued against a snapshot " +
      "whose hash it records, so a snapshot that cannot be read is not a snapshot to run on.",
    ways: [
      { href: "#/discover", label: "Pick a different pool" },
      { href: "#/methodology", label: "What the rules check" },
    ],
  },
  unavailable: {
    title: "The simulation service could not be reached",
    note:
      "Nothing was simulated and no receipt was minted. This is a failure of this deployment, " +
      "not a verdict on the pool: the snapshots and the offline verifier are still available.",
    ways: [
      { href: "#/methodology", label: "What a run needs" },
      { href: "#/judge-lab", label: "Check the engine offline" },
    ],
  },
  network: {
    title: "The simulation service could not be reached",
    note:
      "Nothing was simulated and no receipt was minted. This is a failure of this deployment, " +
      "not a verdict on the pool: the snapshots and the offline verifier are still available.",
    ways: [
      { href: "#/methodology", label: "What a run needs" },
      { href: "#/judge-lab", label: "Check the engine offline" },
    ],
  },
};

/** The copy for one failed run, with the server's own sentence as the body. */
export function failureOf(run: Extract<SimulationRun, { status: "error" }>) {
  return { ...FAILURE_COPY[run.kind], message: run.message };
}
