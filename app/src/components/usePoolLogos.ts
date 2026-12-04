/**
 * Both sides of one pool, loaded after the row has rendered.
 *
 * ## Why this is a hook and not a fetch in the row
 *
 * The pool list renders a dozen rows at once, and the record is one small file that
 * serves all of them. The hook reads it through the store's cache, so the first row to
 * mount starts the fetch and every other row awaits the same promise. A per-row fetch
 * would be a dozen requests for one file.
 *
 * ## Why every state is drawable
 *
 * Artwork is decoration. `loading`, `absent` and `error` all produce an empty list, and
 * the component draws nothing where the discs would be. There is no state in which a row
 * waits on a picture, and no state in which a broken logo file can take a screen down.
 */
import { useEffect, useState } from "react";

import { poolSides } from "../state/token-logo-store.js";
import type { PoolSide } from "../state/token-logo-store.js";

export type PoolSides = readonly PoolSide[];

export function usePoolSides(pool: string): PoolSides {
  const [sides, setSides] = useState<PoolSides>([]);

  useEffect(() => {
    let cancelled = false;
    setSides([]);

    void poolSides(pool).then((next) => {
      if (!cancelled) setSides(next);
    });

    return () => {
      cancelled = true;
    };
  }, [pool]);

  return sides;
}
