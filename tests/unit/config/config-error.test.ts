import { describe, it, expect } from "vitest";

import { ConfigError } from "../../../config/config-error.js";

describe("ConfigError", () => {
  it("prefixes the detail with the file it refers to", () => {
    const error = new ConfigError("costs.gasUsd must be a finite number");
    expect(error.message).toBe(
      "config/config.json is invalid: costs.gasUsd must be a finite number",
    );
  });

  it("keeps the name so callers can distinguish it from a code bug", () => {
    const error = new ConfigError("anything");
    expect(error.name).toBe("ConfigError");
    expect(error).toBeInstanceOf(Error);
  });
});
