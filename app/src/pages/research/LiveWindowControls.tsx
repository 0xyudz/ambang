/**
 * The bucket-size and window controls a live historical read is asked for.
 *
 * ## Why the options are exactly these
 *
 * `LIVE_TIMEFRAMES` and `LIVE_WINDOWS` are the sets the endpoint was measured to serve.
 * `week` is a 400 upstream and is not offered; `minute` and `second` return 200 but cover
 * a few hours at most, so offering them would invite a "history" claim over a window that
 * is not history. A control that offers what the API refuses teaches a reader that the
 * product is broken rather than that the request was never possible.
 *
 * ## Why the hint names the cost and the tape's cap
 *
 * Each read pages backwards through OHLCV and the trade tape, so it is up to twenty
 * metered calls: a reader choosing 365 days should know they are choosing the most
 * expensive option, not the most complete one. And the trade tape is capped at 30 days by
 * the API regardless of the window chosen, which is a fact the page would otherwise hide
 * behind a chart that looks like it covers the whole span.
 *
 * The hint points at the coverage panel rather than "below the chart": the coverage panel is
 * rendered *above* the figures, and the sentence previously named a position that the panel
 * order had stopped honouring.
 */
import { LIVE_TIMEFRAMES, LIVE_WINDOWS } from "./useLiveHistory.js";
import type { LiveDays, LiveTimeframe } from "./useLiveHistory.js";

const TIMEFRAME_LABELS: Readonly<Record<LiveTimeframe, string>> = {
  day: "Daily",
  hour: "Hourly",
};

export function WindowControls({
  timeframe,
  days,
  busy,
  onChange,
}: {
  readonly timeframe: LiveTimeframe;
  readonly days: LiveDays;
  readonly busy: boolean;
  readonly onChange: (timeframe: LiveTimeframe, days: LiveDays) => void;
}) {
  return (
    <div className="research-time-selector">
      <TimeframeSelect
        timeframe={timeframe}
        busy={busy}
        onPick={(next) => onChange(next, days)}
      />
      <WindowSelect days={days} busy={busy} onPick={(next) => onChange(timeframe, next)} />
      <p className="ui-hint ui-hint--muted">
        A read pages backwards through OHLCV and the trade tape, so a longer window costs more
        upstream requests. The trade tape is capped by the API at 30 days regardless of the window
        chosen. What the read actually reached is stated in the coverage panel above the figures;
        nothing is interpolated to fill a gap.
      </p>
    </div>
  );
}

function TimeframeSelect({
  timeframe,
  busy,
  onPick,
}: {
  readonly timeframe: LiveTimeframe;
  readonly busy: boolean;
  readonly onPick: (next: LiveTimeframe) => void;
}) {
  return (
    <label className="ui-field">
      <span>Bucket size</span>
      <select
        className="ui-select"
        value={timeframe}
        disabled={busy}
        onChange={(event) => {
          // `find` over the closed set rather than trusting `event.target.value`: the
          // value is a string from the DOM, and only a member of the set may be used.
          const next = LIVE_TIMEFRAMES.find((value) => value === event.target.value);
          if (next !== undefined) onPick(next);
        }}
      >
        {LIVE_TIMEFRAMES.map((value) => (
          <option key={value} value={value}>
            {TIMEFRAME_LABELS[value]}
          </option>
        ))}
      </select>
    </label>
  );
}

function WindowSelect({
  days,
  busy,
  onPick,
}: {
  readonly days: LiveDays;
  readonly busy: boolean;
  readonly onPick: (next: LiveDays) => void;
}) {
  return (
    <label className="ui-field">
      <span>Window</span>
      <select
        className="ui-select"
        value={String(days)}
        disabled={busy}
        onChange={(event) => {
          const next = LIVE_WINDOWS.find((value) => String(value) === event.target.value);
          if (next !== undefined) onPick(next);
        }}
      >
        {LIVE_WINDOWS.map((value) => (
          <option key={value} value={String(value)}>
            Last {String(value)} days
          </option>
        ))}
      </select>
    </label>
  );
}
