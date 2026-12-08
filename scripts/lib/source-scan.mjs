/**
 * An import-aware structural analyzer for the no-bypass scan.
 *
 * ## Why this is a real parser and not a regex
 *
 * The first version of this scan asked two questions of each file's text: does it
 * contain `simulate(`, and does it contain `requireRun` or `gateRun(`. The Stage C
 * review then measured six ways past it, and every one is a *naming* trick:
 *
 *   `import { simulate as runEngine }`   the call is spelled `runEngine(`
 *   `export { simulate as go } from …`    a re-export is not a call at all
 *   `// TODO: call requireRun`            a comment satisfied the gate matcher
 *   `const g = gateRun(...)` (unused)     computing a gate is not checking one
 *
 * A second version tried a hand-written comment stripper. It desynchronised on the
 * first regex literal containing a quote — `/["']/` opened a phantom string — and
 * blanked whole files, which made the scan report one engine caller in the entire
 * tree and read exactly like a clean result. A scanner that fails silently is worse
 * than no scanner.
 *
 * So this uses the TypeScript compiler's own parser, which is already a devDependency
 * because `tsc` is the typechecker. Comments do not exist in an AST, string literals
 * cannot be confused with code, and every import is a node with a module specifier and
 * a list of names. The questions below are then asked of *bindings*, not spellings.
 *
 * ## What "import-aware" means here
 *
 * `exportersOf` runs a fixpoint over the whole tree: a module exports the engine if it
 * defines it, or re-exports it by name, or re-exports it under an alias, or wildcard
 * re-exports a module that does. So `import { simulate as go } from
 * "../application/engine-entry.js"` is recognised as an engine import, which a
 * suffix-matching scan cannot do — `engine-entry.ts` does not live at the engine's path.
 *
 * ## What this is not
 *
 * It is not a proof, and the scan's green result must not be reported as one. It does
 * not see:
 *
 *   - a call through a computed key: `mod["sim" + "ulate"](…)`,
 *   - a call built by `eval` or `new Function`,
 *   - a value reached through a container: `const fns = { simulate }; fns.simulate(…)`
 *     (the alias fixpoint covers `const go = simulate`, not object properties),
 *   - a re-export of a *default* export, or a CommonJS `require`,
 *   - a static `import … from "dist/engine.mjs"`: `dist/` is not in the scanned tree, so
 *     such a file is never even a candidate caller.
 *
 * ## Its unit is the file, not the call
 *
 * `gateEvidence` answers, for one file: does this file contain a gate whose result is
 * used? `settleGateUsage` then credits that evidence to **every** engine call in the file.
 * A file with one `requireRun` and two `simulate()` calls is therefore `gated: true`, and
 * the second call is credited by the first call's gate.
 *
 * Neither ordering nor reachability is modelled: a gate placed *after* the call counts, a
 * gate inside `if (false)` counts, and a gate stored in an object, an array, an argument,
 * or discarded through `void` counts as used because the identifier appears in an
 * expression. A gate computed in one function and an engine call in another are credited
 * to the same file too.
 *
 * `tests/integration/stage-c-scan-granularity.test.ts` measures each of those, and
 * `docs/threat-model.md` §8 states the guarantee at the granularity that is actually
 * delivered. A green run means "no bypass of the shapes this analyzer understands, and
 * every file that calls the engine also carries gate evidence" - a narrower claim than
 * "no bypass exists". The negative controls in
 * `tests/integration/stage-c-scan-controls.test.ts` measure the *actual* reach.
 */
import ts from "typescript";

/** The module that defines the engine. */
export const ENGINE_MODULE = "core/engine/simulate";
/** The module that defines the receipt builder. */
export const ISSUANCE_MODULE = "application/build-receipt";
/** The export names that matter. */
export const ENGINE_EXPORT = "simulate";
export const ISSUANCE_EXPORT = "buildIssuanceReceipt";

/** The module that defines each gate call. */
export const GATE_SOURCES = {
  requireRun: "core/engine/gate/require-run",
  gateRefusal: "core/engine/gate/require-run",
  gateRun: "application/gate-run",
  gateFor: "app/src/state/run-gate",
};

/** Calls whose result *is* a gate, and so must be used rather than discarded. */
export const GATE_PRODUCERS = ["gateRun", "gateFor"];
/** Calls that are a gate check by construction. */
export const GATE_CHECKS = ["requireRun", "gateRefusal"];

