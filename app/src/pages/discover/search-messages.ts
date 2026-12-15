/**
 * The words a search result screen is allowed to use.
 *
 * ## Why the copy is a module and not inline JSX
 *
 * Four situations produce four different sentences, and only one of them is a
 * warning. Written inline, the distinction is a chain of ternaries inside a
 * component that no test can reach, which is exactly how "a network query is a
 * failure" survived in the product: the sentence was *correct* and the tone was
 * wrong. Here each situation is a value, and a test asserts the tone.
 *
 * ## Why the terminal period is normalised rather than trusted
 *
 * `market-client.ts` returns reasons that already end in a period
 * ("The market service returned invalid JSON."). Interpolating one into a
 * composed sentence produced `JSON..`, which reads as a typo and makes the one
 * sentence that reports a real failure look careless. The composer strips any
 * run of trailing periods and adds exactly one.
 */
import { classifySearchIntent } from "./search-intent.js";
import type { LiveOutcome } from "./useUnifiedSearch.js";

/** One message, and the tone it must be rendered in. `warning` is the only amber. */
export type SearchMessage = {
  readonly tone: "muted" | "warning";
  readonly text: string;
};

/**
 * A reason, as one sentence with exactly one terminal period.
 *
 * Empty text stays empty: composing "unavailable: . Showing…" would invent a
 * reason the service did not give.
 */
export function asSentence(text: string): string {
  const trimmed = text.trim().replace(/[.\s]+$/u, "");
  return trimmed === "" ? "" : `${trimmed}.`;
}

/**
 * What the live half of the search implies, or `null` when there is nothing to say.
 *
 * Four outcomes, three messages:
 *
 * - `none` — the query was per-network by nature, so the live half was never
 *   asked. This is correct behaviour and is reported in the muted tone.
 * - `failed` — a genuine failure. Amber, `role="status"`, and the reason the
 *   service gave is carried through verbatim rather than replaced by a summary.
 * - `ok` with no records — the live half worked and found nothing. A neutral
 *   hint, not a warning: nothing failed.
 * - `ok` with records — no message at all. A successful search must not be
 *   announced as a failure, and must not be annotated either.
 */
export function liveMessage(live: LiveOutcome): SearchMessage | null {
  if (live.kind === "none") {
    return {
      tone: "muted",
      text: "Network searches read the committed catalogue only. Live discovery is per-token.",
    };
  }

  if (live.kind === "failed") {
    return {
      tone: "warning",
      text: `Live search unavailable: ${asSentence(live.reason)} Showing committed results only.`,
    };
  }

  if (live.count === 0) {
    return { tone: "muted", text: "No live pools matched this query." };
  }

  return null;
}

/** The two sentences an empty result list carries: what was searched, and what to do. */
export type EmptyCopy = {
  readonly headline: string;
  readonly detail: string;
  readonly next: string;
};

/**
 * Why nothing matched, named by the field the query actually read.
 *
 * "No pools found. Try a different search term." is the message that hid D-1: it
 * is true of an address that does not exist and equally true of a search that
 * never looked at the address at all. A reader cannot tell those apart, so the
 * copy names the field and the reader can see that the right thing was compared.
 */
export function emptySearchCopy(query: string): EmptyCopy {
  const intent = classifySearchIntent(query);

  if (intent.type === "address") return addressMiss(intent.address);
  if (intent.type === "ticker") return tickerMiss(intent.ticker);
  if (intent.type === "pair") return pairMiss(intent.symbols);
  if (intent.type === "network") return networkMiss(intent.network);
  return genericMiss(intent.text);
}

function addressMiss(address: string): EmptyCopy {
  return {
    headline: `No committed pool address starts with “${address}”.`,
    detail:
      "This search compared the pool address field only, character for character, " +
      "and case-sensitively — a Solana address is base58, so case is part of the value.",
    next: "Check the address, or search by name, ticker, pair or venue instead.",
  };
}

function tickerMiss(ticker: string): EmptyCopy {
  return {
    headline: `No committed pool trades ${ticker}.`,
    detail:
      "This search compared the tickers recorded in data/tokens.json, not the " +
      "characters of the pool name.",
    next: "Try the pair instead, for example SOL/USDC.",
  };
}

function pairMiss(symbols: readonly [string, string]): EmptyCopy {
  return {
    headline: `No committed pool trades ${symbols[0]} / ${symbols[1]}.`,
    detail: "This search compared the tickers recorded in data/tokens.json, in either order.",
    next: "Try one ticker on its own, or search by pool address.",
  };
}

function networkMiss(network: string): EmptyCopy {
  return {
    headline: `No pool in the committed catalogue is on ${network}.`,
    detail: "Every committed pool in this build is on Solana.",
    next: "Search by pool address, name, ticker, pair or venue.",
  };
}

function genericMiss(text: string): EmptyCopy {
  return {
    headline: `No committed pool matches “${text}”.`,
    detail:
      "This search compared the pool address, the pool name, the tickers recorded in " +
      "data/tokens.json, and the venue.",
    next: "Check the spelling, or paste a pool address instead.",
  };
}
