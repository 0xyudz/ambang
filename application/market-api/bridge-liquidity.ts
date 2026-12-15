/**
 * The bridge's liquidity-events operation.
 *
 * ## Why this is its own route
 *
 * The detail read already answers "what is this pool worth right now". This answers a
 * different question — "how did its depth get here" — and it is answered by a series with
 * a documented coverage limit: CoinGecko tracks it for PumpSwap and Meteora DAMM v2 only.
 * Folding it into the detail route would mean every pool read paid for a series most pools
 * cannot have, and the detail record's `completeness` would then vary with a fact that is
 * not about the pool's market data at all.
 *
 * Keeping it separate also makes the "not covered" case cheap: the route can answer
 * `not-covered` from the DEX alone, without a metered call, because the coverage predicate
 * is a fact about the venue and not about the pool.
 *
 * ## Why the DEX is a required parameter
 *
 * Coverage is a function of `(network, dex)`. The bridge could read the DEX itself with a
 * detail call, and that would spend one metered call to decide whether to spend more — on
 * exactly the pools that have no coverage. The caller already has the DEX from the detail
 * read it just performed, so it passes it. Absent means "unknown", which the application
 * layer reports as `not-covered` with a sentence saying no read was attempted, rather than
 * guessing a venue and spending a call to learn nothing.
 *
 * ## Why this is never cached
 *
 * A liquidity series is a measurement of a moment: new events arrive continuously, and a
 * cached copy would state a coverage claim ("these are the events in the window") about a
 * span that has since grown. Same rule the history route follows.
 */
import { readLiquidityEvents } from "../fetch-liquidity-events.js";
import type { LiquidityEventsFinding } from "../fetch-liquidity-events.js";
import { fail, ok } from "./respond.js";
import type { MarketResponse } from "./respond.js";
import type { BridgeRequest, BridgeShared } from "./bridge-shared.js";
import { checkMethod, checkNetwork, checkPoolAddress, collect, invalid } from "./validate.js";
import type { Checked, SupportedNetwork } from "./validate.js";

/** A liquidity request that passed every check. */
type LiquidityTarget = {
  readonly network: SupportedNetwork;
  readonly address: string;
  /** The pool's DEX as the detail read reported it, or `null` when the caller had none. */
  readonly dexId: string | null;
};

/**
 * The payload: the finding, beside the identity it belongs to.
 *
 * The identity travels with the finding so a surface cannot render one pool's events under
 * another pool's name — the same reason every other route carries its own address. The
 * `dexId` is echoed because it is what decided coverage, and a reader told "not covered"
 * needs to see which venue the answer was about.
 */
type LiquidityPayload = {
  readonly network: SupportedNetwork;
  readonly poolAddress: string;
  readonly dexId: string | null;
  readonly finding: LiquidityEventsFinding;
};

/**
 * `GET /api/market/liquidity?network=solana&address=…&dex=…`
 *
 * Add and remove events for a pool, or a stated reason there are none to show.
 *
 * A failure is reported as an HTTP status rather than as a payload, because this route's
 * only answer *is* the series: a 200 carrying `failed` would give a browser a body it must
 * branch on to avoid rendering an empty timeline as "this pool never changed".
 */
export async function liquidityResponse(
  shared: BridgeShared,
  request: BridgeRequest,
): Promise<MarketResponse> {
  const target = validateLiquidity(request);
  if (!target.ok) return fail(target.status, target.error);

  const { network, address, dexId } = target.value;
  const key = `liquidity:${network}:${address}:${dexId ?? ""}`;

  const outcome = await shared.join(key, () =>
    readLiquidityEvents({
      client: shared.clientDeps(network).client,
      network,
      poolAddress: address,
      dexId,
    }),
  );

  if (outcome.status === "failed") return shared.upstreamFailure(outcome.error);

  return ok<LiquidityPayload>({ network, poolAddress: address, dexId, finding: outcome }, "live");
}

/** The method and three parameters a liquidity request must satisfy, in order. */
function validateLiquidity(request: BridgeRequest): Checked<LiquidityTarget> {
  const checked = collect([
    checkMethod(request.method),
    checkNetwork(request.query.network ?? null),
    checkPoolAddress(request.query.address ?? null),
  ]);
  if (!checked.ok) return checked;

  const [, network, address] = checked.value;
  const dex = checkDexId(request.query.dex ?? null);
  if (!dex.ok) return dex;

  return { ok: true, value: { network, address, dexId: dex.value } };
}

/**
 * A DEX id, or `null` when the caller did not supply one.
 *
 * Absent is legal and means "unknown", which is a finding the application layer reports.
 * A *present but malformed* value is refused, because a typo'd venue would otherwise be
 * reported as "the provider does not track this DEX" — a claim about CoinGecko's coverage
 * made from the caller's spelling mistake. DEX ids are lowercase slugs (`pumpswap`,
 * `meteora-damm-v2`), so anything else is a client error worth naming.
 */
function checkDexId(raw: string | null): Checked<string | null> {
  if (raw === null || raw === "") return { ok: true, value: null };

  if (!DEX_ID.test(raw)) {
    return invalid(
      400,
      "`dex` must be a lowercase DEX id such as `pumpswap` or `meteora-damm-v2`.",
    );
  }

  return { ok: true, value: raw };
}

/** Lowercase letters, digits and inner hyphens: the shape of every measured DEX id. */
const DEX_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
