/**
 * The frame shared by the two position-analysis screens: `#/stability` and `#/rolling`.
 *
 * ## Why this is one component and not two copies of a header
 *
 * Both pages render the same three elements — an eyebrow naming the area, a title, a lede that
 * says what the screen re-runs — and both then swap a body in and out of it depending on the link
 * and the snapshot. Before this component they each carried their own `Shell`, so the two were
 * kept in step by hand and had drifted: neither used the shared page head, and both had their own
 * private `h1` rule in `charts.css`, which made them the only two screens in the product whose
 * title was set in a different type system from Discover, Research and the Planner.
 *
 * ## Why the root is `.ui-page` and nothing else
 *
 * Each page used to carry a private root class (`.stability-page`, `.rolling-page`) that existed
 * only to scope its `h1`. With the heading gone, no rule keys off either name, and a class with no
 * rule is a class that says a screen is special when it is not. `.ui-page` is the shared page
 * column — the same one the Planner and the Judge lab use — so the two analysis screens sit in the
 * same rhythm as every other page rather than in one of their own.
 *
 * ## Why the blocked state lives here too
 *
 * Both pages reach it for the same four reasons (an unparseable link, an unreadable snapshot, no
 * fee tier, no position), and the only thing that differs is the noun: a grid, a distribution. The
 * heading, the lede and the noun are props. Everything else — that nothing was measured, that no
 * receipt was minted, that the two ways out are Discover and Size — is a fact about this product
 * rather than about either screen, and writing it twice is how the two would eventually disagree.
 *
 * ## Why the eyebrow says `Intelligence`
 *
 * Neither page is in the main navigation. A reader arrives from a result link, so the eyebrow is
 * the only cue that this screen analyses the position they just ran rather than asking them to
 * configure a new one.
 */
import { Blocked } from "../../components/Blocked.js";
import { ScreenHead } from "../../components/ScreenHead.js";
import type { ReactNode } from "react";

/** The page head both screens share. */
export function AnalysisShell({
  title,
  lede,
  children,
}: {
  readonly title: string;
  readonly lede: string;
  readonly children: ReactNode;
}) {
  return (
    <section className="ui-page">
      {/*
       * The crumb says `Intelligence`, which the rail cannot: these screens are not in
       * the navigation, and a reader arrives from a result link. So the trail is the one
       * cue that this screen analyses the position they just ran rather than asking them
       * to configure a new one.
       */}
      <ScreenHead
        trail={[{ label: "Intelligence", href: "#/intelligence" }]}
        title={title}
        lede={lede}
      />
      {children}
    </section>
  );
}

/**
 * The link or the snapshot could not be read, so nothing was measured.
 *
 * `subject` is the noun this screen would have drawn — "grid", "distribution" — and it is the only
 * thing the two callers word differently. The note names the three inputs a run needs, because a
 * reader who reached this state by hand-editing a link needs to know which of them is missing
 * rather than only that one is.
 */
export function AnalysisBlocked({
  title,
  lede,
  subject,
  message,
}: {
  readonly title: string;
  readonly lede: string;
  /** The thing that would have been drawn: `grid`, `distribution`. */
  readonly subject: string;
  readonly message: string;
}) {
  return (
    <AnalysisShell title={title} lede={lede}>
      <Blocked
        title={`The ${subject} could not be built`}
        message={message}
        note={
          "Nothing was measured and no receipt was minted. Building this screen needs a pool, a " +
          "snapshot date and a fee tier, and one of them is missing from this link."
        }
        ways={ANALYSIS_WAYS}
      />
    </AnalysisShell>
  );
}

/**
 * The two doors out of a blocked or refused analysis screen.
 *
 * Discover, because the reader may want a pool that does classify, and Size, because that is the
 * screen that asks the server for a run and therefore the one place a decision can actually be
 * obtained. Both pages offer the same two, so they are here rather than written twice.
 */
export const ANALYSIS_WAYS = [
  { href: "#/discover", label: "Pick a pool" },
  { href: "#/size", label: "Size the position" },
] as const;

/**
 * The decision could not be obtained, so nothing is claimed either way.
 *
 * ## Why this is not a refusal
 *
 * The service that decides could not be reached. Reporting that as "this pool is not authorized"
 * would be inventing a rule id for an outage, which is the exact failure the refusal path exists to
 * prevent. No simulation request was made and no receipt was minted, so the state is stated as what
 * it is — a failure of this deployment, not a verdict on the pool — and the reader is pointed at
 * the screen that will ask.
 *
 * ## Why it is here rather than on either page
 *
 * Both screens reach it for the same reason and printed the same two sentences. The only thing that
 * could differ is the subject, and it does not: an outage is an outage whether the screen would have
 * drawn a grid or a distribution.
 */
export function AnalysisUnknown({ message }: { readonly message: string }) {
  return (
    <div className="state" role="status">
      <p>Could not obtain an authorization decision: {message}</p>
      <p>
        This is a failure of this deployment, not a verdict on the pool.{" "}
        <a href="#/size">Size the position</a> to ask for a run, which the server will
        authorize or refuse.
      </p>
    </div>
  );
}
