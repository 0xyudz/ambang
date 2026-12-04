/**
 * The venue-link panel's lines, as data.
 *
 * ## Why the URL is carried separately from the lines
 *
 * The lines are text; the link is an anchor. A component that parsed the URL back
 * out of a formatted sentence would break the moment the sentence changed, so the
 * outcome travels beside the lines and the renderer reads `url` from it directly.
 *
 * ## Why the panel is built from the pool rather than the result
 *
 * Nothing in this panel depends on the simulation. The link is the pool's page and
 * the range is the range the card computed, so a result whose figures are withheld
 * can still hand the reader off. That is deliberate: the routes out of a blocked
 * card are not blocked.
 */
import {
  VENUE_LINK_DISCLOSURE,
  VENUE_LINK_HEADING,
  venueLinkLines,
} from "../../../../core/format/venue-link-copy.js";
import { poolPageUrl } from "../../../../core/venue/pool-url.js";
import type { Bounds } from "../../../../core/engine/range/bounds.js";
import type { PoolUrlOutcome } from "../../../../core/venue/pool-url.js";
import type { PoolMeta } from "../../../../core/types/pool-meta.js";

export type VenueLinkLine = {
  readonly key: string;
  readonly text: string;
  readonly kind: "finding" | "missing";
};

export type VenueLinkPanel = {
  readonly lines: readonly VenueLinkLine[];
  /** The verified URL, or `null` when no link could be offered. */
  readonly url: string | null;
  readonly heading: string;
  readonly disclosure: string;
};

export function venueLinkPanel(
  pool: Pick<PoolMeta, "dex" | "address" | "name">,
  bounds: Bounds,
): VenueLinkPanel {
  const outcome: PoolUrlOutcome = poolPageUrl(pool);
  const kind = outcome.kind === "link" ? "finding" : "missing";

  return {
    lines: venueLinkLines(pool, outcome, bounds).map((text, index) => ({
      key: `venue-link-${String(index)}`,
      text,
      kind,
    })),
    url: outcome.kind === "link" ? outcome.url : null,
    heading: VENUE_LINK_HEADING,
    disclosure: VENUE_LINK_DISCLOSURE,
  };
}
