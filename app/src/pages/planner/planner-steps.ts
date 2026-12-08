/**
 * The screens inside Planner, as data.
 *
 * ## Why the order is here and not in the page
 *
 * The order is an argument: size the position, then read the result. A page that
 * rendered them in a different sequence would make a different argument, and the
 * sequence would then live in markup where nothing checks it. Here a test can assert it.
 *
 * ## Why each entry says whether it runs the engine
 *
 * Sizing runs no engine: it builds parameters and previews price bounds. A result runs
 * one simulation and mints a receipt, which is only possible for a pool a classification
 * authorised. That difference is a property of the screen, not of the link, and the
 * landing page uses it to decide which entries it may offer as doors.
 *
 * ## Why the two analyses are not here
 *
 * Stability and rolling are how much of a result was luck, which is a question a reader
 * asks *after* reading one. They live in Intelligence, so Planner stays the two-step
 * path from a pool to a receipt.
 */
export type PlannerStep = {
  readonly id: "size" | "result";
  readonly href: string;
  readonly label: string;
  readonly detail: string;
  /** Whether opening this screen requires a pool the engine is authorised to run. */
  readonly runsEngine: boolean;
};

export function plannerSteps(pool: string | null): readonly PlannerStep[] {
  const suffix = pool === null ? "" : `?pool=${encodeURIComponent(pool)}`;

  return [
    {
      id: "size",
      href: `#/size${suffix}`,
      label: "Size a position",
      detail:
        "Four inputs — size, width, lookback and fee tier — with the absolute price bounds " +
        "computed live. Nothing is simulated here; this screen only asks the question.",
      runsEngine: false,
    },
    {
      id: "result",
      href: "#/result",
      label: "Read the result",
      detail:
        "One run on one window: the verdict, the figures with the assumption under each, " +
        "the qualification panels, and the receipt a judge can re-check.",
      runsEngine: true,
    },
  ];
}
