/**
 * The doors a live-only pool opens.
 *
 * ## Why research doors belong on this page now
 *
 * This page used to offer the Passport and nothing else, on the reasoning that
 * `research-only` opens no execution surface. That reasoning is still true and is still
 * enforced — but it conflated "no execution" with "no research", and the product has four
 * research modules. A reader looking at a pool they just discovered is exactly the reader
 * who wants to look at its history.
 *
 * ## What changed underneath, and why the doors are honest now
 *
 * `Historical Market Analysis` used to refuse every pool outside `data/index.json`, which
 * made catalogue membership a gate on research. It no longer does: it reads the history
 * endpoint directly and states the coverage it achieved. So the door here leads somewhere
 * real.
 *
 * `Strategy Autopsy` now reads this pool live when the catalogue holds no record for it, so
 * the door carries the address and lands on an analysis that names its mode and its unknowns.
 * It used to open on a picker of committed pools and say this address could not appear there,
 * which made catalogue membership a gate on the module.
 *
 * `Cross-Venue Intelligence` also opens on this pool. It used to say the address could not be one
 * of the compared sides, because the comparison was built from committed catalogue rows. It now
 * takes the pool as a live candidate, so the door carries the address and the comparison includes
 * it — with a column that says where its evidence came from. The note says what a live column does
 * not carry, because a missing mechanism there is a property of the source, not of the pool.
 *
 * ## Why Planner is now an open door
 *
 * It used to be a closed door with a reason: sizing needed a committed snapshot, and `#/size?pool=…`
 * for a pool outside the catalogue landed on the configurator's "could not load the snapshot"
 * error — a sentence describing a mistake the reader had not made.
 *
 * That was the defect, not the fix. The sizing screen now reads a live CoinGecko record when the
 * catalogue holds none, so the door opens onto a real form: the same bounds, the same observations,
 * the same provenance block — and no Run control, because a live reading has no snapshot, no
 * registry entry and no receipt. The note says that before the click, so a reader who wanted to run
 * a simulation learns here that they cannot, and a reader who wanted to know what a range would
 * mean gets it.
 */
import type { MarketPoolRecord } from "../../../../core/types/market-data.js";

/** One door: where it goes, what it says, and whether it is open. */
type Door = {
  readonly label: string;
  readonly href: string;
  readonly note: string;
};

export function LivePoolDoors({ record }: { readonly record: MarketPoolRecord }) {
  return (
    <section className="pool-detail__doors" aria-labelledby="live-doors-title">
      <h2 className="research-panel__title" id="live-doors-title">
        What you can do with this pool
      </h2>
      <p className="ui-hint">
        Live market data supports research and nothing else. Every door below reads data; none of
        them records a run, a receipt, or a verdict about this pool&rsquo;s safety.
      </p>

      <ul className="pool-detail__door-list">
        {doorsFor(record.poolAddress).map((door) => (
          <DoorItem key={door.label} door={door} />
        ))}
      </ul>
    </section>
  );
}

/**
 * The three open doors, each with the sentence that keeps it honest.
 *
 * The notes are data rather than markup so that adding a door means adding one entry, and
 * so that a reader of this module can see all three side by side — the thing that went
 * wrong in the past was one door's wording drifting away from what the destination does.
 *
 * ## Why Strategy Autopsy is addressed by pool and Cross-Venue is not
 *
 * Strategy Autopsy now reads a live record when the catalogue holds none, so `?pool=…` lands
 * on this pool's analysis: three facts from the market record and four stated unknowns. The
 * note says exactly that, because a reader who clicked expecting a numerical autopsy should
 * learn before the click that there will not be one.
 *
 * Cross-Venue still compares committed pools against each other — its identity check needs
 * two recorded mints to compare — so this address cannot be a side. The door stays open
 * because the comparison is still a real thing to look at, and the note says which pools it
 * covers.
 */
function doorsFor(poolAddress: string): readonly Door[] {
  const address = encodeURIComponent(poolAddress);

  return [
    {
      label: "Size a position in Planner",
      href: `#/size?pool=${address}`,
      note:
        "Opens the sizing form on this pool's live CoinGecko series: the bounds a width " +
        "produces, the share of the window inside them, and what the model assumes. No run is " +
        "offered — a live reading has no committed snapshot, so nothing can be simulated or " +
        "receipted from it.",
    },
    {
      label: "Open Historical Market Analysis",
      href: `#/research-historical/${address}`,
      note:
        "Reads daily or hourly candles over a window you choose, plus the trade tape the " +
        "provider will serve, and states the coverage it actually achieved.",
    },
    {
      label: "Open Strategy Autopsy",
      href: `#/research-strategy-autopsy?pool=${address}`,
      note:
        "Analyses what a strategy would assume on this pool. It has no committed evidence, so " +
        "the position size, range width, mechanism and lookback are reported as unknown rather " +
        "than filled in — no numerical autopsy exists for an unverified pool.",
    },
    {
      label: "Open Cross-Venue Intelligence",
      href: `#/research-cross-venue?pool=${address}`,
      note:
        "Compares this pool with others that share its token pair. This address is not in the " +
        "committed catalogue, so its column carries live market figures and no recorded " +
        "mechanism, fee tier or series — and it can only be compared once a second pool on the " +
        "same pair is found.",
    },
  ];
}

function DoorItem({ door }: { readonly door: Door }) {
  return (
    <li>
      <a className="ui-button ui-button--secondary" href={door.href}>
        {door.label}
      </a>
      <p className="ui-hint ui-hint--muted">{door.note}</p>
    </li>
  );
}
