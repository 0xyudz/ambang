/**
 * The committed legacy pin set, read by the offline verifier.
 *
 * ## Why this lives in `scripts/` and not `adapters/`
 *
 * `scripts/verify.mjs` is deliberately plain JavaScript — it must run on a judge's
 * machine with no TypeScript toolchain — so it cannot import `adapters/`, which is
 * TypeScript. This is the small amount of filesystem code the CLI needs, kept beside
 * the CLI.
 *
 * The *rule* is not here. `decideLegacyPin` lives in `core/receipt/legacy-pin.ts` and
 * reaches this file through `dist/engine.mjs`, exactly as `readReceiptShape` does, so
 * the CLI and `application/verify-result.ts` cannot disagree about what "pinned"
 * means. This module only answers "what bytes are on disk".
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Where the pin set lives, relative to the data directory. */
const PINS_DIR = "receipts";
const PINS_FILE = "legacy-pins.json";

/**
 * The parsed pin file, or `null` when none is committed or it is not JSON.
 *
 * `null` rather than a throw: an absent pin file means no legacy receipt is pinned,
 * which is a refusal with a rule id (`legacy-receipt-unpinned`), not a crash. A file
 * that cannot be parsed is treated the same way for the same reason.
 */
export function readLegacyPins(dataDir) {
  const path = join(dataDir, PINS_DIR, PINS_FILE);
  if (!existsSync(path)) return null;

  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}
