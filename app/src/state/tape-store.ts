/**
 * Recorded trade tapes, read from `data/tapes/` in the browser.
 *
 * ## Why a 404 is a value and not an error
 *
 * Most pools and most days have no recorded tape, and that is the normal state: a
 * recording costs hundreds of API pages. So "no tape" is reported as `null` rather
 * than thrown, and the panel says the model's fee is unchecked instead of rendering
 * a failure where a measurement was never possible.
 *
 * A tape that exists but does not parse *is* an error, because that means the
 * committed file is wrong and a silent `null` would hide it.
 *
 * ## Why the tape is fetched on demand rather than with the snapshot
 *
 * A tape is 6 KB for a stable pair and 104 KB for a busy one. Bundling it into every
 * result page load would cost that on every visit to answer a question most runs do
 * not ask, so it is fetched beside the card, after the numbers are already on
 * screen.
 */
import type { Tape } from "../../../core/types/tape.js";
import { isTape } from "./tape-shape.js";

const tapeCache = new Map<string, Promise<Tape | null>>();

/** `data/tapes/{pool}/{date}.json`. */
export function tapeUrl(pool: string, date: string): string {
  return `/data/tapes/${pool}/${date}.json`;
}

/**
 * Reads the tape for a pool and day, or `null` when none was recorded.
 *
 * Cached per `{pool}/{date}` so a re-render does not re-fetch a 104 KB file. A
 * rejected fetch is evicted so a transient network failure can be retried.
 */
export function loadTape(pool: string, date: string): Promise<Tape | null> {
  const key = `${pool}/${date}`;
  const cached = tapeCache.get(key);
  if (cached !== undefined) return cached;

  const promise = fetchTape(pool, date).catch((error: unknown) => {
    tapeCache.delete(key);
    throw error;
  });
  tapeCache.set(key, promise);
  return promise;
}

async function fetchTape(pool: string, date: string): Promise<Tape | null> {
  const url = tapeUrl(pool, date);
  const response = await fetch(url, { headers: { accept: "application/json" } });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Could not load ${url} (HTTP ${response.status}).`);

  const parsed: unknown = await response.json();
  if (!isTape(parsed)) throw new Error(`${url} is not a complete Ambang tape.`);
  return parsed;
}

/** Clears the cache. Tests use this; nothing in the app does. */
export function clearTapeCache(): void {
  tapeCache.clear();
}
