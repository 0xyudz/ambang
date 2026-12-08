import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect } from "vitest";

import { CoveragePanelView } from "../../../../app/src/pages/intelligence/CoveragePanelView.js";
import { IntelligenceBody } from "../../../../app/src/pages/intelligence/IntelligenceBody.js";
import { PanelGuideList } from "../../../../app/src/pages/intelligence/PanelGuideList.js";
import { coveragePanel } from "../../../../app/src/pages/intelligence/coverage-lines.js";
import type { IntelligenceQuery } from "../../../../app/src/pages/intelligence/intelligence-query.js";
import type { IntelligenceState } from "../../../../app/src/pages/intelligence/useIntelligence.js";
import type { Recordings } from "../../../../app/src/pages/intelligence/panel-access.js";
import type { Capability } from "../../../../app/src/state/capability.js";
import type { Snapshot, SnapshotIndexEntry } from "../../../../core/types/snapshot.js";

/**
 * What the Intelligence page actually prints.
 *
 * ## Why a render test on top of the unit tests
 *
 * The unit tests prove each table is complete; they cannot prove the page renders it. The
 * failure this guards is a component that renders a panel with its explanation missing, or a
 * page whose three subject facts exist as data but never reach the DOM. So the assertions are
 * about strings in the output, not about the values that produced them.
 */

const POOL = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";
const DATE = "2026-12-02";
const ALL: Recordings = { hourly: true, exit: true, basis: true };

const CAPABILITY: Capability = {
  state: "research-only",
  reason: "The pool resolved to mechanism unknown (rule R01).",
  rule: "R01",
};

const ENTRY: SnapshotIndexEntry = {
  pool: POOL,
  name: "SOL / USDC",
  dex: "raydium-clmm",
  date: DATE,
  canonicalHash: "sha256:test",
  candles: 216,
  firstTs: 1_777_507_200,
  lastTs: 1_796_083_200,
};

const SNAPSHOT: Snapshot = {
  schemaVersion: "1.0.0",
  network: "solana",
  pool: {
    address: POOL,
    name: "SOL / USDC",
    dex: "raydium-clmm",
    type: "clmm",
    reserveInUsd: "1000",
    poolCreatedAt: null,
    feeTier: { value: 0.0025, source: "dex-default" },
  },
  fetchedAt: "2026-12-02T00:00:00Z",
  provenance: [],
  series: { day: [] },
  canonicalHash: "sha256:test",
};

const PARSED: IntelligenceQuery = { pool: POOL, request: null, problem: null };

function ready(warnings: readonly string[] = []): Extract<IntelligenceState, { status: "ready" }> {
  return {
    status: "ready",
    entry: ENTRY,
    snapshot: SNAPSHOT,
    capability: CAPABILITY,
    recordings: ALL,
    warnings,
    newestDate: DATE,
  };
}

function renderBody(mode: "basic" | "advanced"): string {
  return renderToStaticMarkup(
    <IntelligenceBody state={ready()} parsed={PARSED} mode={mode} onChange={() => undefined} />,
  );
}

describe("the panel guide, rendered", () => {
  it("keeps the caveats in Basic and withholds only the data part", () => {
    const html = renderToStaticMarkup(<PanelGuideList id="exit" mode="basic" />);

    expect(html).toContain("What is measured");
    expect(html).toContain("What it does not prove");
    expect(html).toContain("What limitations apply");
    expect(html).not.toContain("What data supports it");
  });

  it("adds the data part in Advanced", () => {
    const html = renderToStaticMarkup(<PanelGuideList id="exit" mode="advanced" />);

    expect(html).toContain("What data supports it");
  });
});

describe("the coverage panel, rendered", () => {
  it("shows the finding, every row and the disclosure", () => {
    const panel = coveragePanel({ recordings: ALL, historyDays: 216, date: DATE });
    const html = renderToStaticMarkup(<CoveragePanelView panel={panel} />);

    expect(html).toContain("4 of 4 recordings exist for this pool.");
    expect(html).toContain("not a claim that it is complete");
    expect(html).toContain("Exit scan");
  });

  it("drops the table on the verdict view but keeps the disclosure", () => {
    const panel = coveragePanel({ recordings: ALL, historyDays: 216, date: DATE });
    const html = renderToStaticMarkup(<CoveragePanelView panel={panel} detail="verdict" />);

    expect(html).not.toContain("<table");
    expect(html).toContain("not a claim that it is complete");
  });
});

describe("the page, rendered", () => {
  it("states the three facts separately", () => {
    const html = renderBody("basic");

    expect(html).toContain("Data availability");
    expect(html).toContain("Research capability");
    expect(html).toContain("Simulation authorization");
  });

  it("groups the panels by what they qualify", () => {
    const html = renderBody("basic");

    expect(html).toContain("The venue");
    expect(html).toContain("The record");
    expect(html).toContain("The run");
  });

  it("names the pool and offers the way back to Planner", () => {
    const html = renderBody("basic");

    expect(html).toContain("Pool intelligence");
    expect(html).toContain(`#/size?pool=${POOL}`);
  });

  it("says why the run panels have no figure, rather than leaving them blank", () => {
    const html = renderBody("basic");

    expect(html).toContain("The pool resolved to mechanism unknown");
  });

  it("withholds the two analysis doors with the classifier's reason", () => {
    // StepList refuses to link a gated screen for an unauthorized pool. The page must not
    // offer a click whose destination would refuse it.
    const html = renderBody("basic");

    expect(html).not.toContain(`#/stability?`);
    expect(html).not.toContain(`#/rolling?`);
  });

  it("prints each panel's question once, not twice", () => {
    // The recorded panels bring their own heading and each heading is already the question. A
    // separate question line above them printed the same sentence twice — byte-identical for
    // the wrapper-basis panel — so this counts occurrences of the one string that was doubled.
    const html = renderBody("basic");
    const question = "Is this pool quoting the asset, or one wrapper of it?";
    const occurrences = html.split(question).length - 1;

    expect(occurrences).toBe(1);
  });

  it("does not call an older pinned snapshot the newest one", () => {
    // A result link names the exact day its position ran on. The head must say which file it is
    // reading and name the newer one it is not, rather than claiming the older day is newest.
    const html = renderToStaticMarkup(
      <IntelligenceBody
        state={{ ...ready(), newestDate: "2026-12-04" }}
        parsed={PARSED}
        mode="basic"
        onChange={() => undefined}
      />,
    );

    expect(html).not.toContain("The newest recorded file");
    expect(html).toContain("is the snapshot this link named");
    expect(html).toContain("2026-12-04");
  });
});
