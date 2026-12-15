/**
 * Research: can a reader look at this pool at all?
 *
 * ## What this capability needs, and nothing more
 *
 * One market-data record. That is the whole input set. Research answers "what is this pool,
 * what is it worth, who is trading it" from live CoinGecko data, and **it consults no
 * committed evidence and no execution policy**. A deployment with no registry, no signed
 * manifest, no commitment minimum and no approved-provider list has a complete research
 * surface, and this module is where that is true by construction rather than by accident.
 *
 * ## Why a missing classification cannot block research
 *
 * `classification` is not a parameter here. It was, in the old model, because research was a
 * *residue* — the state a pool fell into when a run was refused. That made the strongest
 * security controls on execution into the explanation for a research screen, so a reader
 * asking "what is this pool" was told "the registry's freshness policy is not configured".
 * The two questions have nothing to do with each other. Research reads market data; if market
 * data is there, research is available.
 *
 * ## Why `provider-unavailable` is the only failure
 *
 * The provider answering with no record of the pool is `insufficient-data`: the pool is not
 * in CoinGecko's index, which is a fact about coverage. A quota, a rejected credential or an
 * outage is `provider-unavailable`: nothing about the pool was established, and retrying is
 * the remedy. Collapsing the two would tell a reader to retry a pool that does not exist, or
 * to give up on one that does.
 */
import { granted, verdict } from "./verdict-of.js";
import type { AssessmentInput, CapabilityVerdict } from "../types/capability.js";

export function assessResearch(input: AssessmentInput): CapabilityVerdict {
  if (input.market === "unavailable") {
    return verdict(
      "research",
      "provider-unavailable",
      "The market-data provider could not be reached, so nothing about this pool was read. " +
        "This is a moment to retry, not a finding about the pool.",
    );
  }

  if (input.market === "absent") {
    return verdict(
      "research",
      "insufficient-data",
      "CoinGecko answered and holds no record of this pool on Solana, so there is no market " +
        "data to research. That is a gap in the provider's coverage, not a verdict on the pool.",
    );
  }

  return granted(
    "research",
    "A live CoinGecko record was read, so this pool's price, liquidity, volume and trade " +
      "activity can be researched.",
    input.limitations,
  );
}
