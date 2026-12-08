/**
 * The eight pool-intelligence panels, named once.
 *
 * ## Why the id is a union and not a string
 *
 * Every panel's explanation is keyed by this id, the group table names panels by it, and
 * the screen decides which ones it can render from it. A typo in any of those three
 * places would otherwise produce a panel that renders with no explanation, which is the
 * one outcome this area may not have: an unexplained number is what the brief forbids.
 */
import { RECORDED_GUIDE } from "./guide-recorded.js";
import { SIMULATED_GUIDE } from "./guide-simulated.js";

/** The panels that can be read from committed files without running the engine. */
export type RecordedPanelId = "exit" | "basis" | "hours" | "coverage";

/** The panels the result card computes beside a run, and which need an authorization. */
export type SimulatedPanelId = "resolution" | "venues" | "fee-audit" | "score";

export type PanelId = RecordedPanelId | SimulatedPanelId;

/**
 * The five questions every panel must answer.
 *
 * ## Why these five and not a paragraph
 *
 * A panel that only says what it measured invites the reader to over-read it, and a panel
 * that only lists caveats gives them nothing to read. The five are the brief's own list,
 * and keeping them as separate fields is what stops one being quietly dropped when a
 * sentence is edited: `measures` and `means` are the finding, `doesNotProve` and `limits`
 * are the honesty, and `data` is what a judge can go and check.
 */
export type PanelGuide = {
  readonly id: PanelId;
  readonly name: string;
  /** The question the panel answers, in one line. */
  readonly question: string;
  /** What is being measured. */
  readonly measures: string;
  /** What the observation means for the position. */
  readonly means: string;
  /** What it does not prove, stated before a reader forms the wrong inference. */
  readonly doesNotProve: string;
  /** The committed files or engine outputs the figure is computed from. */
  readonly data: string;
  /** What the measurement could not see. */
  readonly limits: string;
};

export const PANEL_GUIDE: Readonly<Record<PanelId, PanelGuide>> = {
  ...RECORDED_GUIDE,
  ...SIMULATED_GUIDE,
};

/**
 * The five parts in the order they are rendered, so no screen can reorder them.
 *
 * ## Why only `data` is Advanced-only
 *
 * The brief allows Advanced to add evidence tables, historical observations, assumptions,
 * provenance and rule ids, and requires critical honesty information to stay visible in
 * both views. So the four parts that say *what was measured* and *what it cannot prove*
 * render in Basic, and the one that names the file behind the number waits for Advanced.
 * A caveat behind a toggle is a caveat a reader will not meet; a file path behind one is
 * provenance the reader asked for by choosing the deeper view.
 */
export const GUIDE_PARTS = [
  { key: "measures", label: "What is measured", inBasic: true },
  { key: "means", label: "What the observation means", inBasic: true },
  { key: "doesNotProve", label: "What it does not prove", inBasic: true },
  { key: "data", label: "What data supports it", inBasic: false },
  { key: "limits", label: "What limitations apply", inBasic: true },
] as const;
