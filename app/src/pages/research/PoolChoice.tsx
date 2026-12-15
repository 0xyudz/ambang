/**
 * The pool picker on the Research landing page, in all three of its states.
 *
 * ## Why the picker is separate from the page
 *
 * The picker is the only part of Research that has states of its own: a catalogue that is
 * still loading, a catalogue that is empty or failed, and a catalogue with pools in it. The
 * page around it does not branch at all — it renders the picker and then one card per
 * module. Keeping the branching in its own module means the page stays a layout, and the
 * three states can be read in one place.
 *
 * ## Why the states are worded rather than implied
 *
 * "No committed pools are available" is a different fact from "the catalogue is still
 * loading", and a reader who is shown an empty picker with no sentence cannot tell which
 * one they are looking at. Each state therefore carries its own sentence, and the empty and
 * failed states are deliberately the same sentence: from the reader's side there is nothing
 * to choose either way, and naming an internal failure would not change what they can do.
 */
import { Combobox } from "../../components/Combobox.js";
import type { DiscoverRow } from "../discover/discover-rows.js";

/** The picker, with its three states worded rather than assumed. */
export function PoolChoice({
  status,
  rows,
  selectedPool,
  onSelect,
}: {
  readonly status: "idle" | "loading" | "ready" | "empty" | "error";
  readonly rows: readonly DiscoverRow[];
  readonly selectedPool: string | null;
  readonly onSelect: (pool: string | null) => void;
}) {
  return (
    <section className="research-pool-choice">
      <h2>Choose a pool</h2>
      <p className="ui-hint">
        The Pool Risk Passport and Historical Market Analysis are about one pool. Pick it here;
        Cross-Venue Intelligence and Strategy Autopsy need no pool to open.
      </p>

      <PoolPickerBody status={status} rows={rows} selectedPool={selectedPool} onSelect={onSelect} />
    </section>
  );
}

/** The picker itself, or the sentence explaining why there is no picker. */
function PoolPickerBody({
  status,
  rows,
  selectedPool,
  onSelect,
}: {
  readonly status: "idle" | "loading" | "ready" | "empty" | "error";
  readonly rows: readonly DiscoverRow[];
  readonly selectedPool: string | null;
  readonly onSelect: (pool: string | null) => void;
}) {
  if (status === "ready" && rows.length > 0) {
    return (
      <Combobox
        label="Pool"
        options={rows.map((row) => ({
          value: row.entry.pool,
          label: `${row.entry.name} (${row.entry.dex ?? "Unknown"})`,
        }))}
        value={selectedPool ?? ""}
        onChange={onSelect}
        placeholder="Choose a pool…"
      />
    );
  }

  if (status === "loading" || status === "idle") {
    return <p className="ui-hint">Loading the committed catalogue…</p>;
  }

  return (
    <p className="ui-hint">
      No committed pools are available. Visit Discover to see what the catalogue holds.
    </p>
  );
}
