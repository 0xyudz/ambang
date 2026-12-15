/**
 * The six rows, the caveats, and the notes of the coverage panel.
 *
 * ## Why every row prints a word, never an empty cell
 *
 * The completeness row used to render nothing at all when there was no market record: a `<dd>`
 * that was present in the markup and empty on screen. Measured on a committed pool at 360px, that
 * was `emptyDds: 1` — a definition-list row whose term said "Completeness" and whose value said
 * nothing. An empty cell in a coverage panel is the one place it is most likely to be read as
 * "complete", because every neighbouring row has a value.
 *
 * So each row either states its figure or states why there is no figure. The absence is worded,
 * and it is worded as a gap in the evidence rather than as a finding about the pool.
 *
 * ## Why the rows take one grouped object
 *
 * Eleven positional props were what pushed the panel over the size limit, and eleven positional
 * props is also how a caller silently swaps `oldestTs` for `newestTs`. One named shape means the
 * caller and the rows agree on the field names, and the compiler checks them.
 */
import { observedHours } from "./candle-observations.js";
import { completenessValue, coverageSentence, coverageTone } from "./coverage-observations.js";
import type { TimeRange } from "./useHistoricalMarketData.js";

/** Everything the coverage rows print, in one shape. */
export type CoverageData = {
  readonly range: TimeRange;
  readonly oldestTs: number | null;
  readonly newestTs: number | null;
  readonly totalCandles: number | null;
  readonly ohlcvReason: string | null;
  readonly tradesReason: string | null;
  readonly freshnessAgeMs: number | null;
  readonly freshnessStatus: string;
  readonly completenessStatus: string;
  readonly completenessReason: string | null;
  readonly origin: string;
};

/** A timestamp as `YYYY-MM-DD HH:mm UTC`, or a dash when there is none. */
function formatTs(ts: number | null): string {
  if (ts === null) return "—";
  return `${new Date(ts * 1000).toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

/** How old the read is, in the largest unit that still reads as a duration. */
function ageLabel(ageMs: number | null): string {
  if (ageMs === null) return "unknown";
  const minutes = Math.round(ageMs / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${String(minutes)} min ago`;
  return `${String(Math.round(minutes / 60))} h ago`;
}

/** The observed window, or the sentence saying there is none. */
function windowText(oldestTs: number | null, newestTs: number | null): string {
  if (oldestTs === null || newestTs === null) return "No candles returned for this range";
  return `${formatTs(oldestTs)} → ${formatTs(newestTs)}`;
}

/** The freshness verdict and its age, together so neither can be read alone. */
function freshnessText(freshnessStatus: string, ageMs: number | null): string {
  return `${freshnessStatus} (${ageLabel(ageMs)})`;
}

/** The six labelled rows. */
export function CoverageRows({ data }: { readonly data: CoverageData }) {
  const hours = observedHours(data.oldestTs, data.newestTs);

  return (
    <div className="research-coverage-status">
      <CoverageItem label="Requested range" value={data.range.name} />
      <CoverageItem label="Observed window" value={windowText(data.oldestTs, data.newestTs)} />
      <CoverageItem
        label="Coverage of requested range"
        value={coverageSentence(hours, data.range, data.totalCandles)}
        tone={coverageTone(hours, data.range)}
      />
      <CoverageItem label="Data origin" value={data.origin} />
      <CoverageItem
        label="Freshness"
        value={freshnessText(data.freshnessStatus, data.freshnessAgeMs)}
      />
      <CoverageItem
        label="Completeness"
        value={completenessValue(data.completenessStatus, data.completenessReason)}
        tone={data.completenessStatus === "complete" ? "complete" : "partial"}
      />
    </div>
  );
}

/** One labelled row. Every row has a value; there is no empty cell. */
function CoverageItem({
  label,
  value,
  tone,
}: {
  readonly label: string;
  readonly value: string;
  readonly tone?: "complete" | "partial";
}) {
  const toneClass = tone === undefined ? "" : ` research-coverage-item__value--${tone}`;

  return (
    <div className="research-coverage-item">
      <span className="research-coverage-item__label">{label}</span>
      <span className={`research-coverage-item__value${toneClass}`}>{value}</span>
    </div>
  );
}

/** The caveats the bridge attached, in the amber treatment. */
export function CoverageIssues({ data }: { readonly data: CoverageData }) {
  return (
    <>
      {data.ohlcvReason ? <CoverageIssue text={`OHLCV: ${data.ohlcvReason}`} /> : null}
      {data.tradesReason ? <CoverageIssue text={`Trades: ${data.tradesReason}`} /> : null}
    </>
  );
}

/** One caveat. The icon is decorative; the sentence carries the meaning. */
function CoverageIssue({ text }: { readonly text: string }) {
  return (
    <div className="research-coverage-issue">
      <span className="research-coverage-issue__icon" aria-hidden="true">
        ⚠
      </span>
      <span className="research-coverage-issue__text">{text}</span>
    </div>
  );
}

/**
 * What the panel does and does not prove.
 *
 * The third sentence is the one a reader most needs: a missing candle is an hour with no
 * observation, not an hour of zero volume. It is stated here, once, for every range.
 */
export function CoverageNotes() {
  return (
    <div className="research-coverage-notes">
      <h3 className="research-coverage-notes__title">What this does and does not prove</h3>
      <ul className="research-coverage-notes__list">
        <li>Candles are hourly OHLCV from CoinGecko&rsquo;s onchain pool endpoint.</li>
        <li>
          The bridge returns roughly the last 48 hours; longer ranges are not available in this
          build.
        </li>
        <li>Missing candles mean no observation for that hour — not zero volume.</li>
        <li>This is a description of past market behaviour, not a forecast of LP returns.</li>
        <li>Market data never authorises simulation; pool authorisation is unchanged.</li>
      </ul>
    </div>
  );
}
