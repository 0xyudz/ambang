/**
 * The passport card, wired to the two scans it reads.
 *
 * ## Why the two hooks live here and not in the page body
 *
 * `PoolCoverage` also reads both scans, for the two evidence panels lower down the page. React
 * does not share a hook's state between two callers, so each caller runs its own read. That is
 * acceptable here and deliberately not optimised: the reads are `fetch`es of committed JSON that
 * the browser caches, and the alternative — hoisting both hooks into the page and threading four
 * state values down through two components — would make the page body depend on two hooks it
 * never otherwise mentions.
 *
 * What matters is that both callers pass the *same* hook output through the *same* builder
 * (`exitPanel` / `basisPanel`), so the passport's tick and the panel's verdict are the same
 * sentence about the same scan.
 *
 * ## Why the card is a card even while the scans are loading
 *
 * The four rows render in every state, because a row that vanished would change what the ring
 * counts. A pending scan is a row whose reading is "still being read", which is a fact about the
 * page and not a zero.
 */
import { Icon } from "../../components/Icon.js";
import { basisPanel } from "../basis/basis-lines.js";
import { useWrapperBasis } from "../basis/useWrapperBasis.js";
import { exitPanel } from "../exit/exit-lines.js";
import { useExitDependency } from "../exit/useExitDependency.js";
import { PassportList, PassportRing, passportRows } from "./PassportCard.js";
import type { DiscoverRow } from "./discover-rows.js";

export function PassportCard({
  row,
  pool,
}: {
  readonly row: DiscoverRow;
  readonly pool: string;
}) {
  const exit = exitPanel(useExitDependency({ pool }), pool);
  const basis = basisPanel(useWrapperBasis({ pool }));
  const rows = passportRows({ row, exit, basis });

  return (
    <section className="ui-card passport" aria-labelledby="passport-heading">
      <div className="ui-card__head">
        <h2 className="ui-card__title" id="passport-heading">
          <span className="ui-card__icon" aria-hidden="true">
            <Icon name="shield" />
          </span>
          Pool risk passport
        </h2>
        <span className="ui-tag">Evidence, not a rating</span>
      </div>

      <div className="passport__body">
        <PassportRing rows={rows} />
        <PassportList rows={rows} />
      </div>

      <p className="ui-hint ui-hint--muted">
        The ring counts how many of the four classifications were established from committed
        evidence. It is not a score, a grade or a risk level: Ambang has no function that turns
        these findings into a number, and a pool with complete evidence of a concentrated exit
        counts the same as one with complete evidence of a dispersed one.
      </p>
    </section>
  );
}
