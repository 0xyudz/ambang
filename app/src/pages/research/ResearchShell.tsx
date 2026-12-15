/**
 * The frame every Research module screen shares.
 *
 * ## Why this exists
 *
 * The four modules were written at different times and each grew its own version of the same
 * three things: a header with an eyebrow, a title and a lede; a "← Back to Research" control
 * at the bottom; and a wrapper `<section>` that set the column and the gap. Five copies of the
 * back control drifted apart in the ways copies do — two were `<button>`s wired to an
 * `onBack` prop, three were `<a href="#/research">`, and the passport's was a bare text link
 * inside a `.passport-footer` that existed only to hold it.
 *
 * A reader does not care which module they are in when they want to leave it. So the way out
 * is one component, in one place, at the top of the page where every other screen in the app
 * puts it.
 *
 * ## Why the way back is a crumb and not a button
 *
 * The rest of the product already answers "where am I and how do I go up" with a crumb —
 * one `.ui-crumb` built by `ScreenHead`, which every other screen passes its trail to.
 * A module screen was the only place that answered it with a button at the *bottom*, which
 * meant a reader who scrolled a long passport had to reach the end of the page to learn which
 * area they were in. A crumb is at the top, states the area, and works without JavaScript —
 * the `onBack` prop the buttons used required a hash assignment from `App.tsx`, so a module
 * opened from a bookmark in a cold tab had a control whose only behaviour was a re-render.
 *
 * The crumb's trailing segment is the module's own name, which is why the shell no longer
 * renders a separate eyebrow: the crumb already says it, and printing it twice was the
 * clearest sign that the two had been written by different hands.
 *
 * ## Why the bottom action survives anyway
 *
 * A crumb at the top is useless once it has scrolled away, and these pages are long. The
 * footer control is kept for the reader who has finished reading — but it is now one
 * component rendered from one place, so the two cannot disagree about the label.
 */
import { ScreenHead } from "../../components/ScreenHead.js";
import type { Crumb } from "../../components/ScreenHead.js";
import type { ReactNode } from "react";

export function ResearchModuleShell({
  module,
  title,
  subject,
  lede,
  trail,
  controls,
  children,
}: {
  /** The module's name. Its trailing crumb segment, and the eyebrow the page used to print. */
  readonly module: string;
  readonly title: string;
  /**
   * The identifier the page is about, when there is one worth showing above the lede.
   *
   * The live-history screen puts a copyable address here, because for a pool outside the
   * catalogue the address is the only name it has and the reader's next step is usually to
   * paste it somewhere else.
   */
  readonly subject?: ReactNode;
  readonly lede: string;
  /**
   * The ancestors, when they are not the default `Research > <module>` pair.
   *
   * ## Why this is a prop rather than always two crumbs
   *
   * The default pair exists so the crumb says which of the four workspaces the reader is in *and*
   * which module they opened. That is right when the module's name is not the page's title. The
   * Historical screen titles itself with the module's own name — `Home > Research > Historical
   * Market Analysis` — and passing the module twice there printed the same three words twice in one
   * crumb, which reads as a bug rather than as a hierarchy.
   *
   * A caller that passes this owns the whole trail and `ScreenHead` still appends the title.
   */
  readonly trail?: readonly Crumb[];
  /** The control cluster for the head's right edge, when this screen has one. */
  readonly controls?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <section className="section-page">
      {/*
       * The trail carries both `Research` and the module's own name, so the crumb says which
       * of the four workspaces this is. `ScreenHead` appends the title as the trailing
       * `aria-current` element, so the module name is an ancestor segment here — which is
       * true: the title of a module page is the question, and the module is where it lives.
       */}
      <ScreenHead
        trail={
          trail ?? [
            { label: "Research", href: "#/research" },
            { label: module, href: "#/research" },
          ]
        }
        title={title}
        subject={subject}
        lede={lede}
        controls={controls}
      />

      {children}
    </section>
  );
}

/**
 * The way back to Research, for the foot of a module page.
 *
 * An `<a>` rather than a `<button>`: it navigates to a route, and a route is what a link is
 * for. The three buttons it replaces each called `window.location.hash = "#/research"` — the
 * exact behaviour of the anchor — while being announced to a screen reader as a button that
 * performs an action rather than as a link that goes somewhere.
 */
export function ResearchBack() {
  return (
    <div className="research-actions">
      <a className="ui-button ui-button--quiet" href="#/research">
        ← Back to Research
      </a>
    </div>
  );
}