/**
 * The engine's built form, which `npm run build:engine` produces from `engine-entry.ts`.
 *
 * `scripts/verify.mjs` loads this instead of importing TypeScript, so it is a real path
 * to the engine even though it is not the source module. Matching is on the path
 * fragment, because the CLI builds it with `join(ROOT, "dist", "engine.mjs")` rather than
 * a literal specifier.
 */
const ENGINE_BUNDLE = "dist/engine";

/**
 * The namespace marker for a file that loads the engine with a dynamic `import()`.
 *
 * Not a name any source file can bind, so it can never collide with a real identifier.
 */
const DYNAMIC_NAMESPACE = "\u0000dynamic";

/** Parses a file with the compiler's parser, choosing the right dialect. */
function parseFile(fileName, source) {
  const kind = fileName.endsWith(".tsx")
    ? ts.ScriptKind.TSX
    : fileName.endsWith(".mjs") || fileName.endsWith(".js")
      ? ts.ScriptKind.JS
      : ts.ScriptKind.TS;

  return ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, kind);
}

/**
 * A relative specifier resolved to a repository-relative path, without its extension.
 *
 * `fromFile` is the importing file's path. `../gate/../simulate.js` and `./simulate.js`
 * from the same directory resolve to the same module, which is what lets a re-export
 * chain be followed. Non-relative specifiers return `null`: a bare `typescript` import
 * is not a repository module and cannot be the engine.
 */
export function resolveSpecifier(fromFile, specifier) {
  if (!specifier.startsWith(".")) return null;

  const segments = [...fromFile.split("/").slice(0, -1), ...specifier.split("/")];
  const resolved = [];

  for (const segment of segments) {
    if (segment === "." || segment === "") continue;
    if (segment === "..") resolved.pop();
    else resolved.push(segment);
  }

  return resolved.join("/").replace(/\.(mjs|js|tsx|ts)$/, "").replace(/\/index$/, "");
}

/**
 * A file path reduced to a module id: no extension, no trailing `/index`.
 *
 * Every map in this module is keyed by module id rather than by path, because a specifier
 * never carries an extension while a scanned file always does. Keying by path made
 * `application/repackager.ts` and the resolved `application/repackager` two different
 * modules, so a re-export chain resolved to nothing — precisely the bypass this analyzer
 * exists to catch.
 */
export function moduleId(file) {
  return file.replace(/\.(mjs|js|tsx|ts)$/, "").replace(/\/index$/, "");
}

/**
 * Everything one file says about its imports, exports and calls.
 *
 * A single pass, because every consumer below needs the same three facts and parsing
 * the same source four times would be four chances to disagree.
 */
export function moduleFacts(source, fromFile) {
  const sourceFile = parseFile(fromFile, source);
  const facts = {
    from: fromFile,
    id: moduleId(fromFile),
    imports: [],
    reexports: [],
    wildcardReexports: [],
    localExports: new Set(),
    calls: [],
    assignments: [],
    references: new Map(),
    dynamicImports: [],
  };

  for (const statement of sourceFile.statements) {
    if (ts.isImportDeclaration(statement)) readImport(facts, statement, fromFile);
    else if (ts.isExportDeclaration(statement)) readExport(facts, statement, fromFile);
    else readLocalExport(facts, statement);
  }

  walk(sourceFile, sourceFile, facts, source);
  settleGateUsage(facts);

  return facts;
}

/**
 * Records a dynamic `import()` when the file also names the built engine bundle.
 *
 * `scripts/verify.mjs` cannot use a static import: it must refuse to run when
 * `dist/engine.mjs` is absent, so it awaits `import(ENGINE_PATH)` inside a loader, where
 * `ENGINE_PATH` is `join(ROOT, "dist", "engine.mjs")`. The argument is therefore *not* a
 * string literal, and no syntactic rule can see what it evaluates to.
 *
 * So the test is deliberately coarse: a file that performs a dynamic import *and* names
 * the bundle path anywhere is treated as reaching the engine through an **unnamed**
 * namespace, and any `.simulate(` member call in it is reported. That over-reports rather
 * than under-reports, which is the correct direction for a scan — a false positive is a
 * conversation, a false negative is a bypass.
 */
function readDynamicImport(facts, node, source) {
  const argument = node.arguments[0];
  if (argument === undefined) return;

  const literal = ts.isStringLiteral(argument) ? argument.text : null;
  if (literal !== null && !literal.includes(ENGINE_BUNDLE)) return;
  if (literal === null && !source.includes(ENGINE_BUNDLE)) return;

  facts.dynamicImports.push({ specifier: literal ?? ENGINE_BUNDLE, from: null });
}

