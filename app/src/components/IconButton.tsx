/**
 * An icon-only button: the Wise `button-icon`, a 40px circle.
 *
 * ## Why this component exists at all
 *
 * The visual rule is one class. The accessibility rule is not: an icon is not a name, and
 * a `<button>` containing only an `<svg>` is announced as "button" and nothing else. The
 * defect is invisible in review - the circle looks right, the click works, and only a
 * screen-reader reader discovers that the control has no identity.
 *
 * So `label` is a **required** prop and it lands on `aria-label`. There is no optional
 * form and no fallback to the icon's filename: a caller cannot ship an unnamed icon
 * button without a type error.
 *
 * ## Why the glyph is `aria-hidden`
 *
 * The glyph is decorative once the button is named. Left exposed, a screen reader may
 * announce the SVG's own `<title>` *as well as* the `aria-label`, which reads the control
 * twice with two different wordings. Hiding it means the name comes from exactly one
 * place.
 *
 * ## Why `type` defaults to `button`
 *
 * A `<button>` inside a form defaults to `type="submit"`. An icon button is usually a
 * clear, a close or a toggle, and inheriting "submit" makes it fire the form's action -
 * a real bug that only appears once someone wraps the row in a `<form>`.
 *
 * ## Why this does not set `disabled` styling itself
 *
 * The `.ui-button:disabled` rule in `system.css` already handles it, and that rule keeps
 * the label legible rather than fading the whole control to 2.65:1.
 */
import type { ReactNode } from "react";

export type IconButtonProps = {
  /** The accessible name. Required: an icon alone names nothing. */
  readonly label: string;
  /** The glyph. Rendered `aria-hidden`, because `label` is the name. */
  readonly children: ReactNode;
  readonly onClick?: () => void;
  readonly disabled?: boolean;
  readonly type?: "button" | "submit" | "reset";
  readonly className?: string;
};

export function IconButton({
  label,
  children,
  onClick,
  disabled = false,
  type = "button",
  className = "",
}: IconButtonProps) {
  return (
    <button
      type={type}
      className={`ui-button ui-button--icon ${className}`.trim()}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
    >
      <span aria-hidden="true">{children}</span>
    </button>
  );
}
