/**
 * The no-bypass policy: what a production tree is allowed to contain.
 *
 * ## Why the policy is separate from the parser
 *
 * `source-scan.mjs` answers factual questions — which names in this file resolve to the
 * engine, which calls check a gate. This module decides what to *do* about the answers.
 * Keeping them apart is what lets the negative controls in
 * `tests/integration/stage-c-scan-controls.test.ts` run the parser over synthetic
 * sources and assert the policy rejects them, without needing a second copy of either.
 *
 * ## Why the allowlist is a list of reasons
 *
 * A bare list of exempt files would be a place to hide a bypass. Each entry names why
 * that file reaches the engine without a gate, and the reason is *checkable*: the engine
 * module defines the function, and the two verifiers replay a receipt that already
 * carries an authorization. Every other site must be gated.
 */
import {
  ENGINE_EXPORT,
  ENGINE_MODULE,
  GATE_PRODUCERS,
  ISSUANCE_EXPORT,
  ISSUANCE_MODULE,
  engineCallSites,
  exportNamesOf,
  gateEvidence,
  issuanceCallSites,
  moduleFacts,
  reexportsOf,
} from "./source-scan.mjs";

/** Files that may reach the engine ungated, and why. */
export const UNGATED_ALLOWLIST = [
  {
    file: "core/engine/simulate.ts",
    why: "The engine itself. It is the function every other site calls.",
  },
  {
    file: "application/verify-result.ts",
    why:
      "Replays a receipt that already carries an authorization. Historical verification " +
      "is a different question from issuance and must not require a fresh classification.",
  },
  {
    file: "application/live-estimate.ts",
    why:
      "Replays a live market record the sizing screen already read. There is no snapshot to " +
      "hash and no registry entry to classify, so no authorization exists to check, and the " +
      "outcome has no receipt field. The screen states the difference from a receipted run.",
  },
  {
    file: "scripts/verify.mjs",
    why:
      "The offline CLI, which verifies a committed receipt. It mints nothing and its input " +
      "is a receipt file, not a pool.",
  },
];

/**
 * The only modules allowed to mint a receipt, named rather than discovered.
 *
 * ## Why this list shrank from two entries to one
 *
 * The Judge Lab's `check-hash.ts` used to be the **second issuer**: it called
 * `buildIssuanceReceipt` in the browser after a `requireRun`, which made it gated
 * but still browser-side. WS-1 moved issuance behind the trusted boundary, so that
 * row now asks `/api/simulation/run` for a receipt instead of minting one.
 *
 * The list is therefore exactly one entry, and that is the point: receipt minting
 * happens in one place, on the server, inside the process that computed the
 * authorization. `scripts/check-arch.mjs` independently forbids `app/` from
 * importing the builder at all, so this list and that fence now agree.
 */
export const ISSUANCE_SITES = ["application/run-simulation.ts"];

/**
 * Analyses a whole production tree.
 *
 * Returns findings rather than throwing, so a test can report *every* problem in one
 * run instead of stopping at the first — a repair that has to be repeated once per
 * violation is a repair that gets abandoned half-done.
 */
export function scanTree(inputs) {
  const factsList = inputs.map((input) => moduleFacts(input.source, input.file));
  const engineNames = exportNamesOf(factsList, ENGINE_MODULE, ENGINE_EXPORT);
  const issuanceNames = exportNamesOf(factsList, ISSUANCE_MODULE, ISSUANCE_EXPORT);

  return {
    files: factsList.map((facts) => facts.from),
    engineCallers: engineCallerReport(factsList, engineNames),
    issuanceSites: issuanceSiteReport(factsList, issuanceNames),
    builderReexports: reexportReport(factsList, issuanceNames),
  };
}

/** Every file that reaches the engine, with whether its gate is real. */
function engineCallerReport(factsList, names) {
  const report = [];

  for (const facts of factsList) {
    const calls = engineCallSites(facts, names);
    if (calls.length === 0) continue;

    const gate = gateEvidence(facts, factsList);
    report.push({
      file: facts.from,
      calls,
      checks: gate.checks,
      discarded: gate.discarded,
      gated: gate.checks.length > 0 && gate.discarded.length === 0,
    });
  }

  return report;
}

/** Every file that mints a receipt, with whether it is one of the two named sites. */
function issuanceSiteReport(factsList, names) {
  const report = [];

  for (const facts of factsList) {
    const calls = issuanceCallSites(facts, names);
    if (calls.length === 0) continue;

    const gate = gateEvidence(facts, factsList);
    report.push({
      file: facts.from,
      calls,
      checks: gate.checks,
      gated: gate.checks.length > 0,
    });
  }

  return report;
}

/** Every file that re-exports the builder, which would hide a mint site. */
function reexportReport(factsList, names) {
  const report = [];

  for (const facts of factsList) {
    const found = reexportsOf(facts, names);
    if (found.length > 0) report.push({ file: facts.from, names: found });
  }

  return report;
}

/**
 * The violations in a scanned tree, as sentences.
 *
 * Each one names the file and the rule, because a failure a reader cannot act on is a
 * failure that gets suppressed rather than fixed.
 */
export function violationsOf(scan) {
  const allowlist = new Map(UNGATED_ALLOWLIST.map((entry) => [entry.file, entry.why]));
  const namedSites = new Set(ISSUANCE_SITES);
  const found = [];

  for (const caller of scan.engineCallers) {
    if (allowlist.has(caller.file) || caller.gated) continue;
    found.push(ungatedSentence(caller));
  }
  for (const site of scan.issuanceSites) {
    if (!namedSites.has(site.file)) {
      found.push(`${site.file} mints a receipt but is not one of the two named issuance sites.`);
    }
    if (!site.gated) found.push(`${site.file} mints a receipt with no gate check.`);
  }
  for (const entry of scan.builderReexports) {
    const names = entry.names.map((name) => name.name).join(", ");
    found.push(`${entry.file} re-exports the receipt builder as ${names}.`);
  }

  return found;
}

/** One sentence for an ungated engine caller, naming the discarded gate if there is one. */
function ungatedSentence(caller) {
  const discarded = caller.discarded.map((call) => `${call.name} at line ${call.line}`).join(", ");
  if (discarded === "") return `${caller.file} calls the engine with no gate check.`;

  return `${caller.file} computes a gate but discards it (${discarded}), so it gates nothing.`;
}

/**
 * The allowlist entries that have gone stale.
 *
 * A stale exemption is a hole waiting to be reused: the file may have stopped calling
 * the engine, and a later edit could add a call and inherit the exemption silently.
 *
 * The engine module itself is exempt from this check by construction: it *defines*
 * `simulate`, so its call is recursive and there is no import for the scan to resolve.
 * That is a fact about the definition, not a claim about the file.
 */
export function staleAllowlistEntries(scan) {
  const callers = new Map(scan.engineCallers.map((caller) => [caller.file, caller]));

  return UNGATED_ALLOWLIST.filter((entry) => {
    if (entry.file === DEFINITION_MODULE) return entry.why.length <= 20;
    const caller = callers.get(entry.file);
    if (caller === undefined) return true;

    return caller.calls.length === 0 || entry.why.length <= 20;
  }).map((entry) => entry.file);
}

/** The module that defines the engine, exempt from the stale-caller check. */
const DEFINITION_MODULE = `${ENGINE_MODULE}.ts`;

/** The gate producers a caller may use, exported so a control can assert the list. */
export const GATE_PRODUCER_NAMES = GATE_PRODUCERS;
