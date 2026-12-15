/**
 * The browser's capability assessment, built from what the app actually holds.
 *
 * ## Why this is a mapping module and not five hooks
 *
 * `core/capability/` decides what each capability's status is, from an `AssessmentInput`.
 * This module's only job is to turn the things the app has — a loaded snapshot, a live
 * market result, a classifier refusal — into that input. Keeping the mapping here rather
 * than inside each page means the answer to "what is the market presence" is given once,
 * so Discover and the Passport cannot disagree about whether the provider was reached.
 *
 * ## Why a market failure is classified by its kind
 *
 * `MarketResult` already distinguishes four failures, and they do not have the same remedy:
 *
 *   - `invalid` — the provider answered and rejected the query, or holds no such pool. That
 *     is a fact about coverage, so it is `absent`.
 *   - `unavailable`, `upstream`, `network` — the provider could not be reached, or this
 *     deployment has no bridge at all. Nothing about the pool was established, so it is
 *     `unavailable` and the remedy is to retry rather than to conclude anything.
 *
 * Reporting all four as "no data" would tell a reader that a pool CoinGecko never answered
 * for does not exist, which is the fabrication the product forbids.
 *
 * ## Why `boundaryTrust` is always `not-checked` here
 *
 * R49 and R50 run in `runSimulation`, which `check-arch` forbids the browser from importing
 * for a value. So the browser genuinely has not checked them, and saying so is the only
 * honest value. Treating it as `satisfied` would report Verified Execution as available for a
 * deployment whose trust anchor was never provisioned.
 */
import { assessCapabilities } from "../../../core/capability/assess.js";
import { seriesLimitations } from "../../../core/validation/series-coverage.js";
import type {
  Assessment,
  AssessmentInput,
  MarketPresenceState,
  SeriesPresenceState,
  SnapshotPresenceState,
} from "../../../core/types/capability.js";
import type { Classification } from "../../../core/types/classification.js";
import type { Snapshot } from "../../../core/types/snapshot.js";
import type { MarketErrorKind, MarketPoolRecord } from "./market-client.js";

/** The market-data presence implied by a client result. */
export type MarketPresence =
  | { readonly state: "present"; readonly record: MarketPoolRecord }
  | { readonly state: "absent" }
  | { readonly state: "unavailable" };

/**
 * A market failure as a presence state.
 *
 * Exported so a page that holds only the error can classify it without reconstructing the
 * rule, and so the test can assert each kind maps where the header says it does.
 */
export function marketPresenceOfFailure(kind: MarketErrorKind): MarketPresenceState {
  return kind === "invalid" ? "absent" : "unavailable";
}

/**
 * The series presence of a snapshot, and the limitations its candles carry.
 *
 * `hour` is preferred over `day` when both exist because the hourly series is the finer
 * measurement and the one whose holes are visible at the resolution the product reasons at.
 * A snapshot with neither is `absent`: the file was read and holds no candles, which is
 * different from a file that could not be read.
 */
export function seriesOf(snapshot: Snapshot | null): {
  readonly presence: SeriesPresenceState;
  readonly limitations: readonly string[];
} {
  if (snapshot === null) return { presence: "absent", limitations: [] };

  const hour = snapshot.series.hour;
  if (hour !== undefined && hour.length > 0) {
    return { presence: "present", limitations: seriesLimitations(hour, "hour") };
  }

  const day = snapshot.series.day;
  if (day.length > 0) {
    return { presence: "present", limitations: seriesLimitations(day, "day") };
  }

  return { presence: "absent", limitations: [] };
}

/**
 * The snapshot presence of a pool the app tried to load.
 *
 * `reason` is `null` for a present snapshot. The two absent cases are kept apart because the
 * index naming an unreadable file is a broken deployment, while an index that does not name
 * the pool is a pool nobody recorded — and only the first is a defect.
 */
export type SnapshotLoad =
  | { readonly state: "present"; readonly snapshot: Snapshot }
  | { readonly state: "absent"; readonly reason: string }
  | { readonly state: "unreadable"; readonly reason: string };

/** Everything the assessment needs, as the app holds it. */
export type AppInputs = {
  readonly snapshot: SnapshotLoad;
  readonly market: MarketPresence;
  readonly classification: Classification | null;
  /** Limitations already measured elsewhere, e.g. an incomplete market search. */
  readonly extraLimitations?: readonly string[];
};

/** The full five-capability assessment for one pool, from app state. */
export function assessFrom(inputs: AppInputs): Assessment {
  return assessCapabilities(assessmentInputOf(inputs));
}

/** The `AssessmentInput` the core model reads. Exported so a test can inspect the mapping. */
export function assessmentInputOf(inputs: AppInputs): AssessmentInput {
  const { presence, limitations } = seriesOf(
    inputs.snapshot.state === "present" ? inputs.snapshot.snapshot : null,
  );

  return {
    snapshot: snapshotPresenceOf(inputs.snapshot),
    series: presence,
    market: inputs.market.state,
    classification: inputs.classification,
    boundaryTrust: "not-checked",
    limitations: [...limitations, ...(inputs.extraLimitations ?? [])],
  };
}

function snapshotPresenceOf(load: SnapshotLoad): SnapshotPresenceState {
  return load.state;
}
