/**
 * The three recordings beside the snapshot, each resolved independently.
 *
 * ## Why this is its own module
 *
 * Discover needs four facts that live outside `data/index.json`: which tickers each pool
 * pairs, whether a wrapper basis was scanned, whether an exit route was, and (from the
 * snapshot itself) whether an hourly series exists. They are fetched in parallel and
 * each may legitimately be absent, so the failure handling is worth naming rather than
 * repeating inline three times.
 *
 * ## Why a failure becomes a sentence instead of a rejection
 *
 * A malformed committed file is a real defect and must be visible. It must not, however,
 * take down the catalogue: the other two recordings are still readable, and a page that
 * shows six pools and one warning is more useful than one that shows nothing. So each
 * loader settles into a value and the page prints every failure it found.
 */
import { loadBasisIndex } from "../../state/basis-index-store.js";
import { loadExitIndex } from "../../state/exit-index-store.js";
import { loadTokenLogos } from "../../state/token-logo-store.js";

export type Sides = {
  /** Pool address -> its two tickers, in pair order. */
  readonly symbols: ReadonlyMap<string, readonly string[]>;
  readonly basisPools: ReadonlySet<string>;
  readonly exitPools: ReadonlySet<string>;
  /** One sentence per recording that could not be read. */
  readonly warnings: readonly string[];
};

const NAMES = ["data/tokens.json", "data/basis/index.json", "data/exit/index.json"] as const;

type Settled<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string };

export async function loadSides(): Promise<Sides> {
  const [tokens, basis, exit] = await Promise.all([
    settle(loadTokenLogos()),
    settle(loadBasisIndex()),
    settle(loadExitIndex()),
  ]);

  return {
    symbols: tokens.ok ? symbolsOf(tokens.value) : new Map(),
    basisPools: basis.ok ? new Set(basis.value.map((entry) => entry.pool)) : new Set(),
    exitPools: exit.ok ? new Set(exit.value.map((entry) => entry.pool)) : new Set(),
    warnings: warningsOf([tokens, basis, exit]),
  };
}

async function settle<T>(promise: Promise<T>): Promise<Settled<T>> {
  try {
    return { ok: true, value: await promise };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

function warningsOf(results: readonly Settled<unknown>[]): readonly string[] {
  return results.flatMap((result, index) =>
    result.ok ? [] : [`${NAMES[index] ?? "a recording"} could not be read: ${result.error}`],
  );
}

/**
 * Pool address -> its two tickers.
 *
 * Both sides must be recorded. A pair where only one mint has a symbol is skipped
 * rather than printed as `SOL / ?`: a half-known pair is not a searchable pair, and the
 * display name already carries both tickers for a reader who is looking at the card.
 */
function symbolsOf(
  record: Awaited<ReturnType<typeof loadTokenLogos>>,
): ReadonlyMap<string, readonly string[]> {
  const symbols = new Map<string, readonly string[]>();

  for (const [pool, pair] of record.pairs) {
    const base = record.logos.get(pair.baseMint)?.symbol ?? null;
    const quote = record.logos.get(pair.quoteMint)?.symbol ?? null;
    if (base === null || quote === null) continue;
    symbols.set(pool, [base, quote]);
  }

  return symbols;
}
