/**
 * The two recordings beside a pool, read on the pool's own page.
 *
 * ## Why this exists
 *
 * Discover already knows, per pool, whether an exit scan and a wrapper-basis scan were
 * recorded - they are the flags the "Recording" filter reads. Before this module the
 * pool's own page printed neither: a reader who clicked a card saw the capability, the
 * five figures and a list of days, and the two scans that exist for five of the six
 * pools were reachable only from a *result card*, which no committed pool can produce.
 * The flags were real; the information behind them was not on any screen a reader could
 * reach. This closes that gap without simulating anything.
 *
 * ## Why the panels are built from the hooks and not from the Discover flags
 *
 * The flag says "a scan exists". The panel says what it found. `exitPanel` and
 * `basisPanel` are the same builders the result card uses, fed by the same hooks, so the
 * sentence a reader reads here is the sentence the result card would print - not a
 * second, weaker summary written for this page.
 *
 * ## Why every state prints
 *
 * Four states per scan and all four are sentences: reading, measured, not recorded, and
 * could-not-be-read. A panel that rendered nothing while loading would be
 * indistinguishable from one that measured and found nothing, which is the one
 * distinction this page exists to make.
 *
 * ## Why the summary chips are not the same as the panels
 *
 * The chips answer "was a scan recorded", which is what the Discover filter answers. The
 * panels answer "what did it find". A reader scanning the page for coverage should be
 * able to read the chips without reading two tables, and a reader who wants the evidence
 * scrolls one screen.
 */
import { BasisPanelView } from "../basis/BasisPanelView.js";
import { basisPanel } from "../basis/basis-lines.js";
import { useWrapperBasis } from "../basis/useWrapperBasis.js";
import { ExitPanelView } from "../exit/ExitPanelView.js";
import { exitPanel } from "../exit/exit-lines.js";
import { useExitDependency } from "../exit/useExitDependency.js";
import type { PanelDetail } from "../../components/panel-detail.js";

export function PoolCoverage({
  pool,
  detail,
}: {
  readonly pool: string;
  readonly detail: PanelDetail;
}) {
  // Both hooks are called unconditionally: they are keyed on the pool and each settles
  // into its own state, so neither can take the other down.
  const exit = useExitDependency({ pool });
  const basis = useWrapperBasis({ pool });

  return (
    <div className="pool-detail__coverage">
      <ExitPanelView panel={exitPanel(exit, pool)} detail={detail} />
      <BasisPanelView panel={basisPanel(basis)} detail={detail} />
    </div>
  );
}
