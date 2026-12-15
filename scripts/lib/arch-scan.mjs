/**
 * Filesystem scanning and source parsing for `check-arch.mjs`.
 *
 * Deliberately dependency-free: the architecture checker must keep working
 * after a `npm ci` on a machine with no cache, and adding a parser dependency
 * to the thing that guards the dependency rules would be self-defeating.
 * A regex over `import`/`export ... from` is enough because the repo controls
 * its own import style.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const SKIP_DIRS = new Set(["node_modules", "dist", "data", "coverage", ".git"]);

/** Recursively lists files under `root` whose name ends with `extension`. */
export function listFiles(root, extension, relativeTo = root) {
  const found = [];

  const walk = (dir) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".") && entry.name !== ".gitkeep") continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        walk(full);
        continue;
      }
      if (entry.isFile() && entry.name.endsWith(extension)) {
        found.push(path.relative(relativeTo, full).split(path.sep).join("/"));
      }
    }
  };

  walk(root);
  return found.sort();
}

export function readSource(root, relativePath) {
  return readFileSync(path.join(root, relativePath), "utf8");
}

/**
 * Counts the lines ESLint's `max-lines` counts: non-blank, non-comment.
 *
 * `skipBlankLines` and `skipComments` are both on in eslint.config.js, so a
 * checker that counted raw lines would disagree with the linter and send the
 * reader chasing a limit that is not the one being enforced.
 */
export function countCodeLines(source) {
  let inBlockComment = false;
  let count = 0;

  for (const rawLine of source.split("\n")) {
    let line = rawLine;

    if (inBlockComment) {
      const end = line.indexOf("*/");
      if (end === -1) continue;
      line = line.slice(end + 2);
      inBlockComment = false;
    }

    const open = line.indexOf("/*");
    if (open !== -1) {
      const close = line.indexOf("*/", open + 2);
      if (close === -1) {
        inBlockComment = true;
        line = line.slice(0, open);
      } else {
        line = line.slice(0, open) + line.slice(close + 2);
      }
    }

    const trimmed = line.trim();
    if (trimmed === "") continue;
    if (trimmed.startsWith("//")) continue;
    count += 1;
  }

  return count;
}

const IMPORT_RE = /(?:^|\n)\s*(?:import|export)\s[^;]*?from\s*["']([^"']+)["']/g;
const BARE_IMPORT_RE = /(?:^|\n)\s*import\s*["']([^"']+)["']/g;

/** Every module specifier a file pulls in, from `import` and re-`export`. */
export function extractImportSpecifiers(source) {
  const specifiers = new Set();
  for (const match of source.matchAll(IMPORT_RE)) specifiers.add(match[1]);
  for (const match of source.matchAll(BARE_IMPORT_RE)) specifiers.add(match[1]);
  return [...specifiers];
}

/**
 * `import`/`export ... from` statements, with the binding clause kept.
 *
 * Group 1 is the clause between the keyword and `from`, group 2 the specifier.
 */
const STATEMENT_RE = /(?:^|\n)\s*(?:import|export)\s+([^;]*?)\bfrom\s*["']([^"']+)["']/g;

/**
 * Module specifiers a file imports **for a value**, not only for a type.
 *
 * `extractImportSpecifiers` deliberately does not make this distinction, because
 * layer purity is about where code lives and a type import still names a layer.
 * The simulation-boundary rule is different: a type is erased before anything
 * runs, so `import type { Receipt }` cannot mint a receipt and must be allowed,
 * while `import { buildIssuanceReceipt }` must not.
 *
 * Three shapes count as type-only:
 *
 *   - `import type { X } from "m"`          — the whole statement
 *   - `import { type X } from "m"`          — every binding marked
 *   - `import { type X, type Y } from "m"`  — same, more than one
 *
 * A mixed clause (`import { type X, buildY }`) is a value import, because it does
 * pull the module in at run time. A bare `import "m"` is a value import: it runs
 * the module for its side effects.
 */
export function extractValueImportSpecifiers(source) {
  const specifiers = new Set();

  for (const match of source.matchAll(STATEMENT_RE)) {
    const clause = match[1].trim();
    if (!isTypeOnlyClause(clause)) specifiers.add(match[2]);
  }

  for (const match of source.matchAll(BARE_IMPORT_RE)) specifiers.add(match[1]);

  return [...specifiers];
}

/** Whether every binding in an import clause is a type. */
function isTypeOnlyClause(clause) {
  if (/^type\b/.test(clause)) return true;

  const braced = clause.match(/\{([\s\S]*)\}/);
  if (braced === null) return false;

  const bindings = braced[1]
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");

  if (bindings.length === 0) return false;

  // Anything outside the braces — a default or namespace binding — is a value.
  const outside = clause.replace(/\{[\s\S]*\}/, "").replace(/,/g, "").trim();
  if (outside !== "") return false;

  return bindings.every((entry) => /^type\s/.test(entry));
}
