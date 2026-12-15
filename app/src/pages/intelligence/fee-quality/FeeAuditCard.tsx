/**
 * The Fee Quality audit card, and the two sentences that say which position it audited.
 *
 * ## Why the card renders the audit's own lines rather than rewording them
 *
 * The audit is the one place in the product that words a fee gap, and a second wording would let
 * this screen and the result screen describe the same measurement differently. `feeAuditPanel`
 * builds those lines; this file only places them.
 *
 * ## Why the position sentence is a function and not a prop
 *
 * A reader comparing two visits to this screen needs to know whether they are looking at their
 * own configured width and size or at the product's defaults, and the answer depends on three
 * values that only exist after the snapshot has loaded. Flattening that into a prop would put
 * the decision on the page, which already has four branches.
 */
import { Icon } from "../../../components/Icon.js";
import { bandLine } from "./fee-quality-kpis.js";
import { previewBounds } from "../../configurator/bounds-preview.js";
import type { Bounds } from "../../../../../core/engine/range/bounds.js";
import type { FeeAuditPanel } from "../../result/fee-audit-lines.js";
import type { SimParams } from "../../../../../core/types/sim-params.js";
import type { Snapshot } from "../../../../../core/types/snapshot.js";
import type { SimulationRequest } from "../../result/result-params.js";

/**
 * The audit's own sentences, in a card.
 *
 * The band is printed under them in full precision because it is the one number both fees were
 * computed against: a reader checking the arithmetic by hand needs the exact bounds, not a
 * rounded percentage.
 */
export function AuditCard({
  panel,
  band,
}: {
  readonly panel: FeeAuditPanel;
  readonly band: Bounds;
}) {
  return (
    <section className="ui-card" aria-labelledby="fee-audit-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="fee-audit-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="coins" />
          </span>
          Model fee against the tape
        </h2>
        <span className="ui-tag">One day</span>
      </div>

      <p className="ui-hint ui-hint--muted">
        The daily model reads one close per day. This compares its fee against the trades that
        actually happened on a single recorded day. It reports what the number was worth, not
        whether the range is a good one.
      </p>

      {panel.lines.map((line) => (
        <p key={line.key} className="ui-hint">
          {line.text}
        </p>
      ))}

      <p className="ui-hint ui-hint--muted">
        Band [{band.lower.toFixed(6)}, {band.upper.toFixed(6)}] — the bounds both fees were
        computed against.
      </p>
    </section>
  );
}

/**
 * Which position was audited.
 *
 * The cases read differently and must: a link from a result names the reader's own width and
 * size, and a bare screen uses the product's defaults. A reader comparing two screens needs to
 * know which of the two they are looking at without decoding the URL.
 *
 * ## Why "could not be built" is its own sentence
 *
 * A bare link is not a link whose defaults worked. A venue with no recorded fee tier leaves the
 * position empty — `positionParams` answers `null` — and the screen then draws `NoBand` instead of
 * an audit. Saying "the audit used the product's default position" over that panel would claim an
 * audit happened, which is the one thing the panel below exists to deny.
 */
export function positionLine(
  request: SimulationRequest | null,
  band: Bounds | null,
  params: SimParams | null,
): string {
  if (params === null) return unbuiltLine(request);

  const origin =
    request === null
      ? "No position came in with this link, so the audit used the product's default position."
      : "The audit used the position this link carried.";

  return (
    `${origin} ${bandLine(band)} Position size ${String(params.size)} USD over a ` +
    `${String(params.lookbackDays)}-day window.`
  );
}

/** What to say when no position exists to audit, naming which of the two reasons it is. */
function unbuiltLine(request: SimulationRequest | null): string {
  if (request === null) {
    return (
      "No position came in with this link, and the product's default position could not be " +
      "built for this pool, so nothing was audited."
    );
  }

  return "The position this link carried could not be built for this pool, so nothing was audited.";
}

/**
 * A pool whose snapshot records no fee tier cannot produce a position.
 *
 * The fee tier is the largest term in the model's fee, so assuming one here would compare the
 * tape against a number the product invented. The panel says that rather than showing four cards
 * with no figures.
 */
export function NoBand() {
  return (
    <div className="ui-empty">
      <p>
        This pool's snapshot records no fee tier, so no position could be built and there is no
        band to audit. A fee tier is the largest term in the model's fee, and assuming one here
        would compare the tape against a number the product invented.
      </p>
      <p className="intelligence-head__actions">
        <a className="ui-button ui-button--secondary" href="#/intelligence">
          Back to Intelligence
        </a>
      </p>
    </div>
  );
}

/** The engine's own band for this window, or `null` when the window cannot produce one. */
export function bandOf(snapshot: Snapshot, params: SimParams): Bounds | null {
  const preview = previewBounds(snapshot.series.day, params.widthPct, params.lookbackDays);

  return preview.ok ? preview.bounds : null;
}
