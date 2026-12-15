/**
 * One recorded day of trades, read for the screens that need it.
 *
 * ## Why the absence of a tape is a state and not an error
 *
 * Tapes are recorded one day per pool by hand, and the committed set holds two. Most pools
 * have none, so "no tape" is the ordinary answer to this question and the screen has to say
 * it plainly. `loadTape` already reports a 404 as `null` rather than throwing; this hook
 * turns that `null` into a named state so no caller has to remember which of the two it got.
 *
 * ## Why there is no "no day" state here
 *
 * A snapshot with no daily candle has no day to ask about, and `null` as a filename would
 * fetch `/data/tapes/<pool>/null.json`. That is a request nobody meant, and its 404 would
 * then be reported as "no tape was recorded" — a sentence about a recording nobody could
 * have taken. So the caller decides the day before it calls this, and a screen with no day
 * says so itself. A state in this union for a request this hook never receives would be
 * dead honesty code, which is worse than none: it suggests the case is handled here.
 *
 * ## Why the effect is keyed on a string and reads the value from a ref
 *
 * The page builds its request inline on every render, so depending on the object would
 * re-fetch a 104 KB file on every unrelated render. `pool/day` is the value; the ref carries
 * the object the effect should use. Same arrangement as `useSnapshotLookup`.
 */
import { useEffect, useRef, useState } from "react";

import { loadTape } from "../../../state/tape-store.js";
import type { Tape } from "../../../../../core/types/tape.js";

export type TapeState =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly tape: Tape }
  /** No recording exists for this pool and day. A fact about the deployment, not a failure. */
  | { readonly status: "absent"; readonly day: string }
  | { readonly status: "error"; readonly message: string };

export type TapeRequest = {
  readonly pool: string;
  /** `YYYY-MM-DD`, from the snapshot the screen read. */
  readonly day: string;
};

export function useTape(request: TapeRequest | null): TapeState {
  const [state, setState] = useState<TapeState>({ status: "loading" });

  const key = request === null ? null : `${request.pool}/${request.day}`;
  const latest = useRef(request);
  latest.current = request;

  useEffect(() => {
    const current = latest.current;
    if (key === null || current === null) return;

    let cancelled = false;
    setState({ status: "loading" });

    void readTapeState(current).then((next) => {
      if (!cancelled) setState(next);
    });

    return () => {
      cancelled = true;
    };
  }, [key]);

  return state;
}

/**
 * One settled tape read as a state.
 *
 * Exported so the three outcomes can be asserted as values rather than through React timing —
 * the same arrangement `useLivePool` uses for `stateFrom`. The distinction it protects is the
 * whole reason this hook exists: `loadTape` reports a missing file as `null` and everything else
 * as a throw, and collapsing those two into one "no data" state would make a corrupt committed
 * file indistinguishable from a day nobody recorded.
 */
export async function readTapeState(request: TapeRequest): Promise<TapeState> {
  try {
    const tape = await loadTape(request.pool, request.day);
    if (tape === null) return { status: "absent", day: request.day };

    return { status: "ready", tape };
  } catch (error: unknown) {
    return { status: "error", message: describe(error) };
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
