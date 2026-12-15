/**
 * Pool Risk Passport Page — route entry point for research passport investigation.
 *
 * ## Why a missing pool is its own state
 *
 * `#/research-passport` with nothing after it names no pool. The parser carries that as
 * `null` rather than bouncing to Research, so this page can say which link was incomplete
 * and offer the way back. A blank screen or a silent redirect would both hide the mistake.
 *
 * ## Why the page decides between states and the view renders them
 *
 * A page that both loads and renders cannot be read without a network stub, and the claim
 * that needs pinning — "a link naming no pool says so instead of redirecting" — is worth
 * testing as a value. So this file answers "which state", and `PoolPassportView` answers
 * "what does that state say".
 */
import { Loading } from "../../components/Loading.js";
import { useDiscover } from "../discover/useDiscover.js";
import { PoolPassportView } from "./PoolPassportView.js";
import { PassportRouteMessage } from "./PassportRouteMessage.js";
import { usePoolPassportData } from "./usePoolPassportData.js";

export function PoolRiskPassportPage({ pool }: { readonly pool: string | null }) {
  const { status: catalogueStatus, rows } = useDiscover();
  const passportData = usePoolPassportData(pool, rows);

  const state = pageStateOf(pool, catalogueStatus, passportData.status);

  if (state === "no-pool") {
    return (
      <PassportRouteMessage
        title="This Link Names No Pool"
        lede="A Pool Risk Passport is about one pool, and this address named none. Choose a pool on the Research page and open its passport from there."
      />
    );
  }

  if (state === "loading") return <Loading>Loading pool data…</Loading>;

  if (state === "error") {
    return (
      <PassportRouteMessage
        title="Could Not Load Pool Data"
        lede="The committed catalogue could not be loaded, so no pool can be described."
      />
    );
  }

  return <PoolPassportView data={passportData} />;
}

/**
 * Which state the page is in, in the order a reader would encounter them.
 *
 * `no-pool` is checked first because it is a fact about the link rather than about the
 * data: a link that names no pool is incomplete whether or not the catalogue loaded.
 */
function pageStateOf(
  pool: string | null,
  catalogueStatus: "idle" | "loading" | "ready" | "empty" | "error",
  passportStatus: "loading" | "not-found" | "ready",
): "no-pool" | "loading" | "error" | "ready" {
  if (pool === null) return "no-pool";
  if (catalogueStatus === "loading" || catalogueStatus === "idle") return "loading";
  if (passportStatus === "loading") return "loading";
  if (catalogueStatus === "error") return "error";

  // Not-found is rendered by the view, which words it for the reader.
  return "ready";
}
