import { describe, it, expect } from "vitest";

import {
  DIRECTORY_MARKER,
  readArtifact,
} from "../../../core/registry/artifact-reader.js";

/**
 * Six ways an artifact can be unreadable, and none of them is an exception.
 *
 * ## Why each failure has its own reason
 *
 * Phase 3.11 M7 measured that `artifact-missing` had been tested by pointing at a
 * missing **map key**, not a missing file, and that a real directory or a
 * zero-byte file crashed the classifier. A caller that catches broadly reads a
 * crash as "no answer" and continues, so the six failures are distinct strings and
 * R13 carries the one that happened. A reader who sees `is-a-directory` looks for a
 * misplaced folder; a reader who sees `not-json` looks for a truncated file.
 */
describe("readArtifact", () => {
  const store = {
    "ok.json": JSON.stringify({ schema: "evidence/v1", request: { address: "pool" } }),
    "array.json": "[1,2,3]",
    "null.json": "null",
    "scalar.json": "42",
    "bad.json": "{not json",
    "empty.json": "",
    "dir.json": DIRECTORY_MARKER,
    "object.json": { already: "parsed" },
  };

  it("parses a JSON object", () => {
    expect(readArtifact(store, "ok.json")).toEqual({
      ok: true,
      value: { schema: "evidence/v1", request: { address: "pool" } },
    });
  });

  it("accepts a value that is already parsed", () => {
    expect(readArtifact(store, "object.json")).toEqual({ ok: true, value: { already: "parsed" } });
  });

  it("refuses a missing path argument", () => {
    expect(readArtifact(store, "")).toEqual({ ok: false, why: "no-path" });
    expect(readArtifact(store, 42)).toEqual({ ok: false, why: "no-path" });
  });

  it("refuses a path the store does not hold", () => {
    expect(readArtifact(store, "absent.json")).toEqual({ ok: false, why: "missing" });
  });

  it("refuses a non-object store rather than throwing", () => {
    expect(readArtifact(null, "ok.json")).toEqual({ ok: false, why: "missing" });
    expect(readArtifact([], "ok.json")).toEqual({ ok: false, why: "missing" });
  });

  it("refuses a directory", () => {
    expect(readArtifact(store, "dir.json")).toEqual({ ok: false, why: "is-a-directory" });
  });

  it("refuses a zero-byte file", () => {
    expect(readArtifact(store, "empty.json")).toEqual({ ok: false, why: "empty-file" });
  });

  it("refuses invalid JSON", () => {
    expect(readArtifact(store, "bad.json")).toEqual({ ok: false, why: "not-json" });
  });

  it("refuses valid JSON that is not an object", () => {
    expect(readArtifact(store, "array.json")).toEqual({ ok: false, why: "not-an-object" });
    expect(readArtifact(store, "null.json")).toEqual({ ok: false, why: "not-an-object" });
    expect(readArtifact(store, "scalar.json")).toEqual({ ok: false, why: "not-an-object" });
  });

  it("does not resolve an inherited property", () => {
    // `Object.hasOwn` rather than `in`: a path like `toString` must not read a
    // prototype method and treat it as an artifact.
    expect(readArtifact({}, "toString")).toEqual({ ok: false, why: "missing" });
  });
});
