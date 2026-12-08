import { describe, it, expect } from "vitest";

import {
  absent,
  present,
  requireValue,
  valueOrNull,
} from "../../../core/market/observed.js";

describe("present carries a value", () => {
  it("round-trips a string", () => {
    const observed = present("123.45");

    expect(observed.present).toBe(true);
    if (observed.present) expect(observed.value).toBe("123.45");
  });

  it("carries a zero as a real measurement, not as absence", () => {
    const observed = present(0);

    expect(observed.present).toBe(true);
    expect(valueOrNull(observed)).toBe(0);
  });
});

describe("absent always carries a reason", () => {
  it("keeps the reason", () => {
    const observed = absent<string>("the API omitted reserve_in_usd");

    expect(observed.present).toBe(false);
    if (!observed.present) expect(observed.reason).toContain("reserve_in_usd");
  });

  it("refuses a blank reason, because an unexplained dash is not honest", () => {
    expect(() => absent<string>("")).toThrow(/needs a reason/);
    expect(() => absent<string>("   ")).toThrow(/needs a reason/);
  });

  it("is not the same thing as a zero", () => {
    // The substitution this whole type exists to prevent.
    expect(valueOrNull(absent<number>("not reported"))).toBeNull();
    expect(valueOrNull(absent<number>("not reported"))).not.toBe(0);
  });
});

describe("requireValue fails loudly for identity fields", () => {
  it("returns a present value", () => {
    expect(requireValue(present("pool-address"), "address")).toBe("pool-address");
  });

  it("throws naming the field and the reason", () => {
    expect(() => requireValue(absent<string>("missing"), "poolAddress")).toThrow(
      /poolAddress is absent \(missing\)/,
    );
  });
});
