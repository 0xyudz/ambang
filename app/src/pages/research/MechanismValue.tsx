/**
 * The mechanism field, worded for whichever of the three absences applies.
 *
 * ## Why the three absences are three sentences
 *
 * §3.4.2 requires them kept apart, because they are three different facts:
 *
 *   1. **Mechanism recorded as `"unknown"`** — a snapshot was read, and nobody recorded what the
 *      mechanism is. The pool's own record is incomplete. Only this case can say a mechanism was
 *      looked for and not found.
 *   2. **No readable snapshot at all** — the index names a snapshot and the file could not be
 *      read. Nothing was recorded, so nothing about a mechanism is known either way.
 *   3. **A live-only pool** — market data exists and no committed record does. A mechanism is not
 *      merely unrecorded; the source that could record one has never seen this pool.
 *
 * All three are worded as unknown, and only the first claims a mechanism was looked for. A
 * single "Mechanism unknown" for all three would collapse a finding about the pool's record into
 * a fact about the catalogue.
 */
import { mechanismWord } from "../discover/card-links.js";
import type { DiscoverRow } from "../discover/discover-rows.js";

export function MechanismValue({ catalogue }: { readonly catalogue: DiscoverRow | null }) {
  if (catalogue === null) {
    return (
      <span className="passport-fields__value-text">
        Not recorded — live market data cannot establish a mechanism
      </span>
    );
  }

  if (catalogue.snapshot === null) {
    return (
      <span className="passport-fields__value-text">
        Not recorded — the index names a snapshot for this pool, but the file could not be read,
        so nothing about its mechanism has been recorded
      </span>
    );
  }

  if (catalogue.snapshot.pool.type === "unknown") {
    return (
      <span className="passport-fields__value-text">
        Mechanism not recorded — the pool&rsquo;s record was read, and it does not say which
        mechanism it uses
      </span>
    );
  }

  return (
    <span className="passport-fields__value-text">
      {mechanismWord(catalogue.snapshot.pool.type)}
    </span>
  );
}
