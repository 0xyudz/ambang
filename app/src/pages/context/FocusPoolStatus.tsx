/**
 * The two facts a reader needs before spending a minute in the configurator: may this pool be
 * simulated, and how old is the file behind it.
 *
 * ## Why these are two cells and not one paragraph
 *
 * "How old is this file" and "may it be simulated" are different questions with different answers
 * here: the data is present and recent, and the authorization is still absent. Written as one
 * flow of sentences a reader takes the second as a comment on the first, and concludes the prices
 * are stale. The design sheet draws them as two labelled cells in one card, which is also the
 * shape that keeps each answer with its own icon and its own word.
 *
 * ## Why the identity is not here
 *
 * `FocusPoolBanner` carried the pair, the venue, the mechanism and the address as well, because the
 * landing page had no other place for them. The redesign gives the identity its own bar above — the
 * design sheet's "Select Pool" — so a card that repeated the pair would print the same four facts
 * twice, one column apart. The identity lives in `PlannerSelectBar`; this card keeps only what its
 * two labels promise.
 *
 * ## Why the states are four small functions
 *
 * Loading, empty, error and ready are four different claims, and each has its own component below.
 * The alternative is one render with three early returns, which is what pushed this past the
 * function-size budget and made the ready case — the only one with content — the hardest part to
 * find.
 */
import { CapabilityStatus } from "../../components/CapabilityStatus.js";
import { Icon } from "../../components/Icon.js";
import { Loading } from "../../components/Loading.js";
import { RuleLine } from "../../components/RuleLine.js";
import { capabilityDetail } from "../../state/capability.js";
import type { FocusPool } from "./useFocusPool.js";

export function FocusPoolStatus({ focus }: { readonly focus: FocusPool }) {
  if (focus.status === "loading") return <Loading>Reading the newest committed snapshot.</Loading>;
  if (focus.status === "empty") return <Empty />;
  if (focus.status === "error") return <Failed message={focus.message} />;

  return <Ready focus={focus} />;
}

function Empty() {
  return (
    <p className="ui-empty">
      No snapshot is committed for that pool. Pick one on <a href="#/discover">Discover</a>,
      or run <code>npm run snapshot</code> to record it.
    </p>
  );
}

function Failed({ message }: { readonly message: string }) {
  return (
    <p className="ui-empty ui-empty--error" role="alert">
      Could not read the catalogue: {message}
    </p>
  );
}

/**
 * The capability in its own words, and the file's own dates, side by side.
 *
 * ## Why the fine print is a full-width note under both cells
 *
 * The sheet's two cells are compact — a label, a bold value, a sub-label — and that compactness is
 * what makes the card the same height as the bar beside it. What this build has to say is longer
 * than the sheet's: the capability's reason is a sentence plus a rule id, and the file carries a
 * fetch timestamp. At the first cell's 165px the reason wrapped to five lines and the card measured
 * 296px against a 148px bar, then 346 once the bar stretched to match.
 *
 * So each cell keeps only what its label promises — the chip, or the date and the candle count —
 * and the two long strings sit in one note under both cells, where they are two lines instead of
 * five. They are still visible text, still attached to the chip they explain, and the top row is
 * one block again.
 */
function Ready({ focus }: { readonly focus: Extract<FocusPool, { status: "ready" }> }) {
  const { entry, snapshot, capability } = focus;

  return (
    <section className="ui-card planner-status" aria-labelledby="pool-status-heading">
      <div className="planner-status__cell">
        <span className="planner-status__icon" aria-hidden="true">
          <Icon name="shield" />
        </span>
        <div className="planner-status__body">
          <p className="planner-status__label" id="pool-status-heading">
            Pool status
          </p>
          <CapabilityStatus state={capability.state} />
        </div>
      </div>

      <div className="planner-status__cell">
        <span className="planner-status__icon" aria-hidden="true">
          <Icon name="clock" />
        </span>
        <div className="planner-status__body">
          <p className="planner-status__label">Data freshness</p>
          <p className="planner-status__fresh num">{entry.date}</p>
          <p className="planner-status__data">
            <span className="num">{entry.candles} daily candles</span>
          </p>
        </div>
      </div>

      <div className="planner-status__note">
        <p className="planner-status__detail">{capabilityDetail(capability)}</p>
        <RuleLine capability={capability} className="planner-status__rule" />
        <p className="planner-status__fetched num">{`Fetched ${snapshot.fetchedAt}`}</p>
      </div>
    </section>
  );
}