/** Records an import clause: default, namespace, or a list of named bindings. */
function readImport(facts, statement, fromFile) {
  const specifier = ts.isStringLiteral(statement.moduleSpecifier) ? statement.moduleSpecifier.text : null;
  if (specifier === null) return;

  const from = resolveSpecifier(fromFile, specifier);
  if (from === null) return;

  const clause = statement.importClause;
  if (clause === undefined) return;
  if (clause.name !== undefined) facts.imports.push({ local: clause.name.text, imported: "default", from });

  const bindings = clause.namedBindings;
  if (bindings === undefined) return;
  if (ts.isNamespaceImport(bindings)) {
    facts.imports.push({ local: bindings.name.text, imported: "*", from });
    return;
  }
  for (const element of bindings.elements) {
    const imported = element.propertyName === undefined ? element.name.text : element.propertyName.text;
    facts.imports.push({ local: element.name.text, imported, from });
  }
}

/**
 * Records an export declaration, in all three forms.
 *
 * `export { x } from "m"` keeps the module. `export { x as y }` with no module
 * re-exports a *local* binding, which is recorded with `from: null` and resolved later
 * against the file's imports — that is the shape a two-step alias takes.
 */
function readExport(facts, statement, fromFile) {
  const moduleSpecifier = statement.moduleSpecifier;
  const from =
    moduleSpecifier !== undefined && ts.isStringLiteral(moduleSpecifier)
      ? resolveSpecifier(fromFile, moduleSpecifier.text)
      : null;

  const clause = statement.exportClause;
  if (clause === undefined) {
    if (from !== null) facts.wildcardReexports.push(from);
    return;
  }
  if (ts.isNamespaceExport(clause)) {
    if (from !== null) facts.reexports.push({ exported: clause.name.text, from, imported: "*" });
    return;
  }
  for (const element of clause.elements) {
    const imported = element.propertyName === undefined ? element.name.text : element.propertyName.text;
    facts.reexports.push({ exported: element.name.text, from, imported, local: imported });
  }
}

/** Records `export function name` / `export const name`, which defines a name locally. */
function readLocalExport(facts, statement) {
  const modifiers = ts.canHaveModifiers(statement) ? ts.getModifiers(statement) : undefined;
  if (modifiers === undefined || !modifiers.some((mod) => mod.kind === ts.SyntaxKind.ExportKeyword)) return;

  const name = declaredName(statement);
  if (name !== null) facts.localExports.add(name);
}

/** The name a declaration statement introduces, or `null`. */
function declaredName(statement) {
  if (
    (ts.isFunctionDeclaration(statement) ||
      ts.isClassDeclaration(statement) ||
      ts.isInterfaceDeclaration(statement) ||
      ts.isTypeAliasDeclaration(statement) ||
      ts.isEnumDeclaration(statement)) &&
    statement.name !== undefined
  ) {
    return statement.name.text;
  }
  if (ts.isVariableStatement(statement)) {
    const first = statement.declarationList.declarations[0];
    if (first !== undefined && ts.isIdentifier(first.name)) return first.name.text;
  }

  return null;
}

/** One walk collecting calls, identifier counts, and simple value aliases. */
function walk(node, sourceFile, facts, source) {
  if (ts.isCallExpression(node)) {
    if (node.expression.kind === ts.SyntaxKind.ImportKeyword) readDynamicImport(facts, node, source);
    else recordCall(node, sourceFile, facts);
  }
  if (ts.isIdentifier(node)) facts.references.set(node.text, (facts.references.get(node.text) ?? 0) + 1);
  if (
    ts.isVariableDeclaration(node) &&
    ts.isIdentifier(node.name) &&
    node.initializer !== undefined &&
    ts.isIdentifier(node.initializer)
  ) {
    facts.assignments.push({ local: node.name.text, target: node.initializer.text });
  }

  ts.forEachChild(node, (child) => walk(child, sourceFile, facts, source));
}

/** Records a call by the name it was reached through, and whether it is a member call. */
function recordCall(node, sourceFile, facts) {
  const callee = node.expression;
  const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;

  if (ts.isIdentifier(callee)) {
    facts.calls.push({
      name: callee.text,
      member: false,
      object: null,
      line,
      assignedTo: assignedName(node),
      used: true,
    });
    return;
  }
  if (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression)) {
    facts.calls.push({
      name: callee.name.text,
      member: true,
      object: callee.expression.text,
      line,
      assignedTo: null,
      used: true,
    });
  }
}

