/**
 * Which token a pool page should read a series for.
 *
 * ## Why this is its own module
 *
 * A pool record's base token is `Observed<TokenRef>`, and the token-series panel needs two of its
 * parts — the address to query and the symbol to label the button with. Reading them inline at the
 * call site would be two `present` checks in JSX, and the panel would receive `null` for both
 * without any way to tell "no token" from "a token with no symbol".
 *
 * Keeping it here means the panel takes exactly the two strings it needs, a test can assert the
 * four cases (present, absent, symbol missing, address missing) without rendering anything, and
 * the page stays a list of panels.
 *
 * ## Why a missing symbol is not a missing token
 *
 * The address is what the read is keyed by; the symbol is only a label. A record that reported
 * `{address, symbol: null}` can still be read — the button falls back to "this token" — while a
 * record with no base token at all cannot be read at all, and the panel says so rather than
 * offering a disabled control.
 */
import type { MarketPoolRecord } from "../../state/market-client.js";

/** The token a read would ask about, or `null` when the record did not report one. */
export type PoolToken = {
  readonly tokenAddress: string;
  /** `null` when the provider did not name the token — a label gap, not a read blocker. */
  readonly symbol: string | null;
};

/** The pool's base token, or `null` when the record carried none. */
export function tokenOfPool(record: MarketPoolRecord): PoolToken | null {
  if (!record.baseToken.present) return null;

  return { tokenAddress: record.baseToken.value.address, symbol: record.baseToken.value.symbol };
}
