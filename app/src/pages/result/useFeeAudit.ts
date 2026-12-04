/**
 * The fee audit, loaded beside the card.
 *
 * ## Why the tape is fetched here and not with the run
 *
 * The run needs a snapshot, and a snapshot is small. A tape can be 104 KB, and most
 * runs have no tape for their day at all, so fetching one up front would cost every
 * visitor a download to answer a question most of them will not see. This hook loads
 * it after the card has rendered.
 *
 * ## Why every state is printable
 *
 * `loading` is a state, not a blank. `ready` carries either an audit or the reason
 * there is none — and "no tape" is the ordinary case, so it must read as a statement
 * about the evidence rather than as a failure of the page. `error` carries the
 * message. Nothing here throws into the card: a missing tape file must not take down
 * a result whose own numbers are correct and verified.
 *
 * ## Why the band comes from the run and the day from the snapshot
 *
 * `output.bounds` is the band the engine charged the fee against, so handing it over
 * makes the two fees describe one position. The day is the newest candle in the
 * snapshot the run read (see `audit-day.ts`), so a link cannot point the audit at a
 * day the run never saw.
 */
import { useEffect, useRef, useState } from "react";

import { auditFee } from "../../../../application/audit-fee.js";
import { loadTape } from "../../state/tape-store.js";
import { newestCandleDay } from "./audit-day.js";
import type { FeeAuditOutcome } from "../../../../core/types/fee-audit.js";
import type { SimParams } from "../../../../core/types/sim-params.js";
import type { SimulateOutput } from "../../../../core/types/simulate-io.js";
import type { Snapshot } from "../../../../core/types/snapshot.js";

export type FeeAuditState =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly outcome: FeeAuditOutcome }
  | { readonly status: "error"; readonly message: string };

export type FeeAuditRequest = {
  readonly snapshot: Snapshot;
  readonly output: SimulateOutput;
  readonly params: SimParams;
};

export function useFeeAudit(request: FeeAuditRequest | null): FeeAuditState {
  const [state, setState] = useState<FeeAuditState>({ status: "loading" });

  const key =
    request === null
      ? null
      : JSON.stringify({
          pool: request.snapshot.pool.address,
          day: newestCandleDay(request.snapshot),
          params: request.params,
          bounds: request.output.bounds,
        });

  const latest = useRef(request);
  latest.current = request;

  useEffect(() => {
    const current = latest.current;
    if (key === null || current === null) return;

    let cancelled = false;
    setState({ status: "loading" });

    void execute(current).then((next) => {
      if (!cancelled) setState(next);
    });

    return () => {
      cancelled = true;
    };
  }, [key]);

  return state;
}

async function execute(request: FeeAuditRequest): Promise<FeeAuditState> {
  try {
    const day = newestCandleDay(request.snapshot);
    const tape = day === null ? null : await loadTape(request.snapshot.pool.address, day);

    const outcome = auditFee({
      tape,
      bounds: request.output.bounds,
      params: request.params,
      tvlUsd: Number(request.snapshot.pool.reserveInUsd),
    });

    return { status: "ready", outcome };
  } catch (error) {
    return { status: "error", message: describe(error) };
  }
}

function describe(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}
