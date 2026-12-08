/**
 * Reading the committed legacy pin set off disk.
 *
 * ## Why a missing pin file is `null` and not an error
 *
 * The pin file is a refusal *source*, not a prerequisite. If it is absent, no legacy
 * receipt can be shown to be pinned, so every legacy receipt must refuse — which is
 * `legacy-receipt-unpinned`, the safe answer. Returning `null` lets `classify`-style
 * code report that by rule id instead of throwing something a caller has to interpret.
 *
 * ## Why this does not verify the file's own integrity
 *
 * There is nothing to verify it against. Phase 3.12 §8.4 proposes recording the pin
 * file's digest in a release manifest; that manifest does not exist. So this reads
 * bytes and hands them over, and the pin file is protected by the same thing the
 * registry is — repository review. Stated here because a reader who saw a digest
 * function nearby might otherwise assume more.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Where the pin set lives, relative to the data directory. */
const PINS_DIR = "receipts";
const PINS_FILE = "legacy-pins.json";

/**
 * The parsed pin file, or `null` when none is committed or it is not JSON.
 *
 * Never throws: a file that cannot be parsed is indistinguishable, for the purpose of
 * this rule, from a file that does not exist. Both mean "no legacy receipt is pinned",
 * and both are reported as `legacy-receipt-unpinned` rather than as a crash.
 */
export function readLegacyPins(dataDir: string): unknown {
  const path = join(dataDir, PINS_DIR, PINS_FILE);
  if (!existsSync(path)) return null;

  try {
    return JSON.parse(readFileSync(path, "utf8")) as unknown;
  } catch {
    return null;
  }
}
