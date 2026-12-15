/**
 * The parts of a token-series payload, rendered.
 *
 * ## Why this is split from `TokenSeriesPanel.tsx`
 *
 * The panel owns the action — the button, its cost, and the rule that the read is a reader action
 * rather than something that loads with the page. This file owns what a *settled* payload looks
 * like, which is a different question and the one a test can drive without a hook.
 *
 * ## Why the attribution note comes first
 *
 * A reader reaches this panel from a pool page, so the default assumption is that the candles are
 * that pool's. They are not: the provider picks the token's most liquid pool and does not name it.
 * A reader who stopped after the first paragraph must not be left believing otherwise, so the note
 * is printed before any figure.
 *
 * ## Why the candles and the tape are treated differently
 *
 * The candle series has no attribution at all; the tape has one on every row (`pool_address`,
 * `pool_dex`). So the tape gets a venue count and per-row venue labels, while the candles get an
 * explicit statement that they are not the pool's. Collapsing the two into one "token data" heading
 * would attribute the candles to the venues the tape happens to name.
 */
import type {
  TokenCoverage,
  TokenSeriesPayload,
  TokenSourcePayload,
  TokenTapePayload,
  TokenTradePayload,
} from "../../state/market-client.js";
import { usdText } from "./live-figures.js";
import { TokenSeriesChart } from "./token-series-chart.js";
import { attributionNote, coverageNote, sourceNote, tapeNote } from "./token-series-messages.js";

export function TokenSeriesDetail({ payload }: { readonly payload: TokenSeriesPayload }) {
  return (
    <>
      <p className="ui-hint ui-hint--warning">{attributionNote(payload.seriesPoolReason)}</p>
      <p className="feed-panel__scope">{sourceNote(payload.source)}</p>
      <p className="feed-panel__scope">{coverageNote(payload.coverage)}</p>
      <NewestClose payload={payload} />
      <Tape tape={payload.tape} />
      <SourceDetail source={payload.source} />
    </>
  );
}

/**
 * The newest close, or the reason there is no candle series.
 *
 * An absent series is printed with its own sentence — a token whose pools are new genuinely may
 * have too little history — and never as a flat line, which would read as "the price did not
 * move". The unit is stated as USD because that is what the endpoint returns by default; the
 * source pool's quote asset is *not* the unit and is printed separately, as context.
 */
function NewestClose({ payload }: { readonly payload: TokenSeriesPayload }) {
  if (!payload.ohlcv.present) {
    return (
      <p className="ui-hint ui-hint--muted" role="status">
        {payload.ohlcv.reason}
      </p>
    );
  }

  const candles = payload.ohlcv.value;
  const last = candles[candles.length - 1];

  return (
    <>
      <p className="feed-panel__scope">
        Newest close <span className="mono">${last === undefined ? "—" : last[4].toPrecision(6)}</span>{" "}
        <span className="ui-hint ui-hint--muted">
          (USD, from a {payload.coverage.timeframe} bucket)
        </span>
      </p>
      <TokenSeriesChart payload={payload} />
    </>
  );
}

/**
 * The tape: a sentence of counts, or the reason it could not be read.
 *
 * Three cases, three sentences, and none of them is an empty list: the tape was not read (a
 * sentence saying why), it was read and returned nothing (a sentence about the token's activity),
 * or it was read and returned rows (counts plus the rows).
 */
function Tape({ tape }: { readonly tape: TokenTapePayload }) {
  const note = tapeNote(tape);
  if (note !== null) return <ReadTape tape={tape} note={note} />;

  return (
    <p className="ui-hint ui-hint--muted" role="status">
      {tape.reason ?? emptyTapeReason(tape)}
    </p>
  );
}

/**
 * Why a tape that produced no sentence is empty.
 *
 * `tapeNote` returns `null` for two different states — an absent list and an empty one — and both
 * carry their own sentence. The absent branch's sentence is the payload's `reason` when the read
 * failed, else the list's own `reason`. This reads whichever is present and never invents one.
 */
