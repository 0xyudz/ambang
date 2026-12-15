/**
 * The metric keys compared, and the words they are shown under.
 *
 * Kept apart from the readers so both the committed reader and the live reader can import
 * the vocabulary without importing each other — a cycle between them would make the
 * module graph depend on which file happened to be imported first.
 */
export const METRIC_KEYS = [
  "price",
  "liquidity",
  "volume24h",
  "tradeActivity",
  "fee",
  "historical",
] as const;

export type MetricKey = (typeof METRIC_KEYS)[number];

export const METRIC_LABELS: Readonly<Record<MetricKey, string>> = {
  price: "Price (USD)",
  liquidity: "Liquidity (USD)",
  volume24h: "24h Volume (USD)",
  tradeActivity: "Trade activity (24h)",
  fee: "Pool fee",
  historical: "Historical observations",
};
