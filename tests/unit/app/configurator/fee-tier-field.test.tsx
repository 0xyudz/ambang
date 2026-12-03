import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { FeeTierField } from "../../../../app/src/pages/configurator/FeeTierField.js";
import type { FeeTierSource } from "../../../../core/types/pool-meta.js";

/**
 * The line under the fee field.
 *
 * This is the only place the product explains where the fee number came from, so
 * the wording is a claim, not decoration. The measured defect it fixes: on
 * PancakeSwap the note read `Fee tier is required.` — a rejection of the user —
 * when the truth was that the venue publishes seventeen tiers and nobody recorded
 * which one this pool uses. Blaming the user for a gap in the data is worse than
 * saying nothing.
 */

const BOUNDS = { min: 0, max: 10 };

function render(props: {
  raw: string;
  error?: string | null;
  source?: FeeTierSource | null;
}): string {
  return renderToStaticMarkup(
    <FeeTierField
      raw={props.raw}
      error={props.error ?? null}
      source={props.source ?? null}
      onChange={() => undefined}
      bounds={BOUNDS}
    />,
  );
}

/** The note paragraph, without the surrounding markup. */
function note(html: string): string {
  const match = /id="fee-note">([^<]*)</.exec(html);
  return match?.[1] ?? "";
}

describe("FeeTierField", () => {
  it("says a venue-typical tier is typical, and warns it may not be this pool's", () => {
    const text = note(render({ raw: "0.3", source: "dex-default" }));

    expect(text).toBe(
      "Pre-filled with a typical tier for this venue. " +
        "Check your pool: it may charge a different one.",
    );
    expect(text).not.toContain("DEX default");
  });

  it("gives the reason the field is empty instead of blaming the user", () => {
    // The untouched-empty case, as the browser actually produces it: no value, no
    // source, AND the generic clamp rejection already attached. Passing `error`
    // here is the point — without it the guard is never exercised and the note
    // would silently fall back to `Fee tier is required.` This is the measured
    // PancakeSwap state.
    const text = note(render({ raw: "", error: "Fee tier is required.", source: null }));

    expect(text).toContain("No fee tier from the API and no typical tier recorded");
    expect(text).not.toBe("Fee tier is required.");
    expect(text).toContain("Enter the tier this pool charges");
  });

  it("keeps the rejection once the user has emptied a field that had a value", () => {
    // Different case: the user cleared it, so the generic rejection is correct.
    const text = note(render({ raw: "", error: "Fee tier is required.", source: "user" }));

    expect(text).toBe("Fee tier is required.");
  });

  it("reports a typed value the clamp rejects", () => {
    const text = note(render({ raw: "50", error: "Fee tier must be between 0% and 10%.", source: "user" }));

    expect(text).toBe("Fee tier must be between 0% and 10%.");
  });

  it("names a user-entered fee as the user's, never as a measurement", () => {
    const text = note(render({ raw: "0.3", source: "user" }));

    expect(text).toContain("from your input");
    expect(text).not.toContain("Coingecko");
  });

  it("names a measured fee as measured", () => {
    expect(note(render({ raw: "0.05", source: "api" }))).toContain("from the API");
  });

  it("marks the field invalid exactly when there is an error", () => {
    expect(render({ raw: "", error: "Fee tier is required." })).toContain('aria-invalid="true"');
    expect(render({ raw: "0.3", source: "dex-default" })).toContain('aria-invalid="false"');
  });
});
