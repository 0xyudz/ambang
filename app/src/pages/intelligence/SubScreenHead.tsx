/**
 * The frame the four Intelligence sub-screens share.
 *
 * ## Why one shell and not four headers
 *
 * The mockups give each of these a breadcrumb `Home > Intelligence > <Screen>`, a 900-weight
 * title, one lede sentence and a control cluster on the right edge. That is `ScreenHead`'s
 * shape exactly, and `ScreenHead` already appends the title as the trailing
 * `aria-current` crumb — so the only thing each screen has to say is its own name and the
 * sentence under it.
 *
 * ## Why the trail carries the pool
 *
 * A reader arrives here from a pool, and the one thing that makes these screens navigable is
 * being able to step back to that pool. The pool segment is the same `#/pool/{address}` link
 * the landing page's crumb uses, so the two screens cannot disagree about where "the pool"
 * is.
 *
 * ## Why the controls are a slot
 *
 * Fee Quality has a range and a network; Volume by Price has a range; Market Concentration
 * has none. A typed prop with optional fields would describe the union of four toolbars, so
 * the slot is a `ReactNode` and each screen passes what it actually has.
 */
import { ScreenHead } from "../../components/ScreenHead.js";
import type { ReactNode } from "react";

export type SubScreenHeadProps = {
  /** The screen's own name: the `<h1>` and the last crumb segment. */
  readonly title: string;
  /** The pool this screen is about, or `null` when the link named none. */
  readonly pool: string | null;
  /** A display name for the pool, when one is known. Falls back to the address. */
  readonly poolName: string | null;
  readonly lede: string;
  /**
   * The exact subject the screen measured, between the title and the lede.
   *
   * Fee Quality audits *one position*, not the pool in general, and a reader has to know
   * which one before they read the numbers — the same link can carry a width and a size or
   * fall back to the product's defaults. That sentence is a slot rather than a `string`
   * because it is not one line: it names the origin of the position, the band, and the
   * window, and flattening those into a prop would put the wording here instead of on the
   * screen that knows what it measured.
   */
  readonly subject?: ReactNode;
  readonly controls?: ReactNode;
};

export function SubScreenHead(props: SubScreenHeadProps) {
  return (
    <ScreenHead
      trail={[{ label: "Intelligence", href: "#/intelligence" }, ...poolTrail(props.pool, props.poolName)]}
      title={props.title}
      lede={props.lede}
      subject={props.subject}
      controls={props.controls}
    />
  );
}

/**
 * The pool as an ancestor crumb.
 *
 * `[]` rather than a segment when no pool is named: a crumb reading `Home > Intelligence >
 * undefined` is worse than a shorter trail, and the screen's own "pick a pool" state is what
 * says a pool is missing.
 */
function poolTrail(pool: string | null, poolName: string | null): readonly { label: string; href: string }[] {
  if (pool === null) return [];

  return [{ label: poolName ?? pool, href: `#/pool/${encodeURIComponent(pool)}` }];
}
