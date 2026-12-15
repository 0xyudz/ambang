/**
 * The token pair's logos on a live card, drawn from the record itself.
 *
 * ## Why this is not `PoolLogos`
 *
 * `PoolLogos` takes a pool address and *fetches* `data/tokens.json` to learn which two
 * mints the pool pairs and what artwork each has. That is right for a committed row,
 * which knows only its address. A live record already carries both sides — the mapper
 * read them from the provider's `included` array — so the artwork is in hand at render
 * time and a fetch would be a second, slower route to a fact already on the record.
 *
 * ## Why the markup is the same as `PoolLogos`
 *
 * The two must look identical: a reader should not be able to tell a live card from a
 * committed one by the size or spacing of its discs. Both emit `.token-pair` and
 * `.token-disc` from `pool-logos.css`, and both fall back to `.token-disc--initial`.
 * Sharing the classes rather than the component is what keeps one of them from
 * silently drifting to a different disc size.
 *
 * ## Why a missing side is skipped rather than drawn as an unknown token
 *
 * `baseToken: absent` means the provider did not report that side. Drawing a `?` disc
 * would claim there is a token whose ticker Ambang does not know, which is a different
 * and stronger statement than "the response carried no token resource". The pair's name
 * is still in the card's title, so nothing is lost by omitting the disc.
 *
 * ## Why the images are decorative
 *
 * The pool's name is beside them and already says both tickers, so `alt=""` plus
 * `aria-hidden` on the container keeps a screen reader from saying the pair twice.
 */
import type { MarketPoolRecord, TokenRef } from "../../../../core/types/market-data.js";

export function LivePoolLogos({ record }: { readonly record: MarketPoolRecord }) {
  const sides = sidesOf(record);
  if (sides.length === 0) return null;

  return (
    <span className="token-pair" aria-hidden="true">
      {sides.map((token) => (
        <TokenDisc key={token.address} token={token} />
      ))}
    </span>
  );
}

/** Both sides the record actually carries, base first — the order the pair reads in. */
function sidesOf(record: MarketPoolRecord): readonly TokenRef[] {
  return [record.baseToken, record.quoteToken].flatMap((side) =>
    side.present ? [side.value] : [],
  );
}

function TokenDisc({ token }: { readonly token: TokenRef }) {
  if (token.imageUrl === null) {
    return <span className="token-disc token-disc--initial">{initialOf(token.symbol)}</span>;
  }

  return (
    <img
      className="token-disc"
      src={token.imageUrl}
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
 * invisible, and the reader would see one logo where the pair has two. The letter comes
 * from the symbol and never from the mint, because a base58 address's first character
 * is meaningless.
 */
function initialOf(symbol: string | null): string {
  if (symbol === null) return "?";
  return symbol.trim().charAt(0).toUpperCase() || "?";
}
