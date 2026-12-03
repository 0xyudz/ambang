/**
 * The limitations section: a gap, and what it does to the number you are reading.
 *
 * ## Why this is a component and not a paragraph
 *
 * The items are data (`limitation-list.ts`) so a test can assert their wording
 * against `docs/gates.md` without rendering. This module only decides the shape:
 * one item per row, the gap in the reading order, the consequence under it. A
 * paragraph would have merged the two, and the consequence is the half a reader
 * needs.
 *
 * ## Why the list is not collapsible
 *
 * The product's whole claim is that it tells you what it cannot do. A "show
 * limitations" disclosure would put that behind a click, which is where a judge
 * skimming the page will not go. The list is short enough to read.
 */
import { APP_CONFIG } from "../../state/app-config.js";
import { limitations } from "./limitation-list.js";
import type { Limitation } from "./limitation-list.js";

export function Limitations() {
  const items = limitations({
    slippageCap: APP_CONFIG.costs.slippageCap,
    maxLookbackDays: APP_CONFIG.clamps.lookbackDays.max,
  });

  return (
    <section className="method" aria-labelledby="limitations-heading">
      <h2 id="limitations-heading">What Ambang cannot do</h2>
      <p className="method__lede">
        Each item is a measured limit of the data or the model, not a disclaimer. The
        consequence is what it changes about the numbers on every other screen.
      </p>
      <dl className="limits">
        {items.map((item) => (
          <LimitRow key={item.id} item={item} />
        ))}
      </dl>
    </section>
  );
}

function LimitRow({ item }: { readonly item: Limitation }) {
  return (
    <div className="limits__item">
      <dt className="limits__gap">{item.gap}</dt>
      <dd className="limits__consequence">{item.consequence}</dd>
    </div>
  );
}
