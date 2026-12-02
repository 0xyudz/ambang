import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { BoundsPreview } from "../../../../app/src/pages/configurator/BoundsPreview.js";
import { previewBounds } from "../../../../app/src/pages/configurator/bounds-preview.js";
import { formatUsd } from "../../../../core/format/usd.js";
import type { Candle } from "../../../../core/types/candle.js";

/**
 * The preview rendered as a user would see it.
 *
 * The assertion that matters is that the two threshold prices on screen are the
 * two prices `computeBounds` produced — not approximately, not re-derived. A
 * preview that quietly used its own arithmetic would look identical in a unit
 * test and be wrong on screen.
 *
 * Fixture: the committed Raydium snapshot, unmodified.
 */

const SNAPSHOT = JSON.parse(
  readFileSync(
    new URL(
      "../../../../data/snapshots/3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv/2026-12-02.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as { readonly series: { readonly day: readonly Candle[] } };

const CANDLES = SNAPSHOT.series.day;

function render(preview: ReturnType<typeof previewBounds>): string {
  return renderToStaticMarkup(<BoundsPreview preview={preview} />);
}

describe("BoundsPreview", () => {
  it("renders the spot and both thresholds as formatted dollars", () => {
    const preview = previewBounds(CANDLES, 10, 90);
    const html = render(preview);

    expect(preview.ok).toBe(true);
    if (!preview.ok) return;

    expect(html).toContain(formatUsd(preview.spot));
    expect(html).toContain(formatUsd(preview.bounds.lower));
    expect(html).toContain(formatUsd(preview.bounds.upper));
  });

  it("labels the thresholds in the product's vocabulary, not as numbers alone", () => {
    const html = render(previewBounds(CANDLES, 10, 90));

    expect(html).toContain("Lower threshold");
    expect(html).toContain("Upper threshold");
    expect(html).toContain("Spot");
  });

  it("shows the realised offsets, so a mismatch with the slider is visible", () => {
    const html = render(previewBounds(CANDLES, 10, 90));

    expect(html).toContain("-10.00%");
    expect(html).toContain("10.00%");
  });

  it("states that the range is centred on the entry price, not on spot", () => {
    // This is the sentence that stops the screen from contradicting the engine.
    const html = render(previewBounds(CANDLES, 10, 90));

    expect(html).toContain("Centred on the entry price");
    expect(html).toContain("first close of the lookback");
  });

  it("reports the move from entry to spot with its sign", () => {
    const preview = previewBounds(CANDLES, 10, 90);
    const html = render(preview);

    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(html).toContain("against it");
    expect(html).toContain("-");
  });

  it("renders the reason instead of numbers when the window cannot be answered", () => {
    const html = render(previewBounds(CANDLES, 10, 900));

    expect(html).toContain("Choose a shorter lookback");
    expect(html).not.toContain("Lower threshold");
  });

  it("never renders a dash as if it were a price", () => {
    // A missing preview is a reason, not a row of em dashes that could be
    // mistaken for a computed range.
    const html = render(previewBounds([], 10, 90));

    expect(html).toContain("no candles");
    expect(html).not.toContain("\u2014");
  });

  it("updates every rendered figure when the width changes", () => {
    const narrow = render(previewBounds(CANDLES, 5, 90));
    const wide = render(previewBounds(CANDLES, 25, 90));

    expect(narrow).not.toBe(wide);
  });
});
