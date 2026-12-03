/**
 * The shipped configuration, parsed once for the browser.
 *
 * Parsed by `config/parse-config.ts`, the same validator the scripts use, so the
 * browser and the snapshot builder cannot disagree about what a legal config is.
 * It is bundled rather than fetched: it holds no secret, and a form that could not
 * render its own limits because a request failed would be worse than one whose
 * limits arrived with the bundle.
 *
 * It lives here rather than in the configurator because two screens now read it —
 * the form, for its clamps, and the pool list, for the venue-typical fee tier. A
 * second `parseConfig` call would be a second copy of every bound.
 */
import rawConfig from "../../../config/config.json";
import { parseConfig } from "../../../config/parse-config.js";
import type { AmbangConfig } from "../../../core/types/config.js";

export const APP_CONFIG: AmbangConfig = parseConfig(rawConfig);
