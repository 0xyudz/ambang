/**
 * Token logos and the pool→token-pair map, as recorded data.
 *
 * ## Why this is not a field on `Snapshot`
 *
 * `snapshotHashPayload` hashes the whole snapshot minus `canonicalHash`. Adding a
 * field — even a display-only one — would change every committed `canonicalHash`,
 * every fixture derived from one, and the memo already stamped on mainnet. A logo is
 * decoration; the receipt is evidence. They must not be able to move each other.
 *
 * ## Why it is keyed by mint and not by pool
 *
 * A logo belongs to a token, and the same token appears in several pools. Keying by
 * mint means one recorded logo serves every pool that pairs the token.
 *
 * ## Why there is also a `pools` list
 *
 * A card knows its **pool address**, and a pool address does not name its tokens. The
 * snapshot's `pool.name` is `SOL / USDC` — a display string, which is exactly what this
 * product refuses to parse for identity. So the recording step, which read the pool
 * resource's `relationships`, writes down which two mints the pool pairs. The card
 * looks the pair up by address and then each mint up in `tokens`.
 *
 * ## Why the URL is stored, not downloaded
 *
 * The images are served from `coin-images.coingecko.com`, which is the API's own CDN.
 * Committing the URL keeps the repo small and keeps the asset the API's, and it means
 * the record says exactly what the API said rather than what this build rendered.
 *
 * ## Why a missing logo is `null` and not a placeholder path
 *
 * A token with no `image_url` is a token the API has no artwork for. Rendering a
 * bundled placeholder would put a picture on screen that no source published, which
 * is the same class of error as printing a fabricated number.
 */

/** One token's recorded identity and artwork. */
export type TokenLogo = {
  readonly mint: string;
  /** The API's ticker, or `null` when no recorded route carried one. */
  readonly symbol: string | null;
  /** The API's `image_url`, or `null` when it published none. */
  readonly imageUrl: string | null;
};

/**
 * One pool's two tokens, in the order the API lists them (base, then quote).
 *
 * The order is recorded rather than derived so a card can draw the pair the way the
 * pool's own name reads, without re-parsing that name.
 */
export type PoolPair = {
  readonly pool: string;
  readonly baseMint: string;
  readonly quoteMint: string;
};

/**
 * The recorded logo file, `data/tokens.json`.
 *
 * Arrays rather than maps so the file is diffable and ordered: a map's key order is
 * not something JSON guarantees, and a re-record that only reordered keys would show
 * up as a whole-file diff.
 */
export type TokenLogoFile = {
  readonly schemaVersion: 1;
  readonly network: string;
  readonly fetchedAt: string;
  /** Sorted by mint, so two runs produce byte-identical files. */
  readonly tokens: readonly TokenLogo[];
  /** Sorted by pool address, for the same reason. */
  readonly pools: readonly PoolPair[];
};
