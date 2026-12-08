import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { ViewToggle, VIEW_HINT } from "../../../../app/src/components/ViewToggle.js";
import { CapabilityStatus } from "../../../../app/src/components/CapabilityStatus.js";
import { Loading } from "../../../../app/src/components/Loading.js";

/**
 * The three primitives the new design system introduced, and the honesty rule each one
 * carries.
 *
 * ## Why these are asserted rather than eyeballed
 *
 * `ViewToggle` is the Basic / Advanced control. If it stopped reporting which view is
 * selected, a reader could not tell whether the page was showing them everything — and
 * the whole point of the control is that "Advanced" is a choice, not a hidden default.
 * `CapabilityStatus` is the one place the three capability states get a tone; if a
 * screen could pick its own, a pool could be lime on Discover and moss on its own page.
 * `Loading` exists because a silent pause and a measured absence look identical.
 *
 * `renderToStaticMarkup` is enough: all three are pure renders with no state and no
 * effect.
 */

const noop = () => undefined;

describe("ViewToggle", () => {
  it("reports the selected view through aria-pressed, not through class alone", () => {
    // A screen-reader user gets no lime fill. The selected state has to reach the
    // accessibility tree.
    const markup = renderToStaticMarkup(
      <ViewToggle mode="advanced" onChange={noop} label="How much detail to show" />,
    );

    expect(markup).toContain('aria-pressed="true"');
    expect(markup).toContain('aria-pressed="false"');
  });

  it("marks exactly one option as pressed", () => {
    const markup = renderToStaticMarkup(
      <ViewToggle mode="basic" onChange={noop} label="How much detail to show" />,
    );

    const pressed = markup.match(/aria-pressed="true"/g) ?? [];
    expect(pressed).toHaveLength(1);
  });

  it("names the group, so the two buttons are not just 'Basic' and 'Advanced' in a void", () => {
    const markup = renderToStaticMarkup(
      <ViewToggle mode="basic" onChange={noop} label="How much detail to show" />,
    );

    expect(markup).toContain('role="group"');
    expect(markup).toContain('aria-label="How much detail to show"');
  });

  it("offers both views in every state, so the reader can always switch back", () => {
    for (const mode of ["basic", "advanced"] as const) {
      const markup = renderToStaticMarkup(<ViewToggle mode={mode} onChange={noop} label="Detail" />);
      expect(markup).toContain("Basic view");
      expect(markup).toContain("Advanced view");
    }
  });

  it("says what Advanced reveals, rather than leaving it to be discovered", () => {
    // "Advanced" that hides something is only honest if the reader is told what.
    expect(VIEW_HINT).toMatch(/evidence|snapshot|rule/i);
  });

  it("does not promise a radiogroup it cannot operate", () => {
    // A `radiogroup` promises arrow-key roving. Two buttons with `aria-pressed` do not,
    // and claiming the role without the behaviour is worse than not claiming it.
    const markup = renderToStaticMarkup(
      <ViewToggle mode="basic" onChange={noop} label="Detail" />,
    );

    expect(markup).not.toContain('role="radiogroup"');
    expect(markup).not.toContain('role="radio"');
  });
});

describe("CapabilityStatus", () => {
  it("gives only simulation-available the lime tone", () => {
    const markup = renderToStaticMarkup(<CapabilityStatus state="simulation-available" />);

    expect(markup).toContain("ui-status--grant");
  });

  it("keeps research-only neutral, because it is a fact about Ambang and not the pool", () => {
    // The single confusion this product must not create: "we cannot analyse this" read as
    // "this pool is bad". A loud chip would say the second.
    const markup = renderToStaticMarkup(<CapabilityStatus state="research-only" />);

    expect(markup).not.toContain("ui-status--grant");
    expect(markup).not.toContain("ui-status--absent");
  });

  it("marks data-unavailable as absent rather than as an error", () => {
    const markup = renderToStaticMarkup(<CapabilityStatus state="data-unavailable" />);

    expect(markup).toContain("ui-status--absent");
    expect(markup).not.toContain("ui-empty--error");
  });

  it("prints the same three words the capability table defines", () => {
    // One vocabulary. A chip that invented its own wording would let Discover and the
    // pool page describe the same state two ways.
    expect(renderToStaticMarkup(<CapabilityStatus state="simulation-available" />)).toContain(
      "Simulation available",
    );
    expect(renderToStaticMarkup(<CapabilityStatus state="research-only" />)).toContain(
      "Research only",
    );
    expect(renderToStaticMarkup(<CapabilityStatus state="data-unavailable" />)).toContain(
      "Data unavailable",
    );
  });

  it("carries a hint when the three words need one more sentence", () => {
    const markup = renderToStaticMarkup(
      <CapabilityStatus state="research-only" hint="The engine has no model for this mechanism." />,
    );

    expect(markup).toContain("The engine has no model for this mechanism.");
  });
});

describe("Loading", () => {
  it("announces itself once, politely", () => {
    const markup = renderToStaticMarkup(<Loading>Reading the catalogue…</Loading>);

    expect(markup).toContain('role="status"');
    expect(markup).toContain("Reading the catalogue…");
  });

  it("hides the dots from the accessibility tree", () => {
    // "dot, dot, dot" before the sentence is noise.
    const markup = renderToStaticMarkup(<Loading>Reading…</Loading>);

    expect(markup).toContain('aria-hidden="true"');
  });

  it("names what is being read rather than saying only 'Loading'", () => {
    // A bare spinner says "wait" without saying what for. The caller supplies the noun.
    const markup = renderToStaticMarkup(<Loading>Reading recorded days…</Loading>);

    expect(markup).toContain("Reading recorded days…");
  });
});
