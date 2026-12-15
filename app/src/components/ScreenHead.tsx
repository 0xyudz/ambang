/**
 * The head every analytical screen opens with: crumb, title, lede, and a control slot.
 *
 * ## Why this is a component and not five copies of a header
 *
 * Six of the mockups open identically: `Home > Intelligence > Screen` in small muted
 * text, a 900-weight title, one sentence saying what the screen is for, and a control
 * cluster pushed to the right edge — a range selector and a network selector. The
 * `.ui-page-head` that Discover and the Planner already use holds the first three and
 * nothing else: it is a column with a `max-width` measured for prose.
 *
 * Writing the crumb and the control slot into each screen would put the same four
 * elements in six places, and the copies would drift in the way copies do — one screen
 * would drop the crumb, another would put the range control under the lede instead of
 * beside it. So the shape is here once, and each screen passes its own title, lede and
 * controls.
 *
 * ## Why the controls are a slot and not a typed prop
 *
 * The screens do not share a control. Fee Quality has a range and a network; Volume by
 * Price has a range and a resolution toggle; Data Coverage has a range and a network;
 * Market Concentration has none at all. A typed prop with optional fields would describe
 * the union of six different toolbars and force every caller to say which parts it does
 * not want. A `ReactNode` slot lets each screen put its own controls in the one place
 * that is shared — the right edge of the head.
 *
 * ## Why the crumb is built from data rather than passed as markup
 *
 * A crumb is a claim about where the reader is, and the last element is always the
 * screen's own name — which is also the title. Passing both separately invites the two
 * to disagree. `trail` is the ancestors only (`Home`, the area), and the screen's name is
 * appended from `title` so there is one source for it.
 *
 * ## Why the last crumb element is text and not a link
 *
 * A link to the page you are reading is a dead control that looks alive. The current
 * screen is the `aria-current="page"` text, which is also what a screen reader expects.
 */
import type { ReactNode } from "react";

export type Crumb = { readonly label: string; readonly href: string };

export type ScreenHeadProps = {
  /** The ancestors, outermost first. `Home` is added by this component. */
  readonly trail: readonly Crumb[];
  /** The screen's name. Used for both the `<h1>` and the last crumb element. */
  readonly title: string;
  /** One sentence saying what the screen is for. */
  readonly lede: string;
  /**
   * The identifier the screen is about, shown between the title and the lede.
   *
   * A live-only pool has no name but its address, and the reader's next step is usually to
   * paste that address somewhere else — so it belongs above the prose, not below it where a
   * long lede would push it off the first screen.
   */
  readonly subject?: ReactNode;
  /** The control cluster for the right edge, if this screen has one. */
  readonly controls?: ReactNode;
};

export function ScreenHead({ trail, title, lede, subject, controls }: ScreenHeadProps) {
  return (
    <header className="ui-screen-head">
      <nav className="ui-crumb" aria-label="Breadcrumb">
        <a href="#/discover">Home</a>
        {trail.map((crumb, index) => (
          // Keyed by position, not by `href`. Two ancestors can share a destination — the
          // Research modules pass `Research` and the module's own name, both pointing at
          // `#/research` — and a duplicate React key is a collision React warns about and
          // resolves by dropping a node. The trail is an ordered list whose order is fixed by
          // the caller, so the index is the stable identity here.
          <CrumbLink key={`${String(index)}:${crumb.href}`} crumb={crumb} />
        ))}
        <span className="ui-crumb__here" aria-current="page">
          {title}
        </span>
      </nav>

      <div className="ui-screen-head__row">
        <div className="ui-screen-head__text">
          <h1 className="ui-page-head__title">{title}</h1>
          {subject}
          <p className="ui-page-head__lede">{lede}</p>
        </div>
        {controls === undefined ? null : <div className="ui-screen-head__controls">{controls}</div>}
      </div>
    </header>
  );
}

/** One ancestor. The separator is CSS so it cannot be double-spaced by the markup. */
function CrumbLink({ crumb }: { readonly crumb: Crumb }) {
  return <a href={crumb.href}>{crumb.label}</a>;
}
