/**
 * The head of the Intelligence page: which pool, which day, and the three separate facts.
 *
 * ## Why the title is "Intelligence" and the pool is the crumb
 *
 * The design's head is `Home › Intelligence`, a 900-weight "Intelligence", and one sentence under
 * it. The pool is not in the title there because the page was drawn as a market-wide dashboard. This
 * page reads one pool's files, so the pool has to be stated — and the crumb is where it goes, so the
 * title can stay the area's name and the lede can stay one sentence. Putting the pool in the title
 * would give the screen a different name on every visit, which is the opposite of a navigable area.
 *
 * ## Why the three facts are a list of rows rather than one sentence
 *
 * Data availability, research capability and simulation authorization are three different claims,
 * and a paragraph that merged them would let a reader carry one into the other. As three labelled
 * rows each says what kind of fact it is, and the reader can see that "Research only" sits beside
 * "3 of 4 recorded panels" without either becoming a verdict on the pool.
 *
 * ## Why the state words are not colour-coded
 *
 * `Simulation available` is the only state that earns the lime chip, and it lives in
 * `CapabilityStatus`. These three rows describe the page's inputs, not a set of actions, so they stay
 * plain text: a second coloured chip here would compete with the one that matters.
 *
 * ## Why the planner door is in the controls slot
 *
 * The design puts a control cluster at the right edge of its head. This page has no range control —
 * the chart's window is the chart's own, and a second one in the head would be two controls for one
 * slice — so the slot carries the one action the page offers: the way to configure a position in the
 * venue being described. It is a real `<a>` to a real route, which is what the slot is for.
 */
import { plannerHref } from "../discover/card-links.js";
import { CapabilityStatus } from "../../components/CapabilityStatus.js";
import { RuleLine } from "../../components/RuleLine.js";
import { ScreenHead } from "../../components/ScreenHead.js";
import type { Capability } from "../../state/capability.js";
import type { SubjectLine } from "./subject-lines.js";

export type HeadInput = {
  readonly pool: string;
  readonly name: string;
  readonly date: string;
  readonly capability: Capability;
  readonly lines: readonly SubjectLine[];
};

export function IntelligenceHead(input: HeadInput) {
  return (
    <div className="intelligence-head">
      <ScreenHead
        trail={[{ label: input.name, href: `#/pool/${encodeURIComponent(input.pool)}` }]}
        title="Intelligence"
        lede={
          "Deep market insights for this pool, read from its committed files: the venue it sits in, " +
          "the record behind it, and the four comparisons Ambang makes beside a run."
        }
        subject={
          <div className="intelligence-head__status">
            <CapabilityStatus state={input.capability.state} />
            <p className="intelligence-head__date num">{input.date}</p>
          </div>
        }
        controls={
          <a className="ui-button ui-button--primary" href={plannerHref(input.pool)}>
            Configure a position
          </a>
        }
      />

      <RuleLine capability={input.capability} className="intelligence-head__rule" />

      <SubjectStrip lines={input.lines} />
    </div>
  );
}

/** The three facts, as labelled rows. */
function SubjectStrip({ lines }: { readonly lines: readonly SubjectLine[] }) {
  return (
    <dl className="subject-strip">
      {lines.map((line) => (
        <div key={line.key} className={`subject-strip__row subject-strip__row--${line.key}`}>
          <dt className="subject-strip__label">{line.label}</dt>
          <dd className="subject-strip__body">
            <span className="subject-strip__state">{line.state}</span>
            <span className="subject-strip__detail">{line.detail}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
