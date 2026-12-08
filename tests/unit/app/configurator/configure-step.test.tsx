import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { ConfiguratorForm } from "../../../../app/src/pages/configurator/ConfiguratorForm.js";
import { AuthorizationPanel } from "../../../../app/src/pages/configurator/AuthorizationPanel.js";
import { CONFIGURE_VIEW_HINT } from "../../../../app/src/pages/configurator/ConfigureHeader.js";
import { ProvenanceTable } from "../../../../app/src/pages/configurator/ProvenanceTable.js";
import { paramProvenance } from "../../../../app/src/pages/configurator/param-provenance.js";
import type { FieldName } from "../../../../app/src/pages/configurator/param-fields.js";
import type { SimulationParamsState } from "../../../../app/src/pages/configurator/useSimulationParams.js";
import type { RunGate } from "../../../../core/types/authorization.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

/**
 * The configure step, rendered as a reader first meets it.
 *
 * ## What this file pins, and why it is not a screenshot test
 *
 * Phase 2's claim is that Planner is a *workflow*: a reader selects a pool, configures a
 * position, reviews what is known, and is told honestly whether the run is available. The
 * parts of that claim which can go wrong silently are: the head naming the wrong pool or
 * the wrong day, the review sections being absent, the Basic view dropping a caveat that
 * only Advanced should have added to, and a refused pool still offering a Run button.
 *
 * Each is an assertion about markup a reader or a screen reader would meet.
 *
 * ## Why the authorization panel is rendered from a hand-built gate
 *
 * `useRunGate` is a hook that reads evidence over `fetch`, so a static render can only ever
 * see its `loading` state. The three states are therefore exercised directly: `null` for
 * loading, and a real refusal for the case that matters on this repository — every
 * committed pool classifies R01 because `data/registry/registry.json` does not exist.
 */

const POOL = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";
const DATE = "2026-12-02";
const HASH = "sha256:cf751e6a738c4f04dab8261a981ddf48c1833a4f37e16a2ad6d1d237b84e88fc";

function snapshot(overrides: { day?: Snapshot["series"]["day"]; type?: Snapshot["pool"]["type"] } = {}): Snapshot {
  return {
    schemaVersion: "1.0.0",
    network: "solana",
    pool: {
      address: POOL,
      name: "SOL / USDC",
      dex: "raydium-clmm",
      type: overrides.type ?? "clmm",
      reserveInUsd: "5586527.3295",
      poolCreatedAt: "2026-05-01T00:00:00Z",
      feeTier: null,
    },
    fetchedAt: `${DATE}T16:11:45.877Z`,
    provenance: [
      { path: "/onchain/networks/solana/pools/x/ohlcv/day", params: {}, fetchedAt: `${DATE}T16:11:45.877Z` },
    ] as unknown as Snapshot["provenance"],
    series: {
      day: overrides.day ??
        (Array.from({ length: 120 }, (_, index) => [
          1_777_507_200 + index * 86_400,
          82.8,
          84.3,
          82.1,
          82.8,
          10_597_522.05,
        ]) as unknown as Snapshot["series"]["day"]),
    },
    canonicalHash: HASH,
  };
}

function render(snap: Snapshot = snapshot()): string {
  return renderToStaticMarkup(<ConfiguratorForm snapshot={snap} pool={POOL} date={DATE} />);
}

/**
 * A form state holding the values the snapshot above pre-fills to.
 *
 * Built by hand rather than by running `useSimulationParams`, because the point of the
 * provenance assertions is the *rows* a form produces, not the hook that produced them.
 * `feeTierDraft` is the venue-typical tier, which is what this snapshot resolves to: it
 * records `feeTier: null` and Raydium CLMM has a `dexDefaults` entry.
 */
