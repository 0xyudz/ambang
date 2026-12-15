/**
 * What a live CoinGecko record says about itself, in the product's words.
 *
 * ## Why these are functions and not template literals in the component
 *
 * The same three rules apply to every field and each one has a wrong answer that
 * looks right:
 *
 *   1. An absent figure prints `—` with its reason, never `0`.
 *   2. A cached reading may not print the word "live", whatever its numbers say.
 *   3. A record whose completeness is unknown is never described as exhaustive.
 *
 * Written inline, rule 2 is the one that gets broken, because `origin === "live"`
 * reads naturally in a component that has just fetched something. Here the
 * vocabulary comes from `core/market/origin.ts`, which is the module that exists
 * so that "live" has exactly one meaning.
 *
 * ## Why a figure takes `Observed<string>` and not a number
 *
 * The API sends decimal strings with more precision than a double holds, and the
 * engine is the layer allowed to decide when precision is lost. For display the
 * conversion is fine — a compact `$4.75M` is not fed back anywhere — but it is
 * done here, once, so a component never receives a raw string it might print
 * unformatted or parse with a different rounding.
 */
import { completenessSentence } from "../../../../core/market/completeness.js";
import { ORIGIN_DETAIL, ORIGIN_LABEL } from "../../../../core/market/origin.js";
import {
  formatMissing,
  formatUsd,
  formatUsdCompact,
  formatUsdFine,
  formatUsdPrice,
  missing,
} from "../../../../core/format/usd.js";
import { formatPctPoints } from "../../../../core/format/pct.js";
import type { Figure } from "./figures.js";
import type {
  Completeness,
  DataOrigin,
  Freshness,
  MarketPoolRecord,
  Observed,
} from "../../../../core/types/market-data.js";

/**
 * A dollar figure from the API's decimal string, or the reason it is absent.
 *
 * ## Why a sub-dollar figure is not printed with `formatUsdCompact`
 *
 * `formatUsdCompact` rounds to whole dollars below $1,000 — right for a value axis, wrong for a
 * reserve. Measured live: the Starknet / SOL pool reports `liquidityUsd` of
 * `0.0005649615081`, which the compact form printed as `$0`. A positive reserve rendered as zero
 * is the one substitution this product forbids, and it happened on the page whose top card is
 * that figure. Below one dollar the exact form is used, so the reading keeps its own precision
 * instead of being rounded into a claim that the pool holds nothing.
 */
export function usdFigure(value: Observed<string>, what: string): Figure {
  if (!value.present) return missing(value.reason);

  const parsed = Number(value.value);
  if (!Number.isFinite(parsed)) return missing(`The API sent a ${what} that is not a number.`);

  return Math.abs(parsed) < 1 ? formatUsdFine(parsed) : formatUsdCompact(parsed);
}

/**
 * A dollar amount for a row, or the words that stand in for one.
 *
 * ## Why the raw string was the defect
 *
 * Both callers printed `` `$${value.value}` `` — the wire's own decimal string, unformatted. A
 * liquidity event worth 1.2 million dollars printed as `$1234567.891234`: a number nobody reads
 * at a glance, whose trailing digits are not a claim the API made. Every other dollar figure in
 * the product goes through `core/format/usd.ts`; these two rows were the last place that did not.
 *
 * ## Why `formatUsd` and not `formatUsdCompact`
 *
 * `formatUsdCompact` is the chart-axis formatter and rounds to whole dollars below $1,000 — its
 * own doc says so. On a liquidity event of `1.16132491` it would print `$1`, and on the tape row
 * `12.35` it would print `$12`. Both are real amounts whose cents are the only thing
 * distinguishing them from a much larger one, and a row has the width for them. So the exact
 * form is used: `$1.16`, `$12.35`, `$1,234,567.89`.
 *
 * ## Why this returns display text rather than a `Figure`
 *
 * `usdFigure` returns a `Figure` and `figureText` resolves an absence to the em dash, leaving
 * the reason to the component. That is right on a card, where the reason has a line of its own.
 * It is wrong inside a `<li>`: `—` between a direction and a timestamp reads as a value the
 * reader should interpret, and there is nowhere in the row to put the reason. So the two
 * absences are different sentences instead, and the caller supplies the words for the first:
 *
 *   - the API did not report the field → the caller's `absent` phrase ("an unreported value");
 *   - the API reported the field and it is not a number → a distinct sentence, because that is a
 *     defect in the response rather than a gap in it.
 */
export function usdText(value: Observed<string>, absent: string): string {
  if (!value.present) return absent;

  const parsed = Number(value.value);
  if (!Number.isFinite(parsed)) {
    return "a value the API did not send as a number";
  }

  return formatUsd(parsed);
}

