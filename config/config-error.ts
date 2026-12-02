/**
 * One error type for every configuration problem.
 *
 * Callers need to distinguish "the config file is wrong" from "the code is
 * wrong". A single exported class does that without a taxonomy nobody asked for.
 */
export class ConfigError extends Error {
  constructor(detail: string) {
    super(`config/config.json is invalid: ${detail}`);
    this.name = "ConfigError";
  }
}