function form(overrides: Partial<Record<FieldName, string>> = {}): SimulationParamsState {
  const raw: Record<FieldName, string> = {
    size: "1000",
    widthPct: "10",
    lookbackDays: "90",
    feeTier: "0.25",
    ...overrides,
  };

  return {
    fields: {
      size: { raw: raw.size, error: null },
      widthPct: { raw: raw.widthPct, error: null },
      lookbackDays: { raw: raw.lookbackDays, error: null },
      feeTier: { raw: raw.feeTier, error: null },
    },
    setField: () => undefined,
    includeCosts: true,
    setIncludeCosts: () => undefined,
    params: null,
    blocker: null,
    feeTierDraft: { value: 0.0025, source: "dex-default" },
  };
}

const R01_REFUSAL: RunGate = {
  ok: false,
  rule: "R01",
  reason: "registry-malformed:absent",
};

const GRANTED: RunGate = {
  ok: true,
  authorization: {
    mechanismId: "raydium-clmm-v1",
    family: "clmm",
    registryVersion: "2026-12-01",
    registryHash: "sha256:aa11",
    classifiedAsOf: `${DATE}T00:00:00Z`,
    model: "clmm",
  },
} as unknown as RunGate;

describe("the configure step's head", () => {
  it("names the pool, the venue and the snapshot day the run would use", () => {
    const html = render();

    expect(html).toContain("SOL / USDC");
    expect(html).toContain("raydium-clmm");
    expect(html).toContain(`snapshot ${DATE}`);
  });

  it("words the mechanism rather than printing the wire value alone", () => {
    // `clmm` is the string in the file; "Concentrated liquidity" is the phrase a reader
    // uses. Both appear, because a reader checking the file needs the first.
    expect(render()).toContain("Concentrated liquidity");
  });

  it("says the mechanism was not recorded for an unknown-typed pool", () => {
    // Three of the six committed pools have `type: "unknown"`. The word must not be a
    // blank and must not be read as a mechanism nobody has.
    expect(render(snapshot({ type: "unknown" }))).toContain("Mechanism not recorded");
  });

  it("offers the way back to Discover and to the pool's own page", () => {
    const html = render();

    expect(html).toContain('href="#/discover"');
    expect(html).toContain(`href="#/pool/${POOL}"`);
  });

  it("keeps the title the existing screens and tests expect", () => {
    expect(render()).toContain("Size the position");
  });
});

describe("the configure step's review sections", () => {
  const html = render();

  it("says where each configured number came from", () => {
    expect(html).toContain("Where these numbers came from");
    expect(html).toContain("From your input");
  });

  it("says what the committed candles measured, before any run", () => {
    expect(html).toContain("What the committed candles say");
    expect(html).toContain("Entry price");
    expect(html).toContain("Inside the bounds");
  });

  it("says what the model assumes and the reader cannot change", () => {
    expect(html).toContain("What the model assumes, and you cannot change");
    expect(html).toContain("Model assumption");
    expect(html).toContain("first close of the window");
  });

  it("records the file the numbers came from, with its digest", () => {
    expect(html).toContain("Data provenance");
    expect(html).toContain(HASH);
  });

  it("labels the venue-typical fee as an estimate, not as a measurement", () => {
    // The Raydium snapshot froze `feeTier: null`, so the field opens with the config's
    // typical tier. Calling that recorded would be the single most misleading word here.
    expect(html).toContain("Venue-typical estimate");
    expect(html).not.toContain("Recorded in the snapshot</span>");
  });

  it("keeps every caveat in the Basic view", () => {
    // Basic is the default, so the honesty-critical half must be present without a click.
    expect(html).toContain("Venue-typical estimate");
    expect(html).toContain("Approximated from daily highs and lows");
    expect(html).toContain("half the position");
  });
});

