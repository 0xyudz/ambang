import { describe, it, expect } from "vitest";

import { FIGURE_SPAN, clmmFigure } from "../../../../app/src/pages/methodology/curve-points.js";
import { concentratedIl } from "../../../../core/engine/il/concentrated.js";

/**
 * The arithmetic behind the CLMM figure.
 *
 * The figure's claim is "the gap between these two lines is impermanent loss". A
 * reader cannot check a picture, so the sample points are a function and this file
 * compares them against the engine's own `concentratedIl`. If the figure ever drew a
 * curve the engine does not compute, this is where it would show.
 */

const ENTRY = 1;
const LOWER_RATIO = 0.8;
const UPPER_RATIO = 1.25;

const OPTIONS = {
  entryPrice: ENTRY,
  lowerRatio: LOWER_RATIO,
  upperRatio: UPPER_RATIO,
  sizeUsd: 1_000,
  steps: 121,
} as const;

const FIGURE = clmmFigure(OPTIONS);

describe("the span", () => {
  it("runs from entry / 2 to entry * 2", () => {
    expect(FIGURE.priceMin).toBeCloseTo(ENTRY / FIGURE_SPAN, 12);
    expect(FIGURE.priceMax).toBeCloseTo(ENTRY * FIGURE_SPAN, 12);
  });

  it("is centred on the entry price geometrically, not arithmetically", () => {
    // Geometric sampling is the point: a 2x move and a 0.5x move lose the same
    // amount, so an even spacing in price would hide the symmetry.
    expect(FIGURE.priceMin * FIGURE.priceMax).toBeCloseTo(ENTRY ** 2, 12);
  });

  it("produces exactly the number of samples it was asked for", () => {
    expect(FIGURE.samples).toHaveLength(OPTIONS.steps);
  });

  it("puts the entry price on a sample, because the sampling is geometric", () => {
    // With 121 points across a span of 4, the midpoint index lands exactly on entry.
    const middle = FIGURE.samples[(OPTIONS.steps - 1) / 2];

    expect(middle).toBeDefined();
    expect(middle!.price).toBeCloseTo(ENTRY, 12);
  });

  it("increases monotonically in price", () => {
    const prices = FIGURE.samples.map((sample) => sample.price);
    const rising = prices.every((price, index) => index === 0 || price > prices[index - 1]!);

    expect(rising).toBe(true);
  });
});

describe("the position curve", () => {
  it("is worth exactly the deposit at the entry price", () => {
    const atEntry = FIGURE.samples.find((sample) => Math.abs(sample.price - ENTRY) < 1e-12);

    expect(atEntry).toBeDefined();
    expect(atEntry!.positionUsd).toBeCloseTo(OPTIONS.sizeUsd, 9);
  });

  it("agrees with the engine's own concentratedIl at every sample", () => {
    for (const sample of FIGURE.samples) {
      const expected = concentratedIl(
        { lower: FIGURE.lower, upper: FIGURE.upper, sizeUsd: OPTIONS.sizeUsd },
        ENTRY,
        sample.price,
      );
      const measured = sample.positionUsd / sample.holdUsd - 1;

      expect(measured).toBeCloseTo(expected, 9);
    }
  });

  it("is flat above the upper bound: the position is entirely quote token", () => {
    const above = FIGURE.samples.filter((sample) => sample.price > FIGURE.upper);
    const values = above.map((sample) => sample.positionUsd);
    const flat = values.every((value) => Math.abs(value - values[0]!) < 1e-9);

    expect(above.length).toBeGreaterThan(0);
    expect(flat).toBe(true);
  });

  it("is linear below the lower bound: the position is entirely base token", () => {
    const below = FIGURE.samples.filter((sample) => sample.price < FIGURE.lower);
    const first = below[0]!;
    const last = below[below.length - 1]!;
    const slope = (last.positionUsd - first.positionUsd) / (last.price - first.price);

    expect(below.length).toBeGreaterThan(0);
    for (const sample of below) {
      expect(sample.positionUsd).toBeCloseTo(
        first.positionUsd + slope * (sample.price - first.price),
        9,
      );
    }
  });

  it("has a value at the upper bound that is lower than the held value there", () => {
    // The whole figure is about this gap: above the range the position has stopped
    // earning and is entirely in the quote token.
    const atUpper = FIGURE.samples.reduce((closest, sample) =>
      Math.abs(sample.price - FIGURE.upper) < Math.abs(closest.price - FIGURE.upper)
        ? sample
        : closest,
    );

    expect(atUpper.positionUsd).toBeLessThan(atUpper.holdUsd);
  });
});

