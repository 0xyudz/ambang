/**
 * Finds class names that TSX applies and no stylesheet defines.
 *
 * ## Why this audit exists
 *
 * Phase 10.5 measured two visible defects that are the same defect wearing two
 * costumes: `.discover-list` (a search result rendered as a disc-bulleted list
 * with a 40px indent) and `.research-verdict` (five comparability verdicts
 * rendered identically, because the modifier classes had no rules). In both
 * cases the component was written correctly and the stylesheet simply never
 * caught up, so nothing failed: TypeScript is happy, ESLint is happy, the page
 * renders, and the class is a no-op.
 *
 * A class name that no stylesheet defines is *silent*. It cannot be caught by
 * the type checker, and it is invisible in review because the JSX reads as if
 * the styling exists. The only reliable way to catch it is to compare the two
 * vocabularies mechanically, which is what this module does.
 *
 * ## Why the CSS side reads selectors, not the whole file
 *
 * A naive `grep` for `.discover-list` across the stylesheets would also match a
 * comment, and a naive scan of every `.token` in the file would match the
 * `.5rem` in `margin: .5rem` and every decimal in a `color-mix`. So the CSS
 * side walks the text and only reads the *prelude* of a rule — the part before
 * `{` that is not an at-rule — which is the only place a class selector can
 * live. Comments are blanked first, preserving newlines so line numbers in a
 * diagnostic stay true.
 *
 * ## Why the TSX side distinguishes "enumerable" from "dynamic"
 *
 * `className="a b"` is fully knowable. `className={TONE[state]}` is not: the
 * class is chosen at runtime from a table, and no static tool can say which
 * string comes out. Reporting the second as a missing class would be a false
 * alarm, and a checker that cries wolf is a checker people learn to ignore.
 * So dynamic expressions are *reported separately* as unverifiable rather than
 * counted as failures. The distinction is: if the expression contains at least
 * one string literal, every class it can produce is enumerable from the source;
 * if it contains none, it is unverifiable and the audit says so.
 *
 * This is deliberately a heuristic, not a parser. It is documented as one in
 * `docs/PHASE_10_6_1_TIER_0_REPORT.md`, along with the shapes it can miss.
 */
import path from "node:path";

import { listFiles, readSource } from "./arch-scan.mjs";

/** A class token as it may legitimately appear in a `className` value. */
const CLASS_TOKEN_RE = /^[A-Za-z_-][A-Za-z0-9_-]*$/;

/** Blanks block comments but keeps every newline, so line numbers stay true. */
export function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, " "));
}

/** Returns the index just past the closing quote of the string starting at `start`. */
function skipString(text, start) {
  const quote = text[start];
  let i = start + 1;
  while (i < text.length) {
    if (text[i] === "\\") {
      i += 2;
      continue;
    }
    if (text[i] === quote) return i + 1;
    i += 1;
  }
  return text.length;
}

/** Every class name appearing in selector position across a stylesheet. */
export function cssClassNames(css) {
  const names = new Set();
  const text = stripCssComments(css);
  const stack = [];
  let prelude = "";
  let i = 0;

  while (i < text.length) {
    const ch = text[i];

    if (ch === '"' || ch === "'") {
      i = skipString(text, i);
      continue;
    }

    if (ch === "{") {
      const isAtRule = prelude.trim().startsWith("@");
      if (!isAtRule) addSelectorClasses(prelude, names);
      stack.push(isAtRule ? "at-rule" : "rule");
      prelude = "";
      i += 1;
      continue;
    }

    if (ch === "}") {
      stack.pop();
      prelude = "";
      i += 1;
      continue;
    }

    // A `;` ends either an at-statement (`@import`) or a declaration. Both mean
    // the accumulated text was not a selector, so it is dropped.
    if (ch === ";") {
      prelude = "";
      i += 1;
      continue;
    }

    // Text before a `{` is either a selector or an at-rule prelude, at any
    // depth: CSS nesting lets a rule sit inside a rule. Declarations cannot
    // contain `{`, and a `;` already cleared the buffer, so accumulating
    // unconditionally is safe and is what makes nesting work.
    prelude += ch;
    i += 1;
  }

  return names;
}

