import type { ReactNode } from "react";

import { formatUsd } from "../../../../core/format/usd.js";
import { formatPctPoints } from "../../../../core/format/pct.js";
import { COMMITTED_WORDS } from "./sizing-subject.js";
import type { BoundsPreviewResult } from "./bounds-preview.js";
import type { SeriesWords } from "./sizing-subject.js";

/**
 * The absolute bounds, before the user commits to them.
 *
 * This is the screen's whole reason for existing. A width of "±10%" is not a
 * decision until it reads as two prices, and the translation has to happen while
 * the slider is still moving — not on the next page.
 *
 * The offsets under each bound are computed from the bounds themselves rather
 * than echoed from the requested width, so a broken `computeBounds` shows up here
 * as two numbers that disagree with the slider. They are displayed, not asserted
 * away: a silent mismatch is the bug worth seeing.
 */
export function BoundsPreview({
  preview,
  words = COMMITTED_WORDS,
}: {
  readonly preview: BoundsPreviewResult;
  /** The vocabulary of the series: the spot note names where the last close came from. */
  readonly words?: SeriesWords;
}) {
  if (!preview.ok) return <Unavailable reason={preview.reason} />;

  return (
    <div className="bounds-preview">
      <dl className="bounds-preview__grid">
        <Row
          label="Spot"
          value={formatUsd(preview.spot)}
          note={`last close in the ${words.series}`}
        />
        <Row
          label="Lower threshold"
          value={formatUsd(preview.bounds.lower)}
          note={formatPctPoints(preview.lowerOffsetPct)}
        />
        <Row
          label="Upper threshold"
          value={formatUsd(preview.bounds.upper)}
          note={formatPctPoints(preview.upperOffsetPct)}
        />
      </dl>
      <p className="bounds-preview__note">
        Centred on the entry price {formatUsd(preview.entryPrice)}, the first close of the lookback
        window — the price you would have entered at. The pool has since moved{" "}
        {formatPctPoints(preview.spotVsEntryPct)} against it.
      </p>
    </div>
  );
}

function Unavailable({ reason }: { readonly reason: string }) {
  return (
    <div className="bounds-preview bounds-preview--unavailable">
      <p className="bounds-preview__reason">{reason}</p>
    </div>
  );
}

function Row({
  label,
  value,
  note,
}: {
  readonly label: string;
  readonly value: ReactNode;
  readonly note: string;
}) {
  return (
    <div className="bounds-preview__row">
      <dt>{label}</dt>
      <dd className="num">{value}</dd>
      <dd className="bounds-preview__offset num">{note}</dd>
    </div>
  );
}
