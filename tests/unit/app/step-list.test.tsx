import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { StepList } from "../../../app/src/pages/context/StepList.js";
import type { Step } from "../../../app/src/pages/context/StepList.js";
import type { Capability } from "../../../app/src/state/capability.js";

/**
 * The one rule this component exists to enforce: a step whose screen runs the engine is
 * not offered as a link unless a classification authorised the pool.
 *
 * ## Why this is the highest-stakes assertion in the new UI
 *
 * Every position screen already refuses an unauthorised pool with a sentence. That
 * refusal is correct and stays. The failure this component prevents is a *navigational*
 * one: a card or a landing page that renders a door, the reader clicks it, and the
 * destination explains that the click could never have worked. The brief calls that out
 * as a thing the product must not do, so it is asserted here rather than trusted to a
 * code review.
 *
 * ## Why "not a link" and not "a disabled link"
 *
 * A disabled anchor is still an anchor: it is focusable, it can be announced as a link,
 * and it navigates if the disabled handling is ever dropped. The withheld step is a
 * `div` with `aria-disabled`, so there is no href to follow in the first place.
 */

const SIZING: Step = {
  id: "size",
  href: "#/size?pool=abc",
  label: "Size a position",
  detail: "Build the parameters.",
  runsEngine: false,
};

const RESULT: Step = {
  id: "result",
  href: "#/result",
  label: "Read the result",
  detail: "Run one simulation.",
  runsEngine: true,
};

const AVAILABLE: Capability = { state: "simulation-available", reason: "ok", rule: null };
const RESEARCH: Capability = { state: "research-only", reason: "no registry (R01)", rule: "R01" };
const NO_DATA: Capability = { state: "data-unavailable", reason: "no file", rule: null };

function render(steps: readonly Step[], capability: Capability | null): string {
  return renderToStaticMarkup(<StepList steps={steps} capability={capability} />);
}

describe("a step that runs no engine is always a door", () => {
  it("links sizing even when the pool cannot be simulated", () => {
    // The configurator mints nothing and runs nothing. It is where a reader decides
    // whether a position is worth asking about, and it works for any recorded pool.
    const html = render([SIZING], RESEARCH);

    expect(html).toContain('href="#/size?pool=abc"');
    expect(html).not.toContain("aria-disabled");
  });
});

describe("a step that runs the engine is withheld without an authorization", () => {
  it("withholds the result link for a research-only pool", () => {
    const html = render([RESULT], RESEARCH);

    expect(html).not.toContain('href="#/result"');
    expect(html).toContain('aria-disabled="true"');
  });

  it("withholds the result link for a pool with no data", () => {
    expect(render([RESULT], NO_DATA)).not.toContain('href="#/result"');
  });

  it("names the rule that refused, so the reader can act on it", () => {
    const html = render([RESULT], RESEARCH);

    expect(html).toContain("R01");
    expect(html).toContain("Ambang cannot simulate it");
  });

  it("says the screen would refuse rather than implying the pool is bad", () => {
    expect(render([RESULT], RESEARCH)).toContain("The screen would refuse");
  });

  it("offers the result link once a classification authorised the pool", () => {
    const html = render([RESULT], AVAILABLE);

    expect(html).toContain('href="#/result"');
    expect(html).not.toContain("aria-disabled");
  });

  it("withholds the link while the capability is still unknown, rather than flashing a door", () => {
    // `null` is "not yet known", not a refusal. The link is absent for the moment it
    // takes to classify, so a reader never sees a door that is then withdrawn.
    const html = render([RESULT], null);

    expect(html).not.toContain('href="#/result"');
    expect(html).toContain("Checking whether this pool may be simulated");
  });

  it("never renders an anchor around a withheld step", () => {
    // The structural claim: not "the link is disabled" but "there is no link". A
    // disabled anchor would still be focusable and still carry an href.
    const html = render([RESULT], RESEARCH);

    expect(html.match(/<a /g)).toBeNull();
    expect(html).toContain("<div");
  });
});

describe("a mixed list", () => {
  it("keeps the door and withholds only the gated step", () => {
    const html = render([SIZING, RESULT], RESEARCH);

    expect(html).toContain('href="#/size?pool=abc"');
    expect(html).not.toContain('href="#/result"');
    expect(html.match(/<a /g)).toHaveLength(1);
  });

  it("renders every step's label and detail in both states", () => {
    // A withheld step still explains what it is. Deleting the description would leave
    // the reader with a name and a refusal and no idea what they are missing.
    const html = render([SIZING, RESULT], RESEARCH);

    expect(html).toContain("Size a position");
    expect(html).toContain("Read the result");
    expect(html).toContain("Run one simulation.");
  });

  it("renders nothing for an empty list rather than throwing", () => {
    expect(render([], AVAILABLE)).toContain("<ul");
  });
});
