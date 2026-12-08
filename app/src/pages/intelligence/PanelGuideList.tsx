/**
 * One panel's explanations, as a definition list.
 *
 * ## Why this is a component and not prose beside each panel
 *
 * Eight panels each owe the reader five answers. Written inline that is forty sentences in
 * eight places, and the first edit to one of them makes the set inconsistent — the failure
 * mode being a panel that keeps its "what is measured" and quietly loses its "what it does
 * not prove". So the sentences live in `panel-guide.ts` and this component renders them for
 * whatever panel it is given, which means a panel cannot appear with a part missing.
 *
 * ## Why a `<dl>` rather than five paragraphs
 *
 * The five are a fixed question/answer set, which is what a definition list means. A screen
 * reader announces each label with its answer instead of reading five unattributed
 * sentences, and a reader scanning the page finds "what it does not prove" in the same place
 * on every panel.
 *
 * ## Why Basic keeps four of the five
 *
 * `inBasic` decides which parts render in the shallower view. The file behind the number is
 * provenance and waits for Advanced; the claim and both caveats do not, because a limitation
 * behind a toggle is a limitation the reader will not meet.
 */
import { GUIDE_PARTS, PANEL_GUIDE } from "./panel-guide.js";
import type { PanelId } from "./panel-guide.js";
import type { ViewMode } from "../../components/ViewToggle.js";

export function PanelGuideList({
  id,
  mode,
}: {
  readonly id: PanelId;
  readonly mode: ViewMode;
}) {
  const guide = PANEL_GUIDE[id];
  const parts = GUIDE_PARTS.filter((part) => part.inBasic || mode === "advanced");

  return (
    <dl className="panel-guide" aria-label={`How to read the ${guide.name.toLowerCase()} panel`}>
      {parts.map((part) => (
        <div key={part.key} className={`panel-guide__row panel-guide__row--${part.key}`}>
          <dt className="panel-guide__label">{part.label}</dt>
          <dd className="panel-guide__text">{guide[part.key]}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * The one-line question a panel answers, as a heading.
 *
 * ## Why this is only rendered where a panel has no heading of its own
 *
 * The four recorded panels already open on their own `<h2>`, and each of those headings *is* the
 * question — `EXIT_HEADING` and `BASIS_HEADING` are questions in the panel's own words. Printing
 * this line above them printed two questions in a row, and for the wrapper-basis panel the two
 * strings were byte-identical. So the recorded blocks lead with the panel's own heading and this
 * component is used only for the four run panels, which render no panel at all.
 *
 * ## Why it is a heading and not a paragraph
 *
 * A run block has no other heading, so without one it would be an unlabelled region — a reader
 * navigating by headings would find four groups and nothing inside the third. The level matches
 * the recorded panels' own `<h2>`, so all eight panels sit at the same rank under their group.
 */
export function PanelQuestion({ id }: { readonly id: PanelId }) {
  return <h2 className="panel-question">{PANEL_GUIDE[id].question}</h2>;
}
