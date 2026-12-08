/**
 * The head of the Intelligence page: which pool, which day, and the three separate facts.
 *
 * ## Why the three facts are a list of rows rather than one sentence
 *
 * Data availability, research capability and simulation authorization are three different
 * claims, and a paragraph that merged them would let a reader carry one into the other. As three
 * labelled rows each says what kind of fact it is, and the reader can see that "Research only"
 * sits beside "3 of 4 recorded panels" without either becoming a verdict on the pool.
 *
 * ## Why the state words are not colour-coded
 *
 * `Simulation available` is the only state that earns the lime chip, and it lives in
 * `CapabilityStatus`. These three rows describe the page's inputs, not a set of actions, so they
 * stay plain text: a second coloured chip here would compete with the one that matters and imply
 * the other two are also permissions.
 *
 * ## Why the way back to Planner is in the head
 *
 * A reader who arrived from Planner to read a pool's panels will want the form again. The door is
 * the same `plannerHref` the pool page and the Discover card use, so it opens the configurator on
 * this pool rather than on the newest one.
 *
 * ## Why this page offers no way to configure a position itself
 *
 * Intelligence must not duplicate the position configuration workflow. It states what is known
 * about the pool and hands the reader to Planner, which is the one screen that owns the form.
 */
import { plannerHref } from "../discover/card-links.js";
import { CapabilityStatus } from "../../components/CapabilityStatus.js";
import { RuleLine } from "../../components/RuleLine.js";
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
    <header className="ui-page-head intelligence-head">
      <HeadTitle name={input.name} pool={input.pool} />
      <p className="ui-page-head__lede">
        What is known about this pool beyond its price series: the venue it sits in, the record
        behind it, and the four comparisons Ambang makes beside a run. Each panel states what it
        measures, what it does not prove, and what data supports it.
      </p>

      <div className="intelligence-head__status">
        <CapabilityStatus state={input.capability.state} />
        <p className="intelligence-head__date num">{input.date}</p>
      </div>
      <RuleLine capability={input.capability} className="intelligence-head__rule" />

      <SubjectStrip lines={input.lines} />

      <p className="intelligence-head__actions">
        <a className="ui-button ui-button--secondary" href={plannerHref(input.pool)}>
          Configure a position in Planner
        </a>
      </p>
    </header>
  );
}

/** The crumb, the title, and the name the crumb came from. */
function HeadTitle({ name, pool }: { readonly name: string; readonly pool: string }) {
  return (
    <>
      <p className="intelligence-head__crumb">
        <a href={`#/pool/${encodeURIComponent(pool)}`}>{name}</a> / Intelligence
      </p>
      <h1 className="ui-page-head__title">Pool intelligence</h1>
    </>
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
