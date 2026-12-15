/**
 * A long identifier, truncated for reading and copyable in full.
 *
 * ## Why this exists
 *
 * A Solana pool address is 44 base58 characters. Printed in full it either wraps mid-token
 * — which makes a 14px line look like three lines of noise — or it overflows its
 * container. Truncated, it is readable but not usable: the reader who came here to paste
 * the address somewhere has to select the text by hand, and a middle-dot elision makes
 * that selection land on the wrong characters.
 *
 * So the visible text is elided and the full value is one control away. The `<code>`
 * element keeps the whole string in the DOM as its accessible text, so a screen reader
 * reads the real address rather than `3ucN…mSUx`, and the button copies the exact string
 * the route uses.
 *
 * ## Why it takes no `className`
 *
 * It had one, so a caller could add the page's own address line class. Both callers did,
 * and the class they added (`pool-detail__address`) then had no rule of its own — the type
 * and colour it used to carry moved into `.copyable__value` — so it was a name applied for
 * nobody. A prop that only ever receives a dead class is an invitation to drift back into
 * two stylesheets owning one line. The component owns its own appearance.
 *
 * ## Why the copy is a `<button>` with a visible word
 *
 * An icon-only copy control is the smallest possible target for the thing a reader most
 * wants to do, and an icon alone names nothing to a screen reader. `Copy` is two words'
 * worth of width, sits inside a 40px-tall control, and says what it does.
 *
 * ## Why a failed copy is reported in words
 *
 * `navigator.clipboard` is absent on an insecure origin, and a silent failure leaves the
 * reader pasting whatever was on the clipboard before. The button states the failure and
 * tells them to select the text instead — the same wording the receipt footer uses.
 */
import { useState } from "react";

type CopyState = "idle" | "copied" | "failed";

export function CopyableAddress({
  value,
  /** A short noun for the button's accessible name: "pool address", "snapshot hash". */
  what,
}: {
  readonly value: string;
  readonly what: string;
}) {
  const [state, setState] = useState<CopyState>("idle");

  return (
    <span className="copyable">
      <code className="copyable__value" title={value}>
        {truncateMiddle(value)}
      </code>
      <button
        type="button"
        className="ui-button ui-button--quiet copyable__button"
        aria-label={`Copy ${what}`}
        onClick={() => copy(value, setState)}
      >
        {state === "copied" ? "Copied" : "Copy"}
      </button>
      <span className="copyable__note" role="status">
        {state === "failed" ? "This browser would not let the page copy. Select the text instead." : ""}
      </span>
    </span>
  );
}

/**
 * The first six and last four characters, elided.
 *
 * Enough of the head to recognise an address a reader has seen before and enough of the
 * tail to confirm it against one they are comparing, which is how a block explorer shows
 * it. Anything shorter stops being an identifier.
 */
export function truncateMiddle(value: string, head = 6, tail = 4): string {
  if (value.length <= head + tail + 1) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

function copy(value: string, report: (state: CopyState) => void): void {
  if (typeof navigator === "undefined" || navigator.clipboard === undefined) {
    report("failed");
    return;
  }

  void navigator.clipboard
    .writeText(value)
    .then(() => report("copied"))
    .catch(() => report("failed"));
}
