/**
 * The token pair's logos, drawn as overlapping discs.
 *
 * ## Why the images are decorative and the pool name is the label
 *
 * The symbols are already in the pool's name beside these discs, so announcing them
 * again would make a screen reader say every token twice. `alt=""` marks the artwork as
 * decoration and the container as `aria-hidden`; the name carries the identity. A reader
 * who never sees an image loses nothing.
 *
 * ## Why a token with no artwork is an initial rather than a blank
 *
 * A blank space where a token should be reads as a layout bug. An initial reads as "this
 * token has no artwork", which is the truth when the API published none and also the
 * truth while the record is still loading. Both are drawn the same way because the
 * difference does not matter to the reader.
 *
 * ## Why the fallback letter comes from the recorded symbol and not from the mint
 *
 * A mint is base58 and its first character is meaningless. The symbol is what the reader
 * sees in the pool's name, so the initial is the first letter of the name they are
 * already reading. A token the record has no symbol for gets a neutral dot rather than a
 * letter taken from an address.
 *
 * ## Why `loading="lazy"` and fixed dimensions
 *
 * The pool list is a column of rows and most are below the fold. Fixed dimensions stop
 * the row from reflowing when an image arrives, which is what keeps a list of a dozen
 * rows readable while the images load.
 */
import { usePoolSides } from "./usePoolLogos.js";
import type { PoolSide } from "../state/token-logo-store.js";

export function PoolLogos({ pool }: { readonly pool: string }) {
  const sides = usePoolSides(pool);
  if (sides.length === 0) return null;

  return (
    <span className="token-pair" aria-hidden="true">
      {sides.map((side) => (
        <TokenDisc key={side.mint} side={side} />
      ))}
    </span>
  );
}

function TokenDisc({ side }: { readonly side: PoolSide }) {
  if (side.imageUrl === null) {
    return <span className="token-disc token-disc--initial">{initialOf(side.symbol)}</span>;
  }

  return (
    <img
      className="token-disc"
      src={side.imageUrl}
      alt=""
      width={28}
      height={28}
      loading="lazy"
      decoding="async"
    />
  );
}

/**
 * The first character of a recorded ticker, or a neutral mark.
 *
 * `?` rather than an empty string for a token with no symbol: an empty disc would be
 * invisible, and the reader would see one logo where the pair has two.
 */
function initialOf(symbol: string | null): string {
  if (symbol === null) return "?";
  return symbol.trim().charAt(0).toUpperCase() || "?";
}