describe("the configure step's view control", () => {
  it("renders Basic and Advanced, with Basic selected by default", () => {
    const html = render();

    // The labels carry the word "view" because the control is one of several the reader
    // meets; "Basic" alone beside a table could read as a table title.
    expect(html).toContain("Basic view");
    expect(html).toContain("Advanced view");
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-pressed="false"');
  });

  it("says what Advanced adds, so the control is not a mystery", () => {
    expect(render()).toContain(CONFIGURE_VIEW_HINT);
  });

  it("moves the explanatory note into Advanced without moving the kind word", () => {
    // The kind word is the honesty-critical half of a provenance row, so it must survive
    // in Basic. The note explains why the kind is what it is — detail, not caveat — and
    // that is what the toggle adds. Asserted on the table itself so the claim is about
    // the component rather than about whatever the form happened to hold.
    const rows = paramProvenance(form());
    const basic = renderToStaticMarkup(
      <ProvenanceTable rows={rows} caption="Where these numbers came from" detail="verdict" />,
    );
    const advanced = renderToStaticMarkup(
      <ProvenanceTable rows={rows} caption="Where these numbers came from" detail="evidence" />,
    );

    // `a typical tier for this venue` is `FEE_SOURCE_SHORT["dex-default"]` inside the
    // note, and it is apostrophe-free so the assertion survives React's escaping.
    const note = "a typical tier for this venue";

    expect(basic).toContain("Venue-typical estimate");
    expect(basic).not.toContain(note);
    expect(basic).not.toContain("provenance__note");
    expect(advanced).toContain("Venue-typical estimate");
    expect(advanced).toContain(note);
  });
});

describe("the configure step while the gate is still being read", () => {
  it("says it is checking rather than claiming a state", () => {
    // A static render never resolves `useRunGate`, which is exactly the first paint. The
    // one wrong thing this panel could say is "Research only" while the evidence loads.
    const html = render();

    expect(html).toContain("Checking");
    expect(html).toContain("Reading the committed registry");
    expect(html).not.toContain("Research only");
    expect(html).not.toContain("Simulation available");
  });

  it("offers the Run control rather than withholding it", () => {
    // Nothing is refused yet. Withholding the button here would flash "not authorized"
    // at every reader for the length of the evidence read.
    expect(render()).not.toContain("Run withheld");
  });
});

describe("the authorization panel: a refused pool", () => {
  const html = renderToStaticMarkup(<AuthorizationPanel gate={R01_REFUSAL} />);

  it("states the capability, the refusal sentence and the rule", () => {
    expect(html).toContain("Research only");
    expect(html).toContain("registry-malformed:absent");
    expect(html).toContain("rule R01");
  });

  it("says the gap is Ambang's, not a verdict on the pool", () => {
    expect(html).toContain("not a verdict on the pool");
  });

  it("says what evidence would have to exist for the check to pass", () => {
    expect(html).toContain("What is missing");
    expect(html).toContain("data/registry/registry.json");
  });

  it("says what the reader can still do, so the screen is not a dead end", () => {
    expect(html).toContain("You can still size the position");
  });

  it("announces the refusal rather than leaving it to be noticed", () => {
    expect(html).toContain('role="alert"');
  });
});

describe("the authorization panel: a granted pool", () => {
  const html = renderToStaticMarkup(<AuthorizationPanel gate={GRANTED} />);

  it("states the capability and the mechanism the receipt would record", () => {
    expect(html).toContain("Simulation available");
    expect(html).toContain("raydium-clmm-v1");
    expect(html).toContain("2026-12-01");
  });

  it("carries no refusal sentence and no gap", () => {
    expect(html).not.toContain("not authorized");
    expect(html).not.toContain("What is missing");
  });
});

describe("the configure step's inputs", () => {
  it("renders all four fields and the cost toggle", () => {
    const html = render();

    for (const label of ["Position size", "Half-width", "Lookback", "Fee tier"]) {
      expect(html).toContain(label);
    }
    expect(html).toContain('type="checkbox"');
  });

  it("previews the absolute bounds the engine would compute", () => {
    const html = render();

    expect(html).toContain("Absolute bounds");
    expect(html).toContain("Lower threshold");
    expect(html).toContain("Upper threshold");
  });

  it("reports the width note from the same window the bounds use", () => {
    // 120 identical candles with a ±10% range contain every close, so the share is 100%.
    expect(render()).toContain("100%");
  });
});