describe("the held-value line", () => {
  it("passes through the deposit at the entry price", () => {
    const atEntry = FIGURE.samples.find((sample) => Math.abs(sample.price - ENTRY) < 1e-12);

    expect(atEntry!.holdUsd).toBeCloseTo(OPTIONS.sizeUsd, 9);
  });

  it("is linear in price: a fixed token mix grows linearly with price", () => {
    // `V_hold(p) = x0*p + y0`, so the value is an affine function of price. It is
    // *not* proportional to price — that would need the entry composition to be
    // 50/50 in value, which a 0.8–1.25 range does not give. Asserting the affine
    // form is the honest version, and it is what the engine's `valueHeldAt` does.
    const [first, second] = FIGURE.samples;
    const slope = (second!.holdUsd - first!.holdUsd) / (second!.price - first!.price);

    for (const sample of FIGURE.samples) {
      expect(sample.holdUsd).toBeCloseTo(first!.holdUsd + slope * (sample.price - first!.price), 6);
    }
  });

  it("equals the position value only at the entry price", () => {
    for (const sample of FIGURE.samples) {
      const gap = sample.holdUsd - sample.positionUsd;
      if (Math.abs(sample.price - ENTRY) < 1e-12) {
        expect(gap).toBeCloseTo(0, 9);
      } else {
        expect(gap).toBeGreaterThan(0);
      }
    }
  });
});

describe("the value domain", () => {
  it("contains both curves", () => {
    for (const sample of FIGURE.samples) {
      expect(sample.positionUsd).toBeGreaterThanOrEqual(FIGURE.valueMin);
      expect(sample.positionUsd).toBeLessThanOrEqual(FIGURE.valueMax);
      expect(sample.holdUsd).toBeGreaterThanOrEqual(FIGURE.valueMin);
      expect(sample.holdUsd).toBeLessThanOrEqual(FIGURE.valueMax);
    }
  });

  it("is padded by a tenth of the span, so neither curve touches an edge", () => {
    const values = FIGURE.samples.flatMap((sample) => [sample.positionUsd, sample.holdUsd]);
    const low = Math.min(...values);
    const high = Math.max(...values);
    const pad = (high - low) * 0.1;

    expect(FIGURE.valueMin).toBeCloseTo(low - pad, 9);
    expect(FIGURE.valueMax).toBeCloseTo(high + pad, 9);
  });

  it("shares one domain across both curves, so the gap is drawn to scale", () => {
    // Two independent scales would each fill the plot and the gap — the thing the
    // figure is about — would be meaningless.
    expect(FIGURE.valueMax - FIGURE.valueMin).toBeGreaterThan(
      Math.max(...FIGURE.samples.map((sample) => sample.holdUsd)) -
        Math.min(...FIGURE.samples.map((sample) => sample.positionUsd)),
    );
  });
});

describe("the range", () => {
  it("is built from the entry price, not from the span", () => {
    expect(FIGURE.lower).toBeCloseTo(ENTRY * LOWER_RATIO, 12);
    expect(FIGURE.upper).toBeCloseTo(ENTRY * UPPER_RATIO, 12);
  });

  it("puts both bounds inside the drawn span, so the flat and linear regions are visible", () => {
    expect(FIGURE.lower).toBeGreaterThan(FIGURE.priceMin);
    expect(FIGURE.upper).toBeLessThan(FIGURE.priceMax);
  });

  it("carries the deposit, which is also the value at the entry price", () => {
    expect(FIGURE.sizeUsd).toBe(OPTIONS.sizeUsd);
  });
});

describe("the refusals", () => {
  it("refuses a single sample, which would divide by zero", () => {
    expect(() => clmmFigure({ ...OPTIONS, steps: 1 })).toThrow(RangeError);
  });

  it("refuses a non-integer step count", () => {
    expect(() => clmmFigure({ ...OPTIONS, steps: 4.5 })).toThrow(/steps must be an integer/);
  });

  it("refuses a non-positive lower ratio", () => {
    expect(() => clmmFigure({ ...OPTIONS, lowerRatio: 0 })).toThrow(/positive and ordered/);
  });

  it("refuses an upper ratio below the lower one", () => {
    expect(() => clmmFigure({ ...OPTIONS, upperRatio: 0.5 })).toThrow(/positive and ordered/);
  });
});
