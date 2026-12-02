import { describe, it, expect } from "vitest";

import {
  DISPLAY_LOCALE,
  MISSING_GLYPH,
  formatMissing,
  formatNumberId,
  formatNumberIdTrimmed,
  formatUsd,
  formatUsdCompact,
  formatUsdSigned,
  formatUsdWhole,
  missing,
} from "../../../core/format/usd.js";

/**
 * Exact strings, not `toContain`.
 *
 * The locale is the whole point of this file. A formatter that produces
 * `$1,234.56` on a judge's `en-US` machine while the screenshot shows
 * `$1.234,56` is a formatter that has failed, and only an exact assertion
 * catches that.
 */

describe("locale is pinned, not inherited", () => {
  it("names id-ID as the display locale", () => {
    expect(DISPLAY_LOCALE).toBe("id-ID");
  });

  it("uses a dot for thousands and a comma for decimals", () => {
    expect(formatNumberId(1234.56, 2)).toBe("1.234,56");
    expect(formatNumberId(1234567.891, 2)).toBe("1.234.567,89");
  });

  it("does not produce the en-US separators", () => {
    expect(formatNumberId(1234.56, 2)).not.toBe("1,234.56");
  });
});

describe("formatUsd", () => {
  it("prefixes the symbol and keeps two decimals", () => {
    expect(formatUsd(1234.56)).toBe("$1.234,56");
  });

  it("puts the minus before the symbol", () => {
    expect(formatUsd(-180)).toBe("-$180,00");
  });

  it("renders zero as a real zero", () => {
    expect(formatUsd(0)).toBe("$0,00");
  });

  it("normalizes negative zero instead of printing -$0,00", () => {
    // Intl renders -0 as "-0,00"; a negative zero is not a negative amount.
    expect(formatUsd(-0)).toBe("$0,00");
  });

  it("throws on NaN rather than showing it", () => {
    expect(() => formatUsd(Number.NaN)).toThrow(RangeError);
  });

  it("throws on Infinity", () => {
    expect(() => formatUsd(Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => formatUsd(Number.NEGATIVE_INFINITY)).toThrow(RangeError);
  });
});

describe("formatUsdSigned", () => {
  it("shows a plus for gains", () => {
    expect(formatUsdSigned(184)).toBe("+$184,00");
  });

  it("shows a minus for losses", () => {
    expect(formatUsdSigned(-180)).toBe("-$180,00");
  });

  it("shows a plus for zero, so a delta always reads as a delta", () => {
    expect(formatUsdSigned(0)).toBe("+$0,00");
  });

  it("throws on non-finite input", () => {
    expect(() => formatUsdSigned(Number.NaN)).toThrow(RangeError);
  });
});

describe("formatUsdWhole", () => {
  it("drops the decimals", () => {
    expect(formatUsdWhole(280)).toBe("$280");
    expect(formatUsdWhole(1234.9)).toBe("$1.235");
  });

  it("keeps the sign in front of the symbol", () => {
    expect(formatUsdWhole(-590)).toBe("-$590");
  });
});

describe("formatUsdCompact thresholds", () => {
  it("renders under a thousand as a plain integer", () => {
    expect(formatUsdCompact(412)).toBe("$412");
  });

  it("renders 999 without a unit", () => {
    expect(formatUsdCompact(999)).toBe("$999");
  });

  it("switches to ribu at 1,000", () => {
    expect(formatUsdCompact(1000)).toBe("$1 rb");
  });

  it("renders 12,400 with one decimal and a regular space", () => {
    const text = formatUsdCompact(12400);
    expect(text).toBe("$12,4 rb");
    // Intl uses U+00A0 here. A non-breaking space is invisible, survives
    // copy-paste, and would make this exact assertion fail on a machine whose
    // ICU data differs. Assert the byte.
    expect(text).not.toContain("\u00a0");
    expect(text).toContain(" ");
  });

  it("switches to juta just below a million, not at a million", () => {
    // 999,999 with one decimal rounds to 1,000.0, so a "rb" mantissa would read
    // "1.000 rb" — a unit that no longer means anything.
    expect(formatUsdCompact(999999)).toBe("$1 jt");
  });

  it("renders 1,200,000 with the Indonesian unit", () => {
    expect(formatUsdCompact(1200000)).toBe("$1,2 jt");
  });

  it("switches to mdr at a billion", () => {
    expect(formatUsdCompact(1200000000)).toBe("$1,2 mdr");
  });

  it("does not use Intl's English M or T", () => {
    expect(formatUsdCompact(1200000000)).not.toContain("M");
    expect(formatUsdCompact(1.5e12)).not.toContain("T");
    expect(formatUsdCompact(1.5e12)).toBe("$1.500 mdr");
  });

  it("keeps the sign in front of the symbol", () => {
    expect(formatUsdCompact(-1500)).toBe("-$1,5 rb");
  });

  it("throws on non-finite input", () => {
    expect(() => formatUsdCompact(Number.NaN)).toThrow(RangeError);
  });
});

describe("formatNumberIdTrimmed", () => {
  it("pads nothing", () => {
    expect(formatNumberIdTrimmed(1, 2)).toBe("1");
    expect(formatNumberIdTrimmed(1.25, 2)).toBe("1,25");
  });

  it("rounds to the maximum digits", () => {
    expect(formatNumberIdTrimmed(1.2345, 2)).toBe("1,23");
  });
});

describe("missing data is not zero", () => {
  it("carries a reason and a flag a component can branch on", () => {
    const value = missing("snapshot has no TVL for this pool");
    expect(value.isMissing).toBe(true);
    expect(value.reason).toBe("snapshot has no TVL for this pool");
  });

  it("renders as an em dash", () => {
    expect(formatMissing(missing("no data"))).toBe(MISSING_GLYPH);
    expect(MISSING_GLYPH).toBe("\u2014");
  });

  it("refuses to describe an absence without saying why", () => {
    expect(() => missing("")).toThrow(RangeError);
    expect(() => missing("   ")).toThrow(RangeError);
  });

  it("cannot be confused with a formatted zero", () => {
    expect(formatMissing(missing("no data"))).not.toBe(formatUsd(0));
  });

  it("refuses a real number widened into the missing type", () => {
    // A component that passes a genuine figure here would be replacing data with
    // a dash. That is the failure the MissingValue type exists to make
    // impossible, so it has to throw rather than render.
    const fake = { isMissing: false, reason: "not actually missing" } as unknown as {
      readonly isMissing: true;
      readonly reason: string;
    };
    expect(() => formatMissing(fake)).toThrow(RangeError);
  });
});
