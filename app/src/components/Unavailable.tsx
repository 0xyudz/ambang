/**
 * A panel the design asks for and this build cannot compute.
 *
 * ## Why the slot is drawn rather than omitted
 *
 * Ten of the mockups carry a panel Ambang has no method for: Fee Quality Score, Volume
 * Profile, Market Phases, Volatility Analysis, Asset Correlation, Scenario Analysis. The
 * easy answer is to leave them out, and it is the wrong one twice over.
 *
 * Leaving the panel out changes the page into a different page: the reader who was shown
 * the design sees a hole and cannot tell whether the figure is zero, unavailable, or
 * simply not built. And the honest answer — "this exists in the design, Ambang does not
 * compute it" — is *information the reader needs*, because it is the difference between a
 * product that has not measured something and a product that has measured it and found
 * nothing.
 *
 * So the slot is drawn, at the size the design gives it, and it says what is missing.
 *
 * ## Why the reason is required and why it is never a tooltip
 *
 * `reason` has no default. A caller cannot render this component without stating why, and
 * the sentence is visible text in the panel's body — never a `title` attribute, never a
 * hover. A reader on a phone has no hover, and a reader using a screen reader gets the
 * `title` only as an afterthought. The product rule is that an absence reason is always
 * visible, so the type enforces it.
 *
 * ## Why `instead` exists
 *
 * "We cannot show you a fee quality score" is a dead end unless the panel also says what
 * the reader *can* have. Where Ambang has a real measurement adjacent to the mockup's
 * figure, the panel names it and links to it, so the card is a door and not a wall.
 *
 * ## Why this is not `Blocked`
 *
 * `Blocked` is a whole-screen state: the thing the page exists to draw cannot be drawn, so
 * the page stops. This is one panel inside a page that is otherwise working, so it takes a
 * card's shape and a card's silence — no alert, no red, no `role="alert"`. It is a fact
 * about the product's coverage, not a failure of the reader's request.
 */
import type { ReactNode } from "react";

/**
 * What a panel would need before Ambang could fill it.
 *
 * Three values rather than free text because the three are different kinds of gap and a
 * reader should be able to tell them apart at a glance: a method that does not exist, a
 * field the provider does not publish, and a dataset that was never recorded.
 */
export type UnavailableKind =
  /** No method in the engine computes this, and inventing one here would be a new claim. */
  | "no-method"
  /** The method exists, but the provider does not publish a field it needs. */
  | "no-field"
  /** The method exists and the field exists, but no recording was made for this subject. */
  | "no-data";

/** The short label for each kind, used above the reason. */
const KIND_LABEL: Readonly<Record<UnavailableKind, string>> = {
  "no-method": "No method yet",
  "no-field": "Not published by the provider",
  "no-data": "Not recorded for this subject",
};

export type UnavailableProps = {
  /** The panel's heading, exactly as the design names it. */
  readonly title: string;
  /** The panel's icon, so the slot matches the design's shape. */
  readonly icon?: ReactNode;
  readonly kind: UnavailableKind;
  /** Why the panel is empty. Required, and always visible. */
  readonly reason: string;
  /** What the reader can have instead, where a real measurement sits next to this one. */
  readonly instead?: { readonly label: string; readonly href: string };
};

/**
 * The panel, drawn at the design's size with the design's heading.
 *
 * The heading is rendered with the same `.ui-card__title` the working panels use, so a
 * reader scanning the page sees one consistent set of cards rather than a mix of real ones
 * and a differently-styled apology.
 */
export function Unavailable({ title, icon, kind, reason, instead }: UnavailableProps) {
  return (
    <section className="ui-card ui-unavailable">
      <div className="ui-card__head">
        <h2 className="ui-card__title">
          {icon === undefined ? null : (
            <span className="ui-card__icon" aria-hidden="true">
              {icon}
            </span>
          )}
          {title}
        </h2>
        <span className="ui-unavailable__kind">{KIND_LABEL[kind]}</span>
      </div>

      <p className="ui-unavailable__reason">{reason}</p>

      {instead === undefined ? null : (
        <p className="ui-unavailable__instead">
          <a className="ui-button ui-button--secondary" href={instead.href}>
            {instead.label}
          </a>
        </p>
      )}
    </section>
  );
}
