import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { MainNav } from "../../../../app/src/components/MainNav.js";

/**
 * The nav's one job is to say where the reader is.
 *
 * The assertions pin the three ways that claim can fail: no item marked (the nav becomes
 * a list of places with no location), more than one item marked (the reader is told they
 * are in two places), and the wrong item marked (they are told they are somewhere they
 * are not). A fourth pins that the mark reaches the accessibility tree, not only the
 * stylesheet — a screen-reader user gets no accent wash.
 *
 * ## Why `page` and `true` are both asserted
 *
 * The four links lead to four landing pages. When a landing page is showing, the link
 * leads to the page being read, which is `aria-current="page"`. When a screen *inside*
 * an area is showing, the link leads elsewhere inside the same area, which is `true`.
 * Collapsing the two would make the nav claim a link is the current page when it is not.
 */

function render(currentRoute: string): string {
  return renderToStaticMarkup(<MainNav currentRoute={currentRoute} />);
}

/** The opening tag and text of the one marked anchor. */
function markedAnchor(html: string): string {
  const start = html.indexOf("aria-current=");
  if (start === -1) return "";

  const open = html.lastIndexOf("<a", start);
  return html.slice(open, html.indexOf("</a>", start));
}

describe("MainNav: which area is marked", () => {
  it("marks exactly one area, whichever screen is showing", () => {
    for (const route of ["discover", "pool", "size", "result", "stability", "rolling"]) {
      expect(render(route).match(/aria-current=/g)).toHaveLength(1);
    }
  });

  it("marks the area that owns the screen, not the first item", () => {
    expect(markedAnchor(render("stability"))).toContain("Intelligence");
    expect(markedAnchor(render("result"))).toContain("Planner");
    expect(markedAnchor(render("pool"))).toContain("Discover");
    expect(markedAnchor(render("research"))).toContain("Research");
  });

  it("marks a landing page as the current page", () => {
    // The link leads to the page being read, so `page` is the true statement.
    expect(markedAnchor(render("planner"))).toContain('aria-current="page"');
    expect(markedAnchor(render("planner"))).toContain("Planner");
  });

  it("marks a screen inside an area as current without claiming it is that page", () => {
    // `#/result` is not `#/planner`. Saying `page` here would tell a screen reader the
    // reader is on the Planner landing page when they are on a result.
    const anchor = markedAnchor(render("result"));

    expect(anchor).toContain('aria-current="true"');
    expect(anchor).not.toContain('aria-current="page"');
  });

  it("marks nothing when the route belongs to no area, rather than guessing", () => {
    // Methodology and the judge lab are reached from the footer and are not places to
    // work. Marking a neighbour would tell the reader they are somewhere they are not.
    expect(render("methodology")).not.toContain("aria-current");
    expect(render("judge-lab")).not.toContain("aria-current");
  });

  it("marks nothing for a route name it does not recognise", () => {
    expect(render("pools")).not.toContain("aria-current");
    expect(render("")).not.toContain("aria-current");
  });
});

describe("MainNav: the four areas", () => {
  it("links all four, and only those four", () => {
    const html = render("discover");

    for (const href of ["#/discover", "#/planner", "#/intelligence", "#/research"]) {
      expect(html).toContain(`href="${href}"`);
    }
    expect(html.match(/<a /g)).toHaveLength(4);
  });

  it("does not put the reference screens in the nav", () => {
    // They live in the footer. A fifth and sixth item here would suggest they are jobs
    // rather than ways to check the work.
    const html = render("discover");

    expect(html).not.toContain("Methodology");
    expect(html).not.toContain("Judge Lab");
  });

  it("does not list the screens inside an area, only the area", () => {
    // A row of nine links asks a reader to know what `Stability` is before they can
    // decide whether to click it.
    const html = render("discover");

    expect(html).not.toContain("Stability");
    expect(html).not.toContain("Rolling");
    expect(html).not.toContain("Find Pool");
  });

  it("names the nav for assistive technology", () => {
    expect(render("discover")).toContain('aria-label="Main navigation"');
  });
});