function addSelectorClasses(selectorText, names) {
  for (const match of selectorText.matchAll(/\.(-?[A-Za-z_][A-Za-z0-9_-]*)/g)) {
    names.add(match[1]);
  }
}

/** Line number (1-based) of a character offset. */
function lineAt(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i += 1) {
    if (text[i] === "\n") line += 1;
  }
  return line;
}

function tokensOf(raw) {
  return raw
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token !== "" && CLASS_TOKEN_RE.test(token));
}

/**
 * Every string literal in an expression that is used as a *value*.
 *
 * Comparison operands are excluded: in `kind === "missing" ? "a" : "b"` the
 * word `missing` is a thing being compared, not a class being applied, and
 * reporting it as an unstyled class is a false alarm.
 */
function stringLiteralsIn(expression) {
  const found = [];
  const VALUE_LITERAL_RE = /"([^"]*)"|'([^']*)'/g;

  for (const match of expression.matchAll(VALUE_LITERAL_RE)) {
    const before = expression.slice(0, match.index).trimEnd();
    const after = expression.slice(match.index + match[0].length).trimStart();
    if (/(===|!==|==|!=|[<>])$/.test(before)) continue;
    if (/^(===|!==|==|!=)/.test(after)) continue;
    found.push(match[1] ?? match[2] ?? "");
  }

  return found;
}

/**
 * Splits a template literal body into alternating text and expression segments.
 *
 * The segmentation is what makes partial class names detectable. In
 * `` `pool-card pool-card--${state}` `` the text segment ends with a token
 * (`pool-card--`) that is only half a class name, and the real class is
 * whatever the expression produces. Treating `pool-card--` as a class would
 * report a defect that does not exist, so adjacency is preserved rather than
 * flattened into one string.
 */
function splitTemplate(raw) {
  const segments = [];
  let text = "";
  let i = 0;

  while (i < raw.length) {
    if (raw[i] === "$" && raw[i + 1] === "{") {
      if (text !== "") segments.push({ kind: "text", value: text });
      const end = matchBrace(raw, i + 1);
      segments.push({ kind: "expr", value: raw.slice(i + 2, end) });
      text = "";
      i = end + 1;
      continue;
    }
    text += raw[i];
    i += 1;
  }

  if (text !== "") segments.push({ kind: "text", value: text });
  return segments;
}

/** The complete class tokens in one text segment, given its neighbours. */
function completeTokens(segments, index) {
  const segment = segments[index];
  const tokens = tokensOf(segment.value);
  const joinedBefore = segments[index - 1]?.kind === "expr";
  const joinedAfter = segments[index + 1]?.kind === "expr";

  // A token touching an interpolation on either side is a fragment.
  if (joinedBefore && tokens.length > 0) tokens.shift();
  if (joinedAfter && tokens.length > 0) tokens.pop();
  return tokens;
}

/** Index of the `}` matching the `{` at `open`, respecting nesting and strings. */
function matchBrace(text, open) {
  let depth = 0;
  let i = open;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      i = skipString(text, i);
      continue;
    }
    if (ch === "{") depth += 1;
    if (ch === "}") {
      depth -= 1;
      if (depth === 0) return i;
    }
    i += 1;
  }
  return text.length - 1;
}

