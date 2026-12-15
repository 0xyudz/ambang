/**
 * Pool Risk Passport View — unified research experience for a single pool.
 *
 * ## Why the live-only banner exists
 *
 * A live-only pool has a market record but no committed snapshot. That is enough to show an
 * identity and a price, and nothing like enough to state a mechanism, a program identity, or
 * an authorization. The banner is the difference between a passport that is incomplete and a
 * passport that looks complete because the empty sections are not labelled.
 *
 * ## Why this component only renders "ready" state
 *
 * "Not found" and "loading" are states the page chooses before calling here. This component
 * receives only the finished data and renders it. That split means the view is testable
 * without a network stub, and the state machine is testable as a pure function.
 */
import { PassportCoverageSection } from "./PassportCoverageSection.js";
import { PassportIdentitySection } from "./PassportIdentitySection.js";
import { PassportLimitationsSection } from "./PassportLimitationsSection.js";
import { PassportRiskSection } from "./PassportRiskSection.js";
import { ResearchBack, ResearchModuleShell } from "./ResearchShell.js";
import type { PoolPassportData } from "./usePoolPassportData.js";

export function PoolPassportView({ data }: { readonly data: PoolPassportData }) {
  if (data.status === "not-found") {
    return <PassportNotFound poolAddress={data.poolAddress} marketError={data.error} />;
  }

  const liveOnly = data.catalogue === null;

  return (
    <ResearchModuleShell
      module="Pool Risk Passport"
      title={data.poolName}
      lede={passportLede(data)}
    >
      {liveOnly && <LiveOnlyBanner />}

      <div className="passport-content">
        <PassportIdentitySection
          catalogue={data.catalogue}
          poolAddress={data.poolAddress}
          dex={data.dex}
          pair={data.pair}
        />

        <PassportCoverageSection
          catalogue={data.catalogue}
          market={data.market}
          marketError={data.error}
        />

        <PassportRiskSection catalogue={data.catalogue} />

        <PassportLimitationsSection catalogue={data.catalogue} market={data.market} />
      </div>

      <ResearchBack />
    </ResearchModuleShell>
  );
}

/**
 * What the page is about, in one sentence under the title.
 *
 * ## Why the title is the pool's own name and not the module's
 *
 * The module name is already the crumb's last segment, so a title repeating it spent the
 * largest type on the page saying what the reader had just clicked. The name is the thing
 * they came to check: for a committed pool it is the pair the catalogue recorded, and for a
 * live-only pool it is whatever the market service calls it. The pair and the network are
 * then stated beneath it, because a name is not an identifier and two pools can share one.
 */
function passportLede(data: PoolPassportData): string {
  const network = data.network === "solana" ? "Solana" : data.network;
  if (data.pair === data.poolName) {
    return `${network} · not recorded in the committed catalogue under a pair name.`;
  }
  return `${data.pair} on ${network}.`;
}

/**
 * The state when neither the catalogue nor the bridge could describe the pool.
 *
 * ## Why the market error is quoted
 *
 * `status: "not-found"` covers two different situations, and until Phase 10.9.8 this
 * component rendered one sentence for both:
 *
 *   - the bridge answered, and had no record for this address — a real finding about the
 *     pool: it is not in the committed catalogue and the market source does not list it
 *   - the bridge **did not answer** — a finding about this deployment, not the pool
 *
 * Both read "live market data did not return a record", which tells a reader the source was
 * consulted and had nothing. When the request failed, that is false: the source was never
 * successfully read, so nothing is known about the pool either way. `data.error` carries the
 * client's own sentence for the failure, and quoting it is the difference between "this pool
 * is not listed" and "this screen could not ask".
 */
function PassportNotFound({
  poolAddress,
  marketError,
}: {
  readonly poolAddress: string;
  readonly marketError: string | null;
}) {
  return (
    <ResearchModuleShell
      module="Pool Risk Passport"
      title="This Pool Could Not Be Described"
      lede={`The address ${poolAddress === "" ? "(unnamed)" : poolAddress} is not in the committed catalogue${
        marketError === null
          ? ", and live market data returned no record for it."
          : ", and the live market source could not be read."
      }`}
    >
      {marketError !== null && (
        <p className="ui-hint">
          The market service reported: {marketError} This is a fact about this deployment, not
          about the pool: the address was never successfully looked up, so nothing is known about
          it either way.
        </p>
      )}

      <ResearchBack />
    </ResearchModuleShell>
  );
}

/** The banner that appears when a pool exists only in live market data. */
function LiveOnlyBanner() {
  return (
    <p className="ui-empty" role="status">
      <strong>Limited passport — live market data only.</strong> This pool is not in the committed
      catalogue, so no mechanism, program identity, scan, or simulation authorization has been
      recorded for it. The identity below comes from live market data and is shown as an
      observation, not as evidence about the pool's mechanism.
    </p>
  );
}
