import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { FeeTierField } from "../../../../app/src/pages/configurator/FeeTierField.js";
import { LookbackInput } from "../../../../app/src/pages/configurator/LookbackInput.js";
import { SizeInput } from "../../../../app/src/pages/configurator/SizeInput.js";
import { WidthInput } from "../../../../app/src/pages/configurator/WidthInput.js";
import { APP_CONFIG, fieldBounds, fieldDisplayBounds } from "../../../../app/src/pages/configurator/param-fields.js";

/**
 * The inputs' own `min`/`max` attributes, as rendered.
 *
 * A number field with no `min` lets the browser's stepper and its native
 * validation accept values the engine's clamp rejects. That produces the worst
 * kind of disagreement: the control says the value is fine, the message under it
 * says it is not.
 *
 * Each component takes its bounds as a prop, so these tests render it twice with
 * two different ranges. Asserting only the shipped values would pass for a
 * hand-typed literal that happened to match them, which is exactly the failure
 * this file exists to catch.
 */

const FIELD = { raw: "10", error: null };
const NARROW = { min: 2, max: 40 };

function attr(html: string, name: string): string | null {
  const match = new RegExp(`${name}="([^"]*)"`).exec(html);
  return match?.[1] ?? null;
}

function allAttrs(html: string, name: string): readonly string[] {
  return [...html.matchAll(new RegExp(`${name}="([^"]*)"`, "g"))].map((match) => match[1]!);
}

describe("WidthInput renders the bounds it is given", () => {
  const shipped = fieldBounds("widthPct");

  it("puts the same minimum on the number field and the slider", () => {
    const html = renderToStaticMarkup(
      <WidthInput field={FIELD} onChange={() => {}} context={null} bounds={shipped} />,
    );

    expect(allAttrs(html, "min")).toEqual([String(shipped.min), String(shipped.min)]);
  });

  it("puts the same maximum on the number field and the slider", () => {
    const html = renderToStaticMarkup(
      <WidthInput field={FIELD} onChange={() => {}} context={null} bounds={shipped} />,
    );

    // Two controls, one range. A slider that could reach a value the field
    // rejects would make the same state render two different verdicts.
    expect(allAttrs(html, "max")).toEqual([String(shipped.max), String(shipped.max)]);
  });

  it("follows a narrowed bound instead of rendering the shipped one", () => {
    const html = renderToStaticMarkup(
      <WidthInput field={FIELD} onChange={() => {}} context={null} bounds={NARROW} />,
    );

    expect(allAttrs(html, "min")).toEqual(["2", "2"]);
    expect(allAttrs(html, "max")).toEqual(["40", "40"]);
  });

  it("ends the mark scale where the slider actually ends", () => {
    // A fixed `99` beside a maximum of 40 would draw a scale the control cannot
    // reach, so the last mark is derived from the bound.
    const html = renderToStaticMarkup(
      <WidthInput field={FIELD} onChange={() => {}} context={null} bounds={NARROW} />,
    );

    expect(html).toContain("40%");
    expect(html).not.toContain("99%");
    expect(html).not.toContain("50%");
  });

  it("clamps a typed value above the maximum into the slider, without touching the field", () => {
    const html = renderToStaticMarkup(
      <WidthInput
        field={{ raw: "500", error: null }}
        onChange={() => {}}
        context={null}
        bounds={shipped}
      />,
    );

    // The slider shows the maximum because it cannot represent 500; the number
    // field still shows what the user typed, so they can see and fix it.
    expect(html).toContain('value="500"');
    expect(html).toContain(`value="${shipped.max}"`);
  });
});

describe("SizeInput renders the bounds it is given", () => {
  it("renders the shipped size clamp", () => {
    const bounds = fieldBounds("size");
    const html = renderToStaticMarkup(
      <SizeInput field={{ raw: "1000", error: null }} onChange={() => {}} tvlUsd={5_000_000} bounds={bounds} />,
    );

    expect(attr(html, "min")).toBe(String(APP_CONFIG.clamps.size.min));
    expect(attr(html, "max")).toBe(String(APP_CONFIG.clamps.size.max));
  });

  it("follows a narrowed bound", () => {
    const html = renderToStaticMarkup(
      <SizeInput field={{ raw: "1000", error: null }} onChange={() => {}} tvlUsd={5_000_000} bounds={NARROW} />,
    );

    expect(attr(html, "min")).toBe("2");
    expect(attr(html, "max")).toBe("40");
  });
});

describe("LookbackInput renders the bounds it is given", () => {
  const options = [{ days: 30, available: true, reason: null }] as const;

  it("renders the shipped lookback clamp on the custom field", () => {
    const bounds = fieldBounds("lookbackDays");
    const html = renderToStaticMarkup(
      <LookbackInput
        field={{ raw: "90", error: null }}
        onChange={() => {}}
        options={options}
        availableDays={216}
        bounds={bounds}
      />,
    );

    expect(attr(html, "min")).toBe(String(APP_CONFIG.clamps.lookbackDays.min));
    expect(attr(html, "max")).toBe(String(APP_CONFIG.clamps.lookbackDays.max));
  });

  it("follows a narrowed bound", () => {
    const html = renderToStaticMarkup(
      <LookbackInput
        field={{ raw: "90", error: null }}
        onChange={() => {}}
        options={options}
        availableDays={216}
        bounds={NARROW}
      />,
    );

    expect(attr(html, "min")).toBe("2");
    expect(attr(html, "max")).toBe("40");
  });
});

describe("FeeTierField renders percent, and the caller converts", () => {
  const bounds = fieldDisplayBounds("feeTier");

  it("renders 0 and 10, not the 0.1 the clamp holds", () => {
    const html = renderToStaticMarkup(
      <FeeTierField raw="0.25" error={null} source="user" onChange={() => {}} bounds={bounds} />,
    );

    expect(attr(html, "min")).toBe("0");
    expect(attr(html, "max")).toBe("10");
  });

  it("matches the bound the message states", () => {
    // The message says "between 0% and 10%", so the attribute must say the same
    // two numbers. A field that accepted 11 while the message said 10 would be
    // two different claims about one input.
    const html = renderToStaticMarkup(
      <FeeTierField
        raw="11"
        error="Fee tier must be between 0% and 10%."
        source={null}
        onChange={() => {}}
        bounds={bounds}
      />,
    );

    expect(html).toContain("between 0% and 10%");
    expect(attr(html, "max")).toBe("10");
  });

  it("follows a widened bound", () => {
    const html = renderToStaticMarkup(
      <FeeTierField raw="0.25" error={null} source="user" onChange={() => {}} bounds={{ min: 0, max: 25 }} />,
    );

    expect(attr(html, "max")).toBe("25");
  });
});
