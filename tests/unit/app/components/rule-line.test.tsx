import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { RuleLine, stripRule } from "../../../../app/src/components/RuleLine.js";
import type { Capability } from "../../../../app/src/state/capability.js";

/**
 * The rule line, and the duplication it was written to remove.
 *
 * ## Why this is asserted
 *
 * Every capability sentence `capability.ts` produces already ends with `(rule R01).`,
 * because the sentence is read on its own in contexts that do not print the id separately.
 * The three screens that *do* print it separately rendered
 *
 *     Rule R01: registry-malformed (rule R01)
 *
 * on the product's main screen. The bug is not a crash and it survived review because
 * each of the three copies looked reasonable in isolation. So the assertion is mechanical:
 * the id appears exactly once, and the prose does not repeat it.
 */

const RESEARCH: Capability = {
  state: "research-only",
  reason: "registry-malformed (rule R01).",
  rule: "R01",
};

describe("stripRule", () => {
  it("removes a trailing parenthetical that names the same rule", () => {
    expect(stripRule("registry-malformed (rule R01).", "R01")).toBe("registry-malformed.");
  });

  it("keeps the closing period the parenthetical sat after", () => {
    // Without this the line would end mid-sentence: "Rule R01: registry-malformed"
    expect(stripRule("registry-malformed (rule R01).", "R01")).toMatch(/\.$/);
  });

  it("leaves a parenthetical naming a DIFFERENT rule alone", () => {
    // The classifier may explain itself by citing another rule. Eating that would delete
    // a sentence the classifier wrote.
    expect(stripRule("blocked by R41 (rule R41).", "R01")).toBe("blocked by R41 (rule R41).");
  });

  it("leaves an unrelated trailing parenthetical alone", () => {
    expect(stripRule("no snapshot (not read).", "R01")).toBe("no snapshot (not read).");
  });

  it("leaves a sentence with no parenthetical unchanged", () => {
    expect(stripRule("registry-malformed.", "R01")).toBe("registry-malformed.");
  });
});

describe("RuleLine", () => {
  it("prints the rule id exactly once", () => {
    const html = renderToStaticMarkup(<RuleLine capability={RESEARCH} className="pool-card__rule" />);

    const occurrences = html.match(/R01/g) ?? [];
    expect(occurrences).toHaveLength(1);
  });

  it("still prints the reason and the id, so the line stays traceable", () => {
    const html = renderToStaticMarkup(<RuleLine capability={RESEARCH} className="pool-card__rule" />);

    expect(html).toContain("registry-malformed");
    expect(html).toContain("<code>R01</code>");
  });

  it("renders the bare reason when no rule fired", () => {
    // `data-unavailable` carries a loader message and `rule: null`. There is no id to
    // print and no parenthetical to strip.
    const html = renderToStaticMarkup(
      <RuleLine
        capability={{ state: "data-unavailable", reason: "The file could not be read.", rule: null }}
        className="pool-card__rule"
      />,
    );

    expect(html).toContain("The file could not be read.");
    expect(html).not.toContain("Rule");
    expect(html).not.toContain("<code>");
  });

  it("uses the caller's class, so each surface keeps its own type scale", () => {
    const html = renderToStaticMarkup(<RuleLine capability={RESEARCH} className="focus-pool__rule" />);

    expect(html).toContain('class="focus-pool__rule"');
  });

  it("renders a line for a refused mechanism (R41) without repeating it", () => {
    const unsupported: Capability = {
      state: "research-only",
      reason: "The mechanism was identified as raydium:poolstate-clmm, and the engine has no model for it (rule R41).",
      rule: "R41",
    };

    const html = renderToStaticMarkup(<RuleLine capability={unsupported} className="pool-card__rule" />);
    expect((html.match(/R41/g) ?? [])).toHaveLength(1);
    expect(html).toContain("no model for it.");
  });
});