const CLASS_ATTR_DQ = /className\s*=\s*"([^"]*)"/g;
const CLASS_ATTR_SQ = /className\s*=\s*'([^']*)'/g;
const CLASS_ATTR_TEMPLATE = /className\s*=\s*\{\s*`([^`]*)`\s*\}/g;
const CLASS_ATTR_EXPR = /className\s*=\s*\{([^{}]*)\}/g;

/**
 * Every class name a TSX file applies, plus the className expressions that
 * cannot be resolved statically.
 *
 * @returns {{ literal: Map<string, number[]>, dynamic: { line: number, expression: string }[] }}
 *   `literal` maps a class name to the line numbers that apply it.
 */
export function tsxClassUsage(source) {
  const literal = new Map();
  const dynamic = [];

  const record = (raw, index) => {
    const line = lineAt(source, index);
    for (const token of tokensOf(raw)) {
      const lines = literal.get(token);
      if (lines === undefined) literal.set(token, [line]);
      else if (!lines.includes(line)) lines.push(line);
    }
  };

  for (const match of source.matchAll(CLASS_ATTR_DQ)) record(match[1], match.index);
  for (const match of source.matchAll(CLASS_ATTR_SQ)) record(match[1], match.index);

  // Template literals are handled first and their spans recorded, so the
  // expression pass below does not read the same attribute a second time.
  const templateSpans = [];

  for (const match of source.matchAll(CLASS_ATTR_TEMPLATE)) {
    templateSpans.push([match.index, match.index + match[0].length]);
    const segments = splitTemplate(match[1]);
    const line = lineAt(source, match.index);

    for (let i = 0; i < segments.length; i += 1) {
      if (segments[i].kind === "text") {
        record(completeTokens(segments, i).join(" "), match.index);
        continue;
      }
      // Every literal the expression can produce is a class it can apply.
      record(stringLiteralsIn(segments[i].value).join(" "), match.index);
    }

    // A substitution that resolves through a runtime table yields a class no
    // static tool can name. Its static half was still checked above.
    const unresolved = segments
      .filter((segment) => segment.kind === "expr")
      .filter((segment) => stringLiteralsIn(segment.value).length === 0);
    if (unresolved.length > 0) {
      dynamic.push({
        line,
        expression: "`" + match[1].replace(/\s+/g, " ").trim() + "`",
      });
    }
  }

  for (const match of source.matchAll(CLASS_ATTR_EXPR)) {
    if (templateSpans.some(([from, to]) => match.index >= from && match.index < to)) continue;

    const expression = match[1];
    const literals = stringLiteralsIn(expression);
    if (literals.length === 0) {
      dynamic.push({ line: lineAt(source, match.index), expression: expression.trim() });
      continue;
    }
    record(literals.join(" "), match.index);
  }

  return { literal, dynamic };
}

/** Every class name defined by any stylesheet in the project. */
export function projectClassNames(root, stylesheetFiles) {
  const names = new Set();
  for (const file of stylesheetFiles) {
    for (const name of cssClassNames(readSource(root, file))) names.add(name);
  }
  return names;
}

/**
 * The audit itself.
 *
 * Returns both the failures and the excused entries, because an allowlist that
 * silently swallowed a finding would be indistinguishable from a clean scan.
 */
export function auditClasses({ root, allowlist = [] }) {
  const stylesheetFiles = listFiles(path.join(root, "app", "src", "styles"), ".css", root);
  const tsxFiles = listFiles(path.join(root, "app", "src"), ".tsx", root);

  const defined = projectClassNames(root, stylesheetFiles);
  const used = new Map();
  const dynamic = [];

  for (const file of tsxFiles) {
    const { literal, dynamic: fileDynamic } = tsxClassUsage(readSource(root, file));
    for (const [name, lines] of literal) {
      const entry = used.get(name);
      if (entry === undefined) used.set(name, [{ file, lines }]);
      else entry.push({ file, lines });
    }
    for (const item of fileDynamic) dynamic.push({ file, ...item });
  }

  const excused = new Map(allowlist.map((entry) => [entry.className, entry]));

  const missing = [];
  const allowlisted = [];

  for (const [className, sites] of used) {
    if (defined.has(className)) continue;
    const excuse = excused.get(className);
    if (excuse === undefined) missing.push({ className, sites });
    else allowlisted.push({ className, sites, reason: excuse.reason, owner: excuse.owner });
  }

  /**
   * Allowlist entries that are no longer doing any work.
   *
   * Two shapes, and the second one is the dangerous one. An entry for a class
   * nothing applies is merely stale. An entry for a class that *does* have a
   * CSS rule is worse than stale: it is a written-down claim that the class is
   * unstyled, which is false, and it would silently hide a real missing rule if
   * the rule were later deleted. Both are reported so the list cannot rot in
   * either direction.
   */
  const unusedExcuses = [];
  const obsoleteExcuses = [];

  for (const entry of allowlist) {
    if (!used.has(entry.className)) unusedExcuses.push(entry.className);
    else if (defined.has(entry.className)) obsoleteExcuses.push(entry.className);
  }

  return {
    stylesheetFiles,
    tsxFiles,
    definedClassCount: defined.size,
    usedClassCount: used.size,
    missing,
    allowlisted,
    unusedExcuses,
    obsoleteExcuses,
    dynamic,
  };
}