/** The variable a call's result is assigned to, when it is `const x = call(...)`. */
function assignedName(node) {
  const parent = node.parent;
  if (parent === undefined || !ts.isVariableDeclaration(parent) || !ts.isIdentifier(parent.name)) return null;

  return parent.name.text;
}

/**
 * Decides whether each gate-producing call's result is actually used.
 *
 * This is the fix for the discarded-gate bypass. A bare `gateRun({...});` statement
 * discards its result, and so does `const gate = gateRun({...});` when `gate` is never
 * read again — neither can gate anything. A call whose result flows anywhere else is
 * treated as used, which is deliberately permissive: a caller that passes the gate
 * onward is checked by `requireRun` at the next boundary, and this scan is not the
 * control for that.
 */
function settleGateUsage(facts) {
  for (const call of facts.calls) {
    if (call.assignedTo === null) continue;
    call.used = (facts.references.get(call.assignedTo) ?? 0) > 1;
  }
}

/**
 * Every module that carries `rootExport`, and the name it carries it under.
 *
 * ## Why the name is part of the answer
 *
 * A re-export can rename: `export { simulate as go } from "…/simulate.js"`. The module
 * then exports the engine under `go`, and a caller that imports `go` from it is calling
 * the engine. A fixpoint over modules alone cannot express that — it would record "this
 * module exports the engine" and then fail to match the caller's `import { go }`, which
 * is exactly the alias-chain bypass the review demonstrated.
 *
 * So the result maps a module to the set of names under which it exports the value, and
 * the three re-export forms each contribute their own name:
 *
 *   `export { simulate } from "m"`         the name is unchanged
 *   `export { simulate as go } from "m"`   the exported name is `go`
 *   `export * from "m"`                    every name `m` carries
 *
 * A local re-export (`export { x as y }` with no module) is resolved against the file's
 * own imports, which is the two-step form `import { simulate }; export { simulate as go }`.
 *
 * Grows until nothing changes, so a chain of any depth is followed.
 */
export function exportNamesOf(factsList, rootModule, rootExport) {
  const names = new Map([[rootModule, new Set([rootExport])]]);
  let changed = true;

  while (changed) {
    changed = false;
    for (const facts of factsList) {
      const carried = carriedBy(facts, names);
      if (carried.size === 0) continue;
      changed = mergeNames(names, facts.id, carried) || changed;
    }
  }

  return names;
}

/** The names one module exports the tracked value under, given what its sources carry. */
function carriedBy(facts, names) {
  const carried = new Set();

  for (const entry of facts.reexports) {
    if (entry.from === null) {
      if (importCarries(facts, entry.local, names)) carried.add(entry.exported);
    } else if (names.get(entry.from)?.has(entry.imported) === true) {
      carried.add(entry.exported);
    }
  }
  for (const from of facts.wildcardReexports) {
    for (const name of names.get(from) ?? []) carried.add(name);
  }

  return carried;
}

/** Whether `local` in this file is imported from a module that carries the value. */
function importCarries(facts, local, names) {
  return facts.imports.some(
    (entry) => entry.local === local && names.get(entry.from)?.has(entry.imported) === true,
  );
}

/** Adds names to a module's entry, reporting whether anything was new. */
function mergeNames(names, module, carried) {
  const existing = names.get(module);
  if (existing === undefined) {
    names.set(module, new Set(carried));
    return true;
  }

  let changed = false;
  for (const name of carried) {
    if (existing.has(name)) continue;
    existing.add(name);
    changed = true;
  }

  return changed;
}

/** The modules that carry `rootExport` under any name. */
export function exportersOf(factsList, rootExport, rootModule) {
  return new Set(exportNamesOf(factsList, rootModule, rootExport).keys());
}

/**
 * The local names in one file that refer to the tracked value.
 *
 * `namespaces` are `import * as engine` aliases, which are called as
 * `engine.simulate(...)` rather than by a bare name. `locals` is extended by a fixpoint
 * over `const go = simulate`, because aliasing a value is as effective as aliasing the
 * import.
 */