function emptyTapeReason(tape: TokenTapePayload): string {
  if (!tape.trades.present) return tape.trades.reason;

  return "The tape was read and returned no trades in this window.";
}

function ReadTape({ tape, note }: { readonly tape: TokenTapePayload; readonly note: string }) {
  return (
    <>
      <p className="feed-panel__scope">{note}</p>
      <TapeRows tape={tape} />
    </>
  );
}

/**
 * The rows, capped.
 *
 * The tape can hold hundreds of rows and this panel is a summary on a page about one pool. The
 * count in the sentence above is the whole tape; the list is the most recent slice of it, and the
 * caption says which. Truncating silently would make a long tape and a short one look the same.
 */
const SHOWN_ROWS = 10;

function TapeRows({ tape }: { readonly tape: TokenTapePayload }) {
  if (!tape.trades.present) return null;

  const rows = tape.trades.value;
  if (rows.length === 0) return null;

  const shown = rows.slice(0, SHOWN_ROWS);

  return (
    <>
      <ul className="liquidity-events">
        {shown.map((row, index) => (
          <li key={`${row.blockTimestamp}-${String(index)}`}>
            <TapeRow row={row} />
          </li>
        ))}
      </ul>
      {rows.length > shown.length ? (
        <p className="ui-hint ui-hint--muted">
          Showing the most recent {String(shown.length)} of {String(rows.length)} rows.
        </p>
      ) : null}
    </>
  );
}

/**
 * One tape row.
 *
 * `direction` is the server's derivation from the two token addresses, never the provider's
 * `kind` — which is relative to the *pool's* base token and would label roughly half a tape
 * backwards. `unknown` is printed as its own word rather than as a direction.
 */
function TapeRow({ row }: { readonly row: TokenTradePayload }) {
  const venue = row.poolDex.present ? row.poolDex.value : "an unreported venue";
  const volume = usdText(row.volumeUsd, "an unreported value");

  return (
    <span className="liquidity-events__row">
      <span className={directionClass(row.direction)}>{DIRECTION_LABEL[row.direction]}</span>{" "}
      <span className="mono">{volume}</span>{" "}
      <span className="ui-hint ui-hint--muted">
        on {venue} · {row.blockTimestamp}
      </span>
    </span>
  );
}

const DIRECTION_LABEL = { buy: "Bought", sell: "Sold", unknown: "Direction unknown" } as const;

/**
 * The colour cue per direction.
 *
 * `unknown` gets no accent class: a colour would imply this panel knew which way the trade went,
 * which is exactly what the label refuses to claim.
 */
function directionClass(direction: TokenTradePayload["direction"]): string {
  if (direction === "buy") return "liquidity-events__add";
  if (direction === "sell") return "liquidity-events__remove";

  return "";
}

/**
 * The addresses behind the source block, including the ones that are absent.
 *
 * Printed last because they are reference material rather than the finding. Every field is
 * `Observed`, so an absent one prints its reason instead of a blank — and the quote line is
 * labelled as the *source pool's* quote token, never as the pair this series was measured against.
 */
function SourceDetail({ source }: { readonly source: TokenSourcePayload }) {
  return (
    <dl className="ui-hint ui-hint--muted">
      <SourceLine label="Base token" field={source.baseSymbol} address={source.baseAddress} />
      <SourceLine
        label="Source pool's quote token"
        field={source.quoteSymbol}
        address={source.quoteAddress}
      />
    </dl>
  );
}

function SourceLine({
  label,
  field,
  address,
}: {
  readonly label: string;
  readonly field: TokenSourcePayload["baseSymbol"];
  readonly address: TokenSourcePayload["baseAddress"];
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {field.present ? field.value : field.reason}{" "}
        <span className="mono">{address.present ? address.value : address.reason}</span>
      </dd>
    </div>
  );
}

/** Re-exported for the panel's coverage sentence, which the panel does not compute itself. */
export type { TokenCoverage };
