/**
 * The live pool's passport card: the same ring and tick list, over what a live reading supports.
 *
 * ## Why this is the committed card's component, not a parallel one
 *
 * A reader who has seen one pool's passport has seen them all: four rows, a ring counting how
 * many were established, and a sentence saying the ring is not a grade. The live page reuses
 * `PassportRing`, `PassportList` and `passportRowsOf` so the two pages cannot drift into
 * disagreeing about what a tick means.
 *
 * ## Why the four readings come out differently here
 *
 * The mechanism row is not established: a live record carries no mechanism classification, so
 * there is nothing to tick. The two scans settle at `not-recorded` for an address the catalogue
 * does not hold, and their own verdict sentences say why — the same sentences the coverage
 * panels print further down the page. Only the capability row is answered, and it answers
 * `Research only`, which is what a live reading is.
 *
 * ## Why the caption names its source
 *
 * "from committed evidence" would be false here. The ring still counts four questions, but the
 * two that are answered come from CoinGecko's response and the capability constructor, so the
 * caption says so. `source` is a prop rather than a branch because the committed card passes
 * nothing and keeps its wording.
 */
import { Icon } from "../../components/Icon.js";
import { basisPanel } from "../basis/basis-lines.js";
import { useWrapperBasis } from "../basis/useWrapperBasis.js";
import { exitPanel } from "../exit/exit-lines.js";
import { useExitDependency } from "../exit/useExitDependency.js";
import { liveCapability } from "./LivePoolCard.js";
import { PassportList, PassportRing, passportRowsOf } from "./PassportCard.js";

/** The phrase the ring's caption uses, so the page states where its ticks came from. */
const LIVE_SOURCE = "a live CoinGecko reading";

export function LivePassportCard({ pool }: { readonly pool: string }) {
  const exit = exitPanel(useExitDependency({ pool }), pool);
  const basis = basisPanel(useWrapperBasis({ pool }));
  const rows = passportRowsOf({
    type: null,
    capability: liveCapability(),
    exit,
    basis,
  });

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
        <PassportRing rows={rows} source={LIVE_SOURCE} />
        <PassportList rows={rows} />
      </div>

      <p className="ui-hint ui-hint--muted">
        The ring counts how many of the four classifications were established from a live reading.
        It is not a score, a grade or a risk level: Ambang has no function that turns these
        findings into a number, and a pool with complete evidence of a concentrated exit counts
        the same as one with complete evidence of a dispersed one.
      </p>
    </section>
  );
}
