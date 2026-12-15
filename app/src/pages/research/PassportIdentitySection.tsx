/**
 * Pool Identity Section — network, address, pair, DEX, and mechanism.
 *
 * ## Why the mechanism is read from `snapshot.pool.type`
 *
 * `DiscoverRow` has no `mechanism` field. The recorded mechanism is `snapshot.pool.type`, a
 * `"clmm" | "cp" | "unknown"` union on `PoolMeta`. An earlier version read
 * `catalogue.mechanism.state`, which does not exist and threw on every committed pool — the
 * passport never rendered.
 *
 * ## Why the address wraps
 *
 * A Solana address is 32–44 characters of unbroken base58 — the single most likely string in the
 * product to overflow a phone. §6.9 requires it to wrap, and `word-break: break-all` on
 * `.passport-fields__value--code` is the rule that does it. Measured at 360px: the address
 * occupies a 278px box and overflows it by 0px, so the rule holds.
 *
 * ## Why the mechanism's wording lives in `MechanismValue.tsx`
 *
 * The three absences are three sentences, and they are the part of this section that must not
 * collapse into one. Held here they were the bulk of the function and pushed it over the size
 * limit; as a component they can be read as the three-way statement they are.
 */
import { dexLabel } from "../discover/card-links.js";
import { CopyableAddress } from "../discover/CopyableAddress.js";
import { MechanismValue } from "./MechanismValue.js";
import type { DiscoverRow } from "../discover/discover-rows.js";

export function PassportIdentitySection({
  catalogue,
  poolAddress,
  dex,
  pair,
}: {
  readonly catalogue: DiscoverRow | null;
  readonly poolAddress: string;
  readonly dex: string;
  readonly pair: string;
}) {
  return (
    <section className="passport-section">
      <h2 className="passport-section__title">Pool Identity</h2>

      <dl className="passport-fields">
        <dt className="passport-fields__term">Network</dt>
        <dd className="passport-fields__value">Solana</dd>

        <dt className="passport-fields__term">Pool Address</dt>
        <dd className="passport-fields__value passport-fields__value--code">
          <PoolAddressValue poolAddress={poolAddress} />
        </dd>

        <dt className="passport-fields__term">Trading Pair</dt>
        <dd className="passport-fields__value">{pair}</dd>

        <dt className="passport-fields__term">Venue / DEX</dt>
        <dd className="passport-fields__value">{dexLabel(dex)}</dd>

        <dt className="passport-fields__term">Mechanism</dt>
        <dd className="passport-fields__value">
          <MechanismValue catalogue={catalogue} />
        </dd>

        <dt className="passport-fields__term">Catalogue Status</dt>
        <dd className="passport-fields__value">
          <CatalogueStatus catalogue={catalogue} />
        </dd>
      </dl>

      <p className="passport-section__hint">{catalogueHint(catalogue)}</p>
    </section>
  );
}

/** Whether the committed catalogue holds this pool, as a chip. */
function CatalogueStatus({ catalogue }: { readonly catalogue: DiscoverRow | null }) {
  if (catalogue === null) return <span className="ui-status ui-status--absent">Live only</span>;
  return <span className="ui-status ui-status--present">Committed</span>;
}

/**
 * The address, copyable, or a sentence saying the link carried none.
 *
 * Extracted from the field list for two reasons: it is the one value on this section that is a
 * control rather than text, and inlining the conditional pushed `PassportIdentitySection` over
 * the 40-line function limit — a lint rule standing in for "this function answers more than one
 * question".
 *
 * The empty case is a real state: `#/research-passport` with nothing after it names no pool, and
 * the route decides that before this section renders. Rendering an empty `<code>` there would
 * look like a rendering fault rather than the fact that the link named nothing.
 */
function PoolAddressValue({ poolAddress }: { readonly poolAddress: string }) {
  if (poolAddress === "") return <>No address in this link</>;
  return <CopyableAddress value={poolAddress} what="pool address" />;
}

/**
 * What the status above means for everything else on the page.
 *
 * A live-only pool is not a lesser pool: its market data is real. What it lacks is a committed
 * record, and therefore a mechanism, a program identity, and any recorded scan. The sentence
 * says that rather than leaving the reader to infer it from a dashed chip.
 */
function catalogueHint(catalogue: DiscoverRow | null): string {
  if (catalogue !== null) {
    return "This pool is recorded in the committed catalogue. The fields above are read from that record.";
  }
  return (
    "This pool is not in the committed catalogue. The identity above comes from live market data, " +
    "which describes the pool but does not establish its mechanism or program."
  );
}
