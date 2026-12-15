/**
 * A surface that has nothing to show, and says why.
 *
 * ## Why this is a component and not four blocks of JSX
 *
 * The Result page, the Stability grid, the Rolling distribution and the Judge lab all reach a
 * state where the thing they exist to draw cannot be drawn: a link names no position, a snapshot
 * cannot be read, a pool has no fee tier, an authorization service cannot be reached. Each of them
 * grew its own answer — a red `.state--error` paragraph, then a `.result__notice--blocked` card,
 * then two more copies of that card in the two chart pages.
 *
 * The copies had already drifted in the way copies do: one named a consequence and the others did
 * not, and only one offered a way forward. So the shape is here, once, and it carries the four
 * parts a blocked screen owes a reader:
 *
 *   1. **a title** naming what failed;
 *   2. **the reason**, as whoever observed it wrote it — never reworded, because a second phrasing
 *      would be a second claim about why the screen is empty;
 *   3. **what did not happen**, which is the line that stops an empty screen being read as a
 *      finding ("no measurement was taken", not "the analysis found nothing");
 *   4. **the ways out**, ordered, so a reader has one obvious next move rather than a menu.
 *
 * ## Why `note` is required and `ways` may be empty
 *
 * A blocked screen that does not say what it did *not* do is a screen that can be misread as a
 * result, so `note` has no default and no `null`. A way out, on the other hand, genuinely may not
 * exist — an outage that offers nothing is honest, and inventing a link to fill the space would
 * send a reader somewhere that cannot help.
 */
import type { ReactNode } from "react";

/** One door out of a dead end, as an anchor styled like the button it is. */
export type Way = { readonly href: string; readonly label: string };

export function Blocked({
  title,
  message,
  note,
  ways,
}: {
  readonly title: string;
  readonly message: string;
  /** What is still true. Required: a blocked screen must say what it did *not* do. */
  readonly note: string;
  readonly ways?: readonly Way[];
}) {
  return (
    <div className="ui-card ui-blocked" role="alert">
      <h2 className="ui-blocked__title">{title}</h2>
      <p className="ui-blocked__body">{message}</p>
      <p className="ui-blocked__note">{note}</p>
      <WaysOut ways={ways ?? []} />
    </div>
  );
}

/**
 * The ways forward from a dead end.
 *
 * The first is styled as the primary door because a reader who has just been blocked needs one
 * obvious next move; the rest are quieter. Every one is a real button rather than a link inside a
 * sentence, and the row wraps rather than overflowing at 390px.
 */
export function WaysOut({ ways }: { readonly ways: readonly Way[] }): ReactNode {
  if (ways.length === 0) return null;

  return (
    <p className="ui-blocked__ways">
      {ways.map((way, index) => (
        <a
          key={way.href}
          className={index === 0 ? "ui-button ui-button--secondary" : "ui-button ui-button--quiet"}
          href={way.href}
        >
          {way.label}
        </a>
      ))}
    </p>
  );
}
