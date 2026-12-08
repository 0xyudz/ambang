import { describe, it, expect } from "vitest";

import {
  classifyCompleteness,
  completenessSentence,
} from "../../../core/market/completeness.js";

describe("an empty page is the only positive evidence of completeness", () => {
  it("reports complete when the loop ended on an empty page", () => {
    const result = classifyCompleteness({
      pages: 3,
      rows: 40,
      pageCap: null,
      endedOnEmptyPage: true,
    });

    expect(result.status).toBe("complete");
    expect(result.reason).toBeNull();
    expect(result.pages).toBe(3);
  });

  it("reports an empty first page as complete, not as a failed search", () => {
    // A nonsense query returns zero rows. Calling that incomplete would make
    // "no such pool" indistinguishable from "I gave up looking".
    const result = classifyCompleteness({
      pages: 1,
      rows: 0,
      pageCap: null,
      endedOnEmptyPage: true,
    });

    expect(result.status).toBe("complete");
  });
});

describe("hitting a page cap is incomplete and says so", () => {
  it("reports incomplete with the cap in the reason", () => {
    const result = classifyCompleteness({
      pages: 5,
      rows: 100,
      pageCap: 5,
      endedOnEmptyPage: false,
    });

    expect(result.status).toBe("incomplete");
    expect(result.reason).toContain("5-page ceiling");
    expect(result.reason).toContain("last-page marker");
  });

  it("keeps a full page of rows rather than discarding a partial result", () => {
    const result = classifyCompleteness({
      pages: 5,
      rows: 100,
      pageCap: 5,
      endedOnEmptyPage: false,
    });

    expect(result.pages).toBe(5);
  });
});

describe("a loop that stopped for an unknown reason is incomplete", () => {
  it("reports incomplete when no cap and no empty page ended it", () => {
    const result = classifyCompleteness({
      pages: 2,
      rows: 40,
      pageCap: null,
      endedOnEmptyPage: false,
    });

    expect(result.status).toBe("incomplete");
    expect(result.reason).toContain("never observed");
  });

  it("reports incomplete when no page was fetched at all", () => {
    const result = classifyCompleteness({
      pages: 0,
      rows: 0,
      pageCap: 5,
      endedOnEmptyPage: false,
    });

    expect(result.status).toBe("incomplete");
    expect(result.pages).toBe(0);
    expect(result.reason).toContain("No page was fetched");
  });
});

describe("the sentence matches the verdict", () => {
  it("never prints all-results wording for an incomplete result", () => {
    const sentence = completenessSentence({
      status: "incomplete",
      reason: "Stopped at the caller's 5-page ceiling.",
      pages: 5,
    });

    expect(sentence).toContain("Incomplete");
    expect(sentence).not.toContain("Complete:");
  });

  it("names the page count for a complete result", () => {
    const sentence = completenessSentence({ status: "complete", reason: null, pages: 3 });

    expect(sentence).toContain("Complete");
    expect(sentence).toContain("3 page");
  });
});
