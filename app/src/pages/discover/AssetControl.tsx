/**
 * The asset-lane filter: tokenized stock, everything else, or all.
 *
 * ## Why this control is worded differently from the reserve floor
 *
 * The reserve floor is sent upstream, so it answers "which pool on the network is
 * deepest". This one cannot be: the provider publishes six token attributes and none of
 * them is an asset class, so there is no parameter to send. It therefore narrows the
 * page that was already fetched, and the note says so — two controls that looked alike
 * while one searched the network and the other searched a page would be a lie told by
 * layout rather than by wording.
 *
 * ## Why the lane is the provider's own RWA catalogue
 *
 * CoinGecko's RWA issuer endpoints name 1432 Solana mints across 14 issuers. That list is
 * the provider's own answer to "which of these tokens is a tokenized stock", and it is the
 * only address-exact source: `/rwas/list` carries no `platforms` map, and joining it to
 * `/coins/list` matched 15 of 1913 ids. So the lane matches a row by mint address against
 * that catalogue — never by ticker, because `NVDAx` and `SPCXx` are equities while
 * `ZKCOIN` and `ROBOTAXI` are memecoins from the same live sample.
 *
 * ## Why the catalogue is fetched on demand and not on arrival
 *
 * It costs 35 metered upstream reads to build, and the default view ("All assets") needs
 * none of it. So the page spends nothing until a reader chooses a lane, and this control
 * asks for the catalogue at that moment.
 *
 * ## Why a failed load offers a retry instead of a quiet empty table
 *
 * A reader who chose "Tokenized stock" and saw nothing must be able to tell a failed
 * catalogue from a ranking that holds no stocks. The failure is stated beside the control
 * and the rows stay unfiltered, because "not fetched" is not "not a stock".
 */
import { ASSET_LABELS } from "./stock-lane.js";
import type { AssetClass } from "./stock-lane.js";
import type { StockState } from "./useStockCatalogue.js";

/** The value the select carries: a lane, or the empty string for "every lane". */
export type AssetLane = AssetClass | "";

export function AssetControl({
  lane,
  onChange,
  stock,
  onLoadStock,
}: {
  readonly lane: AssetLane;
  readonly onChange: (next: AssetLane) => void;
  readonly stock: StockState;
  readonly onLoadStock: () => void;
}) {
  return (
    <div className="asset-filter">
      <LaneSelect lane={lane} onChange={onChange} stock={stock} onLoadStock={onLoadStock} />
      <p className="ui-hint ui-hint--muted asset-filter__note">{note(lane, stock)}</p>
      {stock.status === "failed" ? <StockFailure stock={stock} onLoadStock={onLoadStock} /> : null}
    </div>
  );
}

/** The select itself. It asks for the catalogue the first time a lane is chosen. */
function LaneSelect({
  lane,
  onChange,
  stock,
  onLoadStock,
}: {
  readonly lane: AssetLane;
  readonly onChange: (next: AssetLane) => void;
  readonly stock: StockState;
  readonly onLoadStock: () => void;
}) {
  return (
    <label className="ui-field">
      <span>Asset</span>
      <select
        className="ui-select"
        value={lane}
        onChange={(event) => {
          const next = event.target.value as AssetLane;
          onChange(next);
          // The catalogue is only needed once a lane is chosen, and only once ever.
          if (next !== "" && stock.status === "idle") onLoadStock();
        }}
      >
        <option value="">All assets</option>
        <option value="stock">{ASSET_LABELS.stock}</option>
        <option value="other">{ASSET_LABELS.other}</option>
      </select>
    </label>
  );
}

/** The catalogue could not be read: a sentence and the control that tries again. */
function StockFailure({
  stock,
  onLoadStock,
}: {
  readonly stock: Extract<StockState, { status: "failed" }>;
  readonly onLoadStock: () => void;
}) {
  return (
    <div className="asset-filter__failure">
      <p className="ui-hint ui-hint--warning">
        The tokenized-stock catalogue could not be read, so no row is classified. {stock.error}
      </p>
      <button type="button" className="ui-button ui-button--quiet" onClick={onLoadStock}>
        Try again
      </button>
    </div>
  );
}

/**
 * What the chosen lane means, in one sentence.
 *
 * Every sentence names the provider's catalogue as its source, because a reader is
 * entitled to know whether "tokenized stock" is a provider fact or an Ambang opinion. It
 * is a provider fact, matched by mint address, and the wording says so.
 */
function note(lane: AssetLane, stock: StockState): string {
  if (stock.status === "loading") return "Reading CoinGecko's tokenized-stock catalogue…";

  if (lane === "") {
    return (
      "CoinGecko publishes no asset class on a pool record, so the two lanes below are " +
      "matched by mint address against its own RWA catalogue."
    );
  }

  if (lane === "stock") return stockNote(stock);
  return otherNote(stock);
}

/** The stock lane: the catalogue size when it is known, and what the lane can and cannot do. */
function stockNote(stock: StockState): string {
  const known = stock.status === "ready" ? catalogueSize(stock) : "its tokenized-stock catalogue";
  return (
    `Only pools pairing a mint in CoinGecko's RWA catalogue (${known}). This filters the rows ` +
    "already fetched; it cannot find a stock pool the ranking did not return."
  );
}

/** The complement, stated as a complement rather than as a claim about the tokens. */
function otherNote(stock: StockState): string {
  if (stock.status !== "ready") return "Every row whose mint is not in the catalogue, once it has been read.";

  return (
    `Every row that is not in CoinGecko's RWA catalogue (${catalogueSize(stock)}). This is the ` +
    "complement of a known list, not a claim that the rest are ordinary tokens."
  );
}

/** The catalogue in words: how many mints, from how many issuers, and whether all were read. */
function catalogueSize(stock: Extract<StockState, { status: "ready" }>): string {
  const { tokens, issuersRead, issuersTotal } = stock.catalogue;
  const mints = `${String(tokens.length)} Solana mints`;
  if (issuersRead === issuersTotal) return `${mints} across ${String(issuersTotal)} issuers`;

  return `${mints} from ${String(issuersRead)} of ${String(issuersTotal)} issuers, so this list is partial`;
}
