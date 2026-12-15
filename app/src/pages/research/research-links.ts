/**
 * Resolving a research module's target against the committed catalogue.
 *
 * ## Why the pool comes from the caller and not from this module
 *
 * The Passport and Historical Analysis screens are addressed by a pool:
 * `#/research-passport/{pool}`. This module will not choose one. Picking "the newest
 * pool" would mean a reader clicking "Open Pool Risk Passport" lands on a passport for
 * a pool they did not choose, and the screen would look like it had answered their
 * question when it had answered a different one. So the pool is a parameter, and a
 * module whose target needs one renders no link until a pool is selected.
 *
 * ## Why a pool not in the catalogue gets no link
 *
 * `LinkablePool` is the proof that an address is in `data/index.json`. The Historical screen
 * needs a committed identity to analyse, so an address outside that list has nothing to open
 * there and the module renders no link rather than a door onto its own "no identity to
 * analyse" state.
 *
 * The Passport is the exception, and this module is not the place that says so. A live-only
 * pool has a real Passport — identity from the market record, the `research-only` capability
 * with its reason, and both scans named as unrecorded — and that door is offered from the
 * live pool page itself (`LivePoolView`), which is the surface that already holds the record.
 * Adding it here would mean this table deciding that a pool outside the catalogue is
 * passportable, which is a fact about the Passport rather than about the catalogue.
 *
 * ## Why a missing pool yields no link rather than a fallback
 *
 * Falling back to `#/research` is the exact defect Phase 9.1.1 found: every module card
 * bounced the reader back to the page they were already on. A card with no link and a
 * sentence saying why is honest; a card with a link that goes nowhere is not.
 */
import { RESEARCH_MODULES } from "./research-modules.js";
import type { ResearchModule, ResearchTarget } from "./research-modules.js";

/** The catalogue facts a link resolution reads. A `DiscoverRow` satisfies this. */
export type LinkablePool = {
  readonly entry: { readonly pool: string; readonly date: string };
  readonly coverage: { readonly basis: boolean; readonly exit: boolean };
};

/** A module with its link resolved, or `null` when there is nothing to open. */
export type ResolvedModule = ResearchModule & { readonly href: string | null };

/**
 * Every module, with its href resolved against the selected pool.
 *
 * `selectedPool` is `null` until the reader chooses one. That is not an error: the two
 * pair/pool-agnostic modules (Cross-Venue, Strategy Autopsy) are still openable, and
 * the two pool-addressed ones explain that they need a pool.
 */
export function resolveModules(
  pools: readonly LinkablePool[],
  selectedPool: string | null,
): readonly ResolvedModule[] {
  return RESEARCH_MODULES.map((module) => ({
    ...module,
    href: hrefOf(module.target, pools, selectedPool),
  }));
}

function hrefOf(
  target: ResearchTarget | null,
  pools: readonly LinkablePool[],
  selectedPool: string | null,
): string | null {
  if (target === null) return null;
  if (target.kind === "route") return target.href;

  if (selectedPool === null) return null;
  if (!pools.some((pool) => pool.entry.pool === selectedPool)) return null;

  return `${target.base}/${encodeURIComponent(selectedPool)}`;
}

/** Whether a module's link needs a pool the reader has not chosen yet. */
export function needsPool(module: ResearchModule): boolean {
  return module.target !== null && module.target.kind === "pool-route";
}
