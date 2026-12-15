/**
 * A refusal, as a thrown error.
 *
 * ## Why this is its own module
 *
 * It is thrown by `runSimulation` and by the data checks in `simulation-refusals.ts`, so
 * leaving it in the use case would make those checks import the module that imports them.
 * One small module is the cheapest way to break that cycle without merging unrelated code.
 *
 * ## Why a refusal is thrown rather than returned
 *
 * Every caller of `runSimulation` already handles a thrown error — a tampered snapshot throws
 * today, and the result page turns any throw into a sentence. Adding a second failure channel
 * would mean two error paths to keep in step, and one of them would eventually drift.
 */
export class SimulationRefused extends Error {
  readonly rule: string;

  constructor(rule: string, reason: string) {
    super(`${reason} (rule ${rule}).`);
    this.name = "SimulationRefused";
    this.rule = rule;
  }
}
