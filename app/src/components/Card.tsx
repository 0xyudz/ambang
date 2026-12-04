/**
 * The card: one claim per surface, with a head that names it.
 *
 * ## Why a card and not a section with a heading
 *
 * Every screen in this product is a stack of independent claims — the catalogue, the
 * verdict, the qualifications, the receipt. A `<section>` with an `<h2>` inside a page
 * that is already one long column makes them read as paragraphs of a single argument,
 * and a reader who wants to check one figure has no visual boundary to check it against.
 * A card is that boundary: it has its own surface, its own head, and its own edges.
 *
 * ## Why the head is a separate element from the title
 *
 * The head is where the title, a one-line qualifier and any right-aligned figure sit on
 * one baseline. Putting them in the same flex row means the qualifier can never wrap
 * under the title and be read as a second heading, which is what happens when they are
 * siblings in a column.
 *
 * ## Why `as` exists
 *
 * A card that holds the whole page's argument should be a `<section>`; one that is a row
 * in a list should be an `<li>`. The element is a prop rather than a wrapper component
 * so a caller cannot produce a `<div>` inside a `<ul>`, which is invalid and which no
 * type would catch.
 */
import type { ReactNode } from "react";

export function Card({
  children,
  as = "section",
  className,
}: {
  readonly children: ReactNode;
  readonly as?: "section" | "article" | "li" | "div";
  /** Extra classes, appended after `ts-card`. */
  readonly className?: string;
}) {
  const Element = as;
  const classes = className === undefined ? "ts-card" : `ts-card ${className}`;
  return <Element className={classes}>{children}</Element>;
}

export function CardHead({
  title,
  qualifier,
  aside,
  id,
}: {
  readonly title: string;
  /** A short clause under the title. Never a second heading. */
  readonly qualifier?: string;
  /** A figure or control that belongs on the head's baseline. */
  readonly aside?: ReactNode;
  /** Set when something on the card points at the head as its label. */
  readonly id?: string;
}) {
  return (
    <div className="ts-card-head">
      <div className="ts-card-head__text">
        <h2 className="ts-card-head__title" id={id}>
          {title}
        </h2>
        {qualifier === undefined ? null : <p className="ts-card-head__qualifier">{qualifier}</p>}
      </div>
      {aside === undefined ? null : <div className="ts-card-head__aside">{aside}</div>}
    </div>
  );
}