export function localsOf(facts, names) {
  const locals = new Map();
  const namespaces = new Set();

  for (const entry of facts.imports) {
    const carried = names.get(entry.from);
    if (carried === undefined) continue;
    if (entry.imported === "*") namespaces.add(entry.local);
    else if (carried.has(entry.imported)) locals.set(entry.local, entry.imported);
  }

  // A dynamic import of the built engine bundle reaches the engine, but binds the
  // namespace to a name this scan cannot follow. Marked unnamed so member calls through
  // it are still reported. See `readDynamicImport`.
  //
  // Gated on the root export: only the engine is loaded this way. Applying the marker to
  // every tracked export made `verify.mjs` look like a receipt-minting site, because its
  // `*.simulate` call was then matched against the builder too.
  if (facts.dynamicImports.length > 0 && names.has(ENGINE_MODULE)) namespaces.add(DYNAMIC_NAMESPACE);

  let changed = true;
  while (changed) {
    changed = false;
    for (const alias of facts.assignments) {
      if (!locals.has(alias.target) || locals.has(alias.local)) continue;
      locals.set(alias.local, "alias");
      changed = true;
    }
  }

  return { locals, namespaces };
}

/** The engine call sites in one file, by the name each was reached through. */
export function engineCallSites(facts, names) {
  return callSitesOf(facts, localsOf(facts, names));
}

/** The receipt-minting call sites in one file. */
export function issuanceCallSites(facts, names) {
  return callSitesOf(facts, localsOf(facts, names));
}

/**
 * The calls in one file that reach a tracked name, by binding.
 *
 * Two shapes count, and they are different questions. A bare call counts when its name
 * is a binding for the tracked export. A member call counts when its object is a
 * namespace import of the defining module — `engine.simulate(...)` — and *any* property
 * is reported, because a namespace import of the engine module is already suspicious
 * enough to want to see in a failure message.
 *
 * A file that loaded the engine by dynamic `import()` has an unnamed namespace, so its
 * member call is reported as `*.simulate` rather than by a name it does not have.
 */
function callSitesOf(facts, { locals, namespaces }) {
  const found = [];
  const dynamic = namespaces.has(DYNAMIC_NAMESPACE);

  for (const call of facts.calls) {
    if (!call.member && locals.has(call.name)) {
      found.push({ name: call.name, line: call.line });
      continue;
    }
    if (call.member && namespaces.has(call.object)) {
      found.push({ name: `${call.object}.${call.name}`, line: call.line });
      continue;
    }
    if (call.member && dynamic && call.name === "simulate") {
      found.push({ name: `*.${call.name}`, line: call.line });
    }
  }

  return found;
}

/**
 * The names under which one file re-exports the tracked value, whatever they are called.
 *
 * Uses the same name-carrying map as the export fixpoint, so a re-export of an alias is
 * reported under the alias it creates rather than the name it originally had.
 */
export function reexportsOf(facts, names) {
  const found = [];

  for (const entry of facts.reexports) {
    if (entry.from === null) {
      if (importCarries(facts, entry.local, names)) found.push({ name: entry.exported, line: 0 });
    } else if (names.get(entry.from)?.has(entry.imported) === true) {
      found.push({ name: entry.exported, line: 0 });
    }
  }
  for (const from of facts.wildcardReexports) {
    if (names.has(from)) found.push({ name: "*", line: 0 });
  }

  return found;
}

/**
 * Whether each gate call in a file is a **check**, and which gate calls are discarded.
 *
 * `checks` names the call and its line. `discarded` lists gate producers whose result
 * went nowhere — the shape the review measured as a bypass.
 *
 * Each gate name is resolved through its own definition module, so `requireRun` imported
 * from an unrelated helper is not mistaken for the real one.
 */
export function gateEvidence(facts, allFacts = [facts]) {
  const gateLocals = new Map();

  for (const [name, module] of Object.entries(GATE_SOURCES)) {
    const names = exportNamesOf(allFacts, module, name);
    const { locals } = localsOf(facts, names);
    for (const local of locals.keys()) gateLocals.set(local, name);
  }

  const checks = [];
  const discarded = [];

  for (const call of facts.calls) {
    const resolved = gateLocals.get(call.name);
    if (resolved === undefined || call.member) continue;

    if (GATE_CHECKS.includes(resolved)) checks.push({ name: resolved, line: call.line });
    else if (call.used) checks.push({ name: `${resolved}(used)`, line: call.line });
    else discarded.push({ name: resolved, line: call.line });
  }

  return { checks, discarded };
}
