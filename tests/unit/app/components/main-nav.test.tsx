import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { MainNav } from "../../../../app/src/components/MainNav.js";

/**
 * The nav's one job is to say where the reader is.
 *
 * The assertions pin the two ways that claim can fail: no item marked (the nav becomes a
 * list of places with no location), and more than one item marked (the reader is told
 * they are in two places). The third pins that the mark reaches the accessibility tree,
 * not only the stylesheet — a screen-reader user gets no accent wash.
 */

function render(currentRoute: string): string {
  return renderToStaticMarkup(<MainNav currentRoute={currentRoute} />);
}

describe("MainNav", () => {
  it("marks exactly one screen as current", () => {
    const html = render("result");
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  });

  it("marks the screen it was told about, not the first one", () => {
    const html = render("stability");
    // The label follows the attribute inside the same anchor, so the slice runs from
    // the marked anchor's opening tag to the next one.
    const marked = html.slice(html.indexOf('aria-current="page"'));
    const anchor = marked.slice(0, marked.indexOf("</a>"));

    expect(anchor).toContain("Stability");
    expect(anchor).not.toContain("Find Pool");
  });

  it("links all five steps", () => {
    const html = render("pools");

    for (const href of ["#/pools", "#/size", "#/result", "#/stability", "#/rolling"]) {
      expect(html).toContain(`href="${href}"`);
    }
  });

  it("marks nothing when the route is not a step, rather than guessing", () => {
    // The judge lab is reached from the footer and is not one of the five steps.
    // Marking a neighbour would tell the reader they are somewhere they are not.
    expect(render("judge-lab")).not.toContain('aria-current="page"');
  });

  it("puts the reference screens in the footer, not in the step nav", () => {
    const html = render("pools");

    expect(html).not.toContain("Methodology");
    expect(html).not.toContain("Judge Lab");
  });
});
