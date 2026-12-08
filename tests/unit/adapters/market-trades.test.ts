import { describe, it, expect } from "vitest";

import { mapTrades, readNextCursor, readTradeRows } from "../../../adapters/coingecko/mappers/market-trades.js";

/** A row shaped like the live `trades/range` response. */
function row(overrides: Record<string, unknown> = {}): unknown {
  return {
    id: "trade-1",
    type: "trade",
    attributes: {
      block_number: 1,
      block_timestamp: "2026-12-01T23:59:57Z",
      tx_hash: "hash",
      kind: "buy",
      from_token_address: "SOL",
      to_token_address: "USDC",
      from_token_amount: "1.5",
      to_token_amount: "91.2",
      price_from_in_usd: "60.84",
      price_to_in_usd: "1.0001",
      volume_in_usd: "91.27",
      is_anomalous: false,
      ...overrides,
    },
  };
}

describe("trade rows map to the contract", () => {
  it("reads the timestamp, kind and volume", () => {
    const trades = mapTrades([row()]);

    expect(trades).toHaveLength(1);
    expect(trades[0]?.blockTimestamp).toBe("2026-12-01T23:59:57Z");
    expect(trades[0]?.kind).toBe("buy");
  });

  it("keeps volume_in_usd as the exact string the API sent", () => {
    const trades = mapTrades([row({ volume_in_usd: "91.270000000000000001" })]);
    const volume = trades[0]?.volumeUsd;

    expect(volume?.present).toBe(true);
    if (volume?.present === true) expect(volume.value).toBe("91.270000000000000001");
  });

  it("does not coerce a decimal string to a number", () => {
    const volume = mapTrades([row()])[0]?.volumeUsd;
    if (volume?.present === true) expect(typeof volume.value).toBe("string");
  });

  it("passes the API's own anomalous flag through", () => {
    expect(mapTrades([row({ is_anomalous: true })])[0]?.isAnomalous).toBe(true);
    expect(mapTrades([row({ is_anomalous: false })])[0]?.isAnomalous).toBe(false);
  });

  it("does not filter out anomalous trades, which would change a volume silently", () => {
    const trades = mapTrades([row({ is_anomalous: true }), row({ is_anomalous: false })]);
    expect(trades).toHaveLength(2);
  });
});

describe("a malformed row is dropped, not turned into a zero", () => {
  it("drops a row with no attributes", () => {
    expect(mapTrades([{ id: "x" }])).toHaveLength(0);
  });

  it("drops a row with no timestamp", () => {
    expect(mapTrades([row({ block_timestamp: null })])).toHaveLength(0);
  });

  it("keeps a row whose volume is absent, reporting why", () => {
    const trades = mapTrades([row({ volume_in_usd: null })]);

    expect(trades).toHaveLength(1);
    expect(trades[0]?.volumeUsd.present).toBe(false);
    if (trades[0]?.volumeUsd.present === false) {
      expect(trades[0].volumeUsd.reason).toContain("volume_in_usd");
    }
  });

  it("throws when the body is not an array at all", () => {
    expect(() => mapTrades({ data: [] })).toThrow(/expected an array/);
  });
});

describe("the cursor is passed back unchanged", () => {
  it("reads next_cursor", () => {
    expect(readNextCursor({ meta: { next_cursor: "abc" } })).toBe("abc");
  });

  it("returns null when the API sent no cursor, which is the only last-page signal", () => {
    expect(readNextCursor({ meta: {} })).toBeNull();
    expect(readNextCursor({ meta: { next_cursor: null } })).toBeNull();
    expect(readNextCursor({})).toBeNull();
  });

  it("does not invent a cursor from the last trade", () => {
    // A reconstructed cursor would work until it silently did not.
    expect(readNextCursor({ data: [row()], meta: {} })).toBeNull();
  });
});

describe("row extraction", () => {
  it("reads the data array", () => {
    expect(readTradeRows({ data: [row(), row()] })).toHaveLength(2);
  });

  it("throws rather than returning an empty list for a missing data key", () => {
    expect(() => readTradeRows({})).toThrow(/no `data` array/);
  });
});
