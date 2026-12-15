/**
 * The stability card: the verdict, the width selector, the profile and the readout.
 *
 * ## Why the card owns the two selections and the page owns the computation
 *
 * The page's job is to turn load states into screens. This component is only mounted
 * once the snapshot is in hand, so it can hold state without null checks. The grid
 * arrives from a hook the page calls, because the page must render the progress state
 * before this card exists.
 *
 * ## Why the verdict is above the chart
 *
 * The chart is evidence, and the claim it supports should be readable before the
 * reader starts interpreting a line. A reader who reads the chart first has to
 * reconstruct the claim from five points; a reader who reads the sentence first knows
 * what to look for.
 *
 * ## Why the initial width is the reader's own
 *
 * The result page links here with the width that was run, so the selector starts on
 * that width — the reader arrives looking at their own position. But the verdict is
 * about the grid, not about their position: a reader whose position sits at ±2% needs
 * to see that ±2% failed in every period, and starting the selector there is how they
 * find that out.
 *
 * ## Why the width is clamped rather than refused
 *
 * A link can name a width the grid does not hold — the config's widths are a fixed
 * list, and the URL is user-editable. Falling back to the narrowest configured width
 * keeps the card usable and is visibly not the reader's width (the selector shows
 * what is drawn, and their own option is absent from the list), which is the same
 * treatment the result page gives an out-of-range width.
 */
import { useState } from "react";

import { KpiRow } from "../../components/Kpi.js";
import { stabilityKpis } from "./stability-kpis.js";
import { PeriodProfileChart } from "./PeriodProfileChart.js";
import { WidthSelector } from "./WidthSelector.js";
import { isProfileKey, stepSlot } from "./profile-keys.js";
import { periodReadout } from "./profile-readout.js";
import { isMonotoneProfile, periodProfile } from "../../../../core/format/period-profile.js";
import {
  ownWidthNote,
  profileShape,
  profileSummary,
  thinSampleCaveat,
} from "../../../../core/format/stability-profile-copy.js";
import {
  STABILITY_DISCLOSURE,
  STABILITY_HEADING,
  STABILITY_LEDE,
  stabilityVerdict,
} from "../../../../core/format/stability-copy.js";
import type { StabilityGrid } from "../../../../core/types/stability.js";

export function StabilityCard({
  grid,
  widthPct,
  minWindows,
}: {
  readonly grid: StabilityGrid;
  /** The width the reader arrived with, used to place the initial selection. */
  readonly widthPct: number;
  readonly minWindows: number;
}) {
  const [width, setWidth] = useState(() => initialWidth(grid, widthPct));
  const [slot, setSlot] = useState<number | null>(null);

  const profile = periodProfile(grid, width);

  return (
    <section className="stability">
      <KpiRow items={stabilityKpis(grid)} />

      <Verdict grid={grid} widthPct={widthPct} selected={width} />

      <WidthSelector
        grid={grid}
        selected={width}
        ownWidthPct={widthPct}
        onChange={(next) => {
          setWidth(next);
          // The period selection belongs to the profile being read. Keeping it
          // across a width change would leave the readout describing a period the
          // reader did not choose on a line they did not pick.
          setSlot(null);
        }}
      />

      {profile === null ? (
        <p className="state state--error" role="alert">
          This grid has no measurements for that width.
        </p>
      ) : (
        <Profile profile={profile} grid={grid} slot={slot} setSlot={setSlot} minWindows={minWindows} />
      )}

      <p className="stability__disclosure">{STABILITY_DISCLOSURE}</p>
    </section>
  );
}

/**
 * The chart, the readout and the two sentences that read the profile.
 *
 * Split out so the card's own render stays inside the line limit, and so the
 * keyboard handler can be written against a non-null profile.
 */
function Profile({
  profile,
  grid,
  slot,
  setSlot,
  minWindows,
}: {
  readonly profile: NonNullable<ReturnType<typeof periodProfile>>;
  readonly grid: StabilityGrid;
  readonly slot: number | null;
  readonly setSlot: (slot: number | null) => void;
  readonly minWindows: number;
}) {
  const monotone = isMonotoneProfile(profile);
  const caveat = thinSampleCaveat(profile, minWindows);

  return (
    <>
      <PeriodProfileChart
        profile={profile}
        target={grid.survivalTarget}
        selected={slot}
        onSelect={setSlot}
        onKeyDown={(event) => onKey(event, slot, profile.points.length, setSlot)}
      />

      <p className={slot === null ? "chart__readout chart__readout--idle" : "chart__readout"}>
        {periodReadout(profile, slot, minWindows)}
      </p>

      <div className="profile__reading">
        <p className="profile__summary">{profileSummary(profile)}</p>
        <p className="profile__shape">{profileShape(profile, monotone)}</p>
        {caveat === "" ? null : <p className="profile__caveat">{caveat}</p>}
      </div>
    </>
  );
}

/**
 * The two sentences above the chart: what the grid measured, and — only when the
 * reader has moved away from it — what it found about the width they arrived with.
 *
 * ## Why the reader's own sentence is conditional
 *
 * The card opens on the reader's own width, so the reading under the chart already
 * describes it. Printing the same sentence here as well would state one measurement
 * twice in two places a screen apart, which reads as two measurements that happen to
 * agree. The sentence is therefore shown only when the selector has moved to a
 * different width: at that point it is the only place their own number appears, and
 * it is what lets them compare without remembering what they arrived with.
 *
 * A width the grid never measured is always reported, because that is a fact the
 * reader cannot get from anywhere else on the card.
 */
function Verdict({
  grid,
  widthPct,
  selected,
}: {
  readonly grid: StabilityGrid;
  /** The width the reader arrived with. */
  readonly widthPct: number;
  /** The width currently drawn. */
  readonly selected: number;
}) {
  const note = ownWidthNote(periodProfile(grid, widthPct), widthPct, selected);

  return (
    <div className="stability__headline">
      <h2 className="stability__title">{STABILITY_HEADING}</h2>
      <p className="stability__lede">{STABILITY_LEDE}</p>
      <p className="stability__verdict">{stabilityVerdict(grid)}</p>
      {note === null ? null : <p className="stability__position">{note}</p>}
    </div>
  );
}

/** Arrow keys move along the period axis; any other key is left to the browser. */
function onKey(
  event: React.KeyboardEvent<SVGSVGElement>,
  slot: number | null,
  count: number,
  setSlot: (slot: number) => void,
): void {
  if (!isProfileKey(event.key)) return;

  event.preventDefault();
  setSlot(stepSlot(slot, event.key, count));
}

/**
 * The width the selector starts on.
 *
 * The reader's own width when the grid holds it, else the narrowest configured width.
 * Narrowest rather than widest because the narrowest is the hardest claim, and a card
 * that opened on ±99% would open on the position least likely to be the reader's and
 * most likely to look safe.
 */
function initialWidth(grid: StabilityGrid, widthPct: number): number {
  if (grid.widthsPct.includes(widthPct)) return widthPct;

  return grid.widthsPct[0] ?? widthPct;
}
