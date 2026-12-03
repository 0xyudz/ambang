import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { AssumptionLine } from "../../../../app/src/pages/result/AssumptionLine.js";
import { BandDisplay } from "../../../../app/src/pages/result/BandDisplay.js";
import { MissingFigure } from "../../../../app/src/pages/result/MissingFigure.js";
import { missing } from "../../../../core/format/usd.js";
import type { FeeBand } from "../../../../core/engine/fees/sensitivity-band.js";

/**
 * The small components, tested for the one thing each of them decides.
 *
 * These are deliberately narrow: a formatter test proves the string, and a card
 * test proves the string appears. What is left is the decision each component
 * makes about *when* to show what — an empty assumption is refused, a degenerate
 * band is not rendered as a range, a dash carries its reason.
 */

function band(overrides: Partial<FeeBand> = {}): FeeBand {
  return {
    low: 260.09099397570867,
    mid: 520.1354394553407,
    high: 1040.0847349021478,
    tvlAssumed: { low: 11_173_054.659, mid: 5_586_527.3295, high: 2_793_263.66475 },
    ...overrides,
  };
}

describe("AssumptionLine", () => {
  it("renders the text as a visible paragraph, not a tooltip", () => {
    // The brief says this twice: visible text, no info icon. A `title` attribute
    // would satisfy a screenshot and fail the requirement.
    const html = renderToStaticMarkup(<AssumptionLine text="Fee      fee tier 0.25%" />);

    expect(html).toBe('<p class="assumption">Fee      fee tier 0.25%</p>');
    expect(html).not.toContain("title=");
  });

  it("refuses an empty line, which would look like a figure with no assumptions", () => {
    // Silence is the failure mode: a blank line reads as "checked, nothing to
    // declare" rather than "the author forgot".
    expect(() => renderToStaticMarkup(<AssumptionLine text="" />)).toThrow(/empty assumption line/);
    expect(() => renderToStaticMarkup(<AssumptionLine text="   " />)).toThrow(/empty assumption/);
  });
});

describe("BandDisplay", () => {
  it("renders the mid fee and the band it came from", () => {
    const html = renderToStaticMarkup(<BandDisplay band={band()} />);

    expect(html).toContain("$520");
    expect(html).toContain("band $260 \u2013 $1,040");
  });

  it("says the TVL is unavailable when all three values are equal", () => {
    // A band of one value is not a narrow band; it is a band that could not be
    // computed. `$412 – $412` would read as extraordinary precision.
    const html = renderToStaticMarkup(<BandDisplay band={band({ low: 412, mid: 412, high: 412 })} />);

    expect(html).toContain("TVL not available");
    expect(html).toContain("$412");
    expect(html).not.toContain("band $412");
  });

  it("never hides the band behind a toggle or a title", () => {
    const html = renderToStaticMarkup(<BandDisplay band={band()} />);

    expect(html).not.toContain("<details");
    expect(html).not.toContain("title=");
  });

  it("treats a band whose edges differ by a cent as usable", () => {
    // The check is equality, not a tolerance: two values that differ at all are
    // two assumptions, and rounding them together would be a display decision made
    // in the wrong layer.
    const html = renderToStaticMarkup(<BandDisplay band={band({ low: 519.99, mid: 520, high: 520.01 })} />);

    expect(html).toContain("band $520 \u2013 $520");
    expect(html).not.toContain("TVL not available");
  });
});

describe("MissingFigure", () => {
  it("renders a dash with the reason attached, never a zero", () => {
    const html = renderToStaticMarkup(
      <MissingFigure value={missing("This window has no daily closes.")} />,
    );

    expect(html).toContain("\u2014");
    expect(html).toContain('title="This window has no daily closes."');
    expect(html).not.toContain("0");
  });
});
