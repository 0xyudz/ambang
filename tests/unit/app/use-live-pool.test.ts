import { describe, it, expect } from "vitest";

import { stateFrom } from "../../../app/src/pages/discover/useLivePool.js";
import { LIVE_ADDRESS, liveRecord } from "./live-record-fixture.js";

/**
 * The two things a settled pool read can become, and the origin it carries.
 *
 * `stateFrom` is separated from the hook so these are assertions about values
 * rather than about React timing. The one claim worth pinning is that a failure
 * keeps its kind: the page words "this build has no API" and "the quota is spent"
 * differently, and a collapsed error would make every failure look like a broken
 * pool.
 */

describe("stateFrom", () => {
  it("carries a live record and its origin into the ready state", () => {
    const state = stateFrom({ ok: true, origin: "live", data: liveRecord() });

    expect(state.status).toBe("ready");
    expect(state.status === "ready" ? state.record.poolAddress : "").toBe(LIVE_ADDRESS);
    expect(state.status === "ready" ? state.origin : "").toBe("live");
  });

  it("keeps a cached reading labelled as cached", () => {
    const state = stateFrom({ ok: true, origin: "cached-live", data: liveRecord() });

    expect(state.status === "ready" ? state.origin : "").toBe("cached-live");
  });

  it("turns a failure into a sentence and its kind", () => {
    const state = stateFrom({
      ok: false,
      kind: "upstream",
      error: "The market-data quota is momentarily spent.",
    });

    expect(state.status).toBe("error");
    expect(state.status === "error" ? state.kind : "").toBe("upstream");
    expect(state.status === "error" ? state.error : "").toContain("quota");
  });
});