/** A price, which needs more digits than a compact figure. */
export function priceFigure(value: Observed<string>): Figure {
  if (!value.present) return missing(value.reason);

  const parsed = Number(value.value);
  if (!Number.isFinite(parsed)) return missing("The API sent a price that is not a number.");
  if (parsed === 0) return missing("The API reported a price of zero.");

  return formatUsdPrice(parsed);
}

/**
 * The fee percentage, or `—`.
 *
 * Never inferred from the venue. `pool_fee_percentage` was `null` for every
 * Solana pool measured, and `prefillFeeTier` — which supplies a venue-typical
 * tier on the snapshot path — is deliberately not used here: a live record is a
 * reading of what the API said, and filling in a typical value would present an
 * Ambang assumption as a CoinGecko fact.
 */
export function liveFeeFigure(value: Observed<string>): Figure {
  if (!value.present) return missing(value.reason);

  const parsed = Number(value.value);
  if (!Number.isFinite(parsed)) return missing("The API sent a fee that is not a number.");

  return formatPctPoints(parsed);
}

/** The trade counts, as one figure: `32166 buys, 30873 sells`. */
export function activityFigure(record: MarketPoolRecord): Figure {
  const activity = record.tradeActivity;
  if (!activity.present) return missing(activity.reason);

  const { buys, sells, uniqueTraders } = activity.value;
  if (!buys.present || !sells.present) {
    return missing("The API did not report both sides of the 24h trade count.");
  }

  const traders = uniqueTraders.present ? `, ${String(uniqueTraders.value)} traders` : "";
  return `${String(buys.value)} buys, ${String(sells.value)} sells${traders}`;
}

/** The origin heading, which may never say "live" for a cached reading. */
export function originHeading(origin: DataOrigin): string {
  return ORIGIN_LABEL[origin];
}

/**
 * The sentence under the heading.
 *
 * No branch: `ORIGIN_DETAIL` already words each origin differently, and it is the
 * table a test asserts. A conditional here would be a second place where "live"
 * could be claimed, which is the thing `core/market/origin.ts` exists to prevent.
 */
export function originDetail(origin: DataOrigin): string {
  return ORIGIN_DETAIL[origin];
}

/** How old the reading is, in words that match its status. */
export function freshnessLabel(freshness: Freshness): string {
  if (freshness.status === "fresh") return "Fresh";
  if (freshness.status === "stale") return "Stale";
  return "Age unknown";
}

/** The sentence behind a freshness status. Never empty. */
export function freshnessDetail(freshness: Freshness): string {
  if (freshness.status === "fresh") {
    return `Read ${describeAge(freshness.ageMs)} ago, inside the freshness window.`;
  }

  return freshness.reason ?? "The age of this reading could not be established.";
}

/**
 * The completeness verdict, worded by the module that classified it.
 *
 * Only for a *search*, where the verdict is about pagination and an empty page is
 * the evidence behind it.
 */
export function completenessLabel(completeness: Completeness): string {
  return completenessSentence(completeness);
}

/**
 * A single record's completeness, worded for what it actually says.
 *
 * ## Why this is not `completenessLabel`
 *
 * `completenessSentence` words a verdict as "the last page came back empty after
 * N page(s)". That is true of a search run and false of a record: a pool record
 * arrives in one response that was never paginated, so no empty page was ever
 * observed. Printing the search sentence on a card would assert evidence that
 * does not exist — the exact class of claim this product refuses to make.
 *
 * So a complete record is described as one response that arrived whole, which is
 * the fact the mapper recorded. An incomplete record keeps the classifier's own
 * wording, because then there is a real limitation to report.
 */
export function recordCompleteness(completeness: Completeness): string {
  if (completeness.status === "complete") {
    return "One response, not paginated: this record arrived whole.";
  }

  return completenessSentence(completeness);
}

/** Renders a figure, resolving an absence to the em dash plus its reason. */
export function figureText(figure: Figure): string {
  return typeof figure === "string" ? figure : formatMissing(figure);
}

/** Whole seconds, minutes or hours. `null` is an unknown age, never `0s`. */
function describeAge(ageMs: number | null): string {
  if (ageMs === null) return "an unknown time";
  if (ageMs < 60_000) return `${String(Math.max(1, Math.round(ageMs / 1_000)))}s`;
  if (ageMs < 3_600_000) return `${String(Math.round(ageMs / 60_000))} min`;
  return `${String(Math.round(ageMs / 3_600_000))} h`;
}
