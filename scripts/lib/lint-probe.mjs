/**
 * Lints an in-memory snippet and returns the error-level rule ids it tripped.
 *
 * Uses the ESLint Node API rather than spawning the CLI. Spawning cost about 5
 * seconds per call here, which made the full guard suite take 90 seconds and
 * discouraged running it. In-process it is under 5 seconds total.
 *
 * `filePath` is what makes layer-specific config blocks apply: ESLint matches
 * `core/**` rules against it exactly as it would for a real file.
 */
import { ESLint } from "eslint";

let engine = null;

function getEngine() {
  if (engine === null) {
    engine = new ESLint({ cwd: process.cwd() });
  }
  return engine;
}

/**
 * @param {string} filename repo-relative path used to pick the config block
 * @param {string} code     source to lint
 * @returns {Promise<{ ruleIds: string[], isClean: boolean, messages: string[] }>}
 */
export async function lintSnippet(filename, code) {
  let results;
  try {
    results = await getEngine().lintText(code, { filePath: filename });
  } catch (error) {
    // A broken config throws here, for example a rule name that does not exist.
    // That is a guard failure, not a crash: the fence is unverifiable.
    throw new ConfigError(error instanceof Error ? error.message : String(error));
  }

  const ruleIds = new Set();
  const messages = [];

  for (const result of results) {
    for (const message of result.messages) {
      // Severity 2 is "error". A rule downgraded to "warn" must not count as a
      // held guard: warnings do not fail `npm run lint`, so the fence is gone
      // even though the rule still reports something.
      if (message.severity !== 2) continue;
      if (message.ruleId) ruleIds.add(message.ruleId);
      messages.push(`${message.ruleId ?? "fatal"}: ${message.message}`);
    }
  }

  return { ruleIds: [...ruleIds].sort(), isClean: ruleIds.size === 0, messages };
}

export class ConfigError extends Error {
  constructor(detail) {
    super(`eslint.config.js could not be loaded: ${detail}`);
    this.name = "ConfigError";
  }
}
