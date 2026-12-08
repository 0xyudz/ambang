/**
 * A coherent registry for the rule tests, and the artifacts it describes.
 *
 * ## What this fixture is, and what it is not
 *
 * It is **synthetic** and lives only in `tests/`. It is not evidence about any real
 * pool: the addresses, the program id and the account bytes are chosen so the 41
 * rules can each be made to fire, which is a different job from recording a chain
 * observation.
 *
 * That distinction matters for the product's honesty rule. `data/evidence/` stays
 * empty, no committed pool is registered, and `classify` returns `unresolved/R04`
 * for all six of them. A test fixture is not a registry, and nothing here is copied
 * into one — which is why the fixture is built in memory and never written to disk.
 *
 * ## Why the base case must pass every rule
 *
 * A mutation test is only meaningful against a baseline that is `verified-supported`.
 * If the baseline already failed somewhere, "mutate X and expect R22" could pass
 * because of the pre-existing failure rather than because of the mutation. So
 * `buildRegistry()` is asserted to be `verified-supported` on its own before any
 * mutation runs.
 */
import { digestWith } from "../../../core/hash/digest.js";
import { sha256 } from "../../../adapters/storage/sha256.js";
import type { ClassifyInput } from "../../../core/types/classification.js";

export const POOL = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";
export const PROGRAM = "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK";
export const OTHER_PROGRAM = "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc";
export const LAYOUT_KEY = `${PROGRAM}:1544:f7ede3f5d7c3de46`;
export const MECHANISM_ID = "raydium:poolstate-clmm";
export const AS_OF = "2026-12-03T00:00:00Z";
export const OBSERVED_AT = "2026-12-01T00:00:00Z";
export const PROGRAM_OBSERVED_AT = "2026-11-01T00:00:00Z";

/** `sha256` over a canonicalized value, using the repository's own hasher. */
export const hashOf = (value: unknown): string => digestWith(sha256, value);

const DISCRIMINATOR = "f7ede3f5d7c3de46";
const SPACE = 1544;

/**
 * A pool account: eight discriminator bytes then zero padding to `SPACE`.
 *
 * Built with `String.fromCharCode` and encoded by hand rather than with `Buffer`,
 * so this fixture runs in the same environment as the code under test and does not
 * depend on a Node global the browser build would not have.
 */
export function poolAccountBytes(space: number = SPACE, discriminator: string = DISCRIMINATOR): string {
  const head = discriminator.match(/../g) ?? [];
  const bytes = head.map((pair) => Number.parseInt(pair, 16)).concat(new Array(space - head.length).fill(0));

  return base64Of(bytes);
}

function base64Of(bytes: readonly number[]): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";

  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index] ?? 0;
    const b = bytes[index + 1] ?? 0;
    const c = bytes[index + 2] ?? 0;
    out += alphabet.charAt(a >> 2);
    out += alphabet.charAt(((a & 3) << 4) | (b >> 4));
    out += index + 1 < bytes.length ? alphabet.charAt(((b & 15) << 2) | (c >> 6)) : "=";
    out += index + 2 < bytes.length ? alphabet.charAt(c & 63) : "=";
  }

  return out;
}

export type Fixture = {
  registry: Record<string, unknown>;
  artifacts: Record<string, unknown>;
};

/** A `getAccountInfo` response for the pool account. */
export function poolArtifact(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema: "evidence/v1",
    id: "ev-raydium-clmm-pool",
    kind: "pool-selector",
    network: "solana",
    request: { address: POOL, commitment: "confirmed" },
    response: {
      result: {
        value: { owner: PROGRAM, data: poolAccountBytes(), space: SPACE },
      },
    },
    rpcEndpointClass: "mainnet-beta",
    ...over,
  };
}

/** A `getAccountInfo` response for the programdata account. */
export function programArtifact(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema: "evidence/v1",
    id: "ev-raydium-clmm-program",
    kind: "program-deployment",
    network: "solana",
    request: { address: PROGRAM, commitment: "confirmed" },
    response: {
      result: {
        value: { owner: "BPFLoaderUpgradeab1e11111111111111111111111", data: `AAADAAAA${"00".repeat(64)}` },
      },
    },
    rpcEndpointClass: "mainnet-beta",
    ...over,
  };
}

/**
 * The digest R35 compares: `sha256` over the programdata **payload string**.
 *
 * Phase 3.12 §4.5: the whole programdata account payload is hashed, with no ELF
 * offset and no decoder. The value is the base64 text the RPC returned, hashed as
 * text, so the digest does not depend on how any decoder might normalise it.
 */
export function programDataHash(): string {
  const value = programArtifact().response as { result: { value: { data: string } } };

  return hashOf(value.result.value.data);
}

/**
 * A registry that classifies as `verified-supported` at `AS_OF`.
 *
 * Every field is present and coherent, so a test can change exactly one thing and
 * attribute the refusal to that change.
 */
export function buildFixture(): Fixture {
  const artifacts: Record<string, unknown> = {
    "ev-pool.json": poolArtifact(),
    "ev-program.json": programArtifact(),
  };

  const registry: Record<string, unknown> = {
    schema: "registry/v1",
    network: "solana",
    registryVersion: "0.1.0",
    mechanisms: {
      [MECHANISM_ID]: { mechanismId: MECHANISM_ID, family: "clmm", layoutKey: LAYOUT_KEY },
    },
    capabilities: {
      [MECHANISM_ID]: { mechanismId: MECHANISM_ID, engineModel: "clmm", modelAvailable: true },
    },
    layouts: {
      [LAYOUT_KEY]: { layoutKey: LAYOUT_KEY, programId: PROGRAM, space: SPACE, discriminator: DISCRIMINATOR },
    },
    programs: {
      [PROGRAM]: { programId: PROGRAM, programDataHash: programDataHash() },
    },
    pools: {
      [`solana:${POOL}`]: {
        network: "solana",
        poolAddress: POOL,
        evidenceId: "ev-pool",
        programEvidenceId: "ev-program",
        mechanismId: MECHANISM_ID,
        layoutKey: LAYOUT_KEY,
        observedProgramId: PROGRAM,
        expiresAt: null,
        lastRefresh: null,
      },
    },
    evidence: {
      "ev-pool": {
        evidenceId: "ev-pool",
        kind: "pool-selector",
        observedAt: OBSERVED_AT,
        artifactPath: "ev-pool.json",
        artifactDigest: hashOf(poolArtifact()),
        verificationStatus: "verified-in-repo",
        supersededBy: null,
      },
      "ev-program": {
        evidenceId: "ev-program",
        kind: "program-deployment",
        observedAt: PROGRAM_OBSERVED_AT,
        artifactPath: "ev-program.json",
        artifactDigest: hashOf(programArtifact()),
        verificationStatus: "verified-in-repo",
        supersededBy: null,
      },
    },
    maxEvidenceAgeDays: { "pool-selector": 30 },
  };

  return { registry, artifacts };
}

/**
 * A mutable record, for a test that deliberately writes a value of the wrong type.
 *
 * ## Why `unknown` rather than `any`
 *
 * Every accessor below is built on this type so a case can do
 * `evidenceOf(fixture).observedAt = 1796083200` and assert that `classify` refuses a
 * number where a timestamp belongs. An index signature of `unknown` permits that
 * assignment without permitting anything to be *read* as a useful type, which is the
 * opposite trade from `any`: a test that wants a value out has to narrow it, and
 * narrowing is where the assertion lives.
 *
 * `any` is banned by `eslint.config.js` and the ban is not relaxed for `tests/`, so
 * the alternative would be a chain of casts at every call site. This is the one place
 * the looseness is declared, and it is declared in a fixture that never leaves
 * `tests/`.
 */
export type Draft = Record<string, unknown>;

/**
 * A registry section: a map from id to whatever the case filed there.
 *
 * The value type is `unknown` rather than `Draft` because a case's whole purpose is
 * often to file a non-record in a record slot — `layouts[key] = "layout"` is R20's
 * case, and `programs[id] = true` is R33's. With `Draft` those writes would be type
 * errors in the test that exists to prove the classifier survives them.
 *
 * Reading a record back goes through an accessor that casts, so the looseness is
 * confined to the write and the read names the shape it expects.
 */
export type Section = Record<string, unknown>;

/**
 * The registry, with its six sections named and everything else open.
 *
 * The intersection is what lets a case write `layoutOf(f).space = "1544"` without a
 * cast while still allowing an unknown top-level key to be added — R01's "refuses a
 * typo key" case needs exactly that.
 */
export type MutableRegistry = Draft & {
  mechanisms: Section;
  capabilities: Section;
  layouts: Section;
  programs: Section;
  pools: Section;
  evidence: Section;
  maxEvidenceAgeDays: Draft;
};

/** The registry, as a mutable record with its sections named. */
export function registryOf(fixture: Fixture): MutableRegistry {
  return fixture.registry as MutableRegistry;
}

/** The artifact store, as a mutable record of file name to file text. */
export function artifactsOf(fixture: Fixture): Draft {
  return fixture.artifacts;
}

/**
 * Reads a record out of a section.
 *
 * The cast is where a case's deliberate mistyping is read back as the shape the test
 * means to inspect. A case that filed a string and then read it as a record fails on
 * the assertion, not here — which is the right place for it to fail.
 */
function recordIn(section: Section, id: string): Draft {
  return section[id] as Draft;
}

export function entryOf(fixture: Fixture): Draft {
  return recordIn(registryOf(fixture).pools, `solana:${POOL}`);
}

export function evidenceOf(fixture: Fixture, id = "ev-pool"): Draft {
  return recordIn(registryOf(fixture).evidence, id);
}

export function mechanismOf(fixture: Fixture): Draft {
  return recordIn(registryOf(fixture).mechanisms, MECHANISM_ID);
}

export function capabilityOf(fixture: Fixture): Draft {
  return recordIn(registryOf(fixture).capabilities, MECHANISM_ID);
}

export function layoutOf(fixture: Fixture): Draft {
  return recordIn(registryOf(fixture).layouts, LAYOUT_KEY);
}

export function programOf(fixture: Fixture): Draft {
  return recordIn(registryOf(fixture).programs, PROGRAM);
}

/** The age limits, keyed by evidence kind rather than by id. */
export function ageLimitsOf(fixture: Fixture): Draft {
  return registryOf(fixture).maxEvidenceAgeDays;
}

/** Removes a whole top-level section, for the "the registry has no layouts" cases. */
export function dropSection(fixture: Fixture, key: string): void {
  delete fixture.registry[key];
}

/**
 * Files `value` under `key` in a section, for a case that writes the wrong shape.
 *
 * `section[key] = value` where `value` is `unknown` is a type error, and that error is
 * correct: the case is writing something the section does not allow. Naming the act
 * here keeps `any` out of the test while leaving the violation visible at the call
 * site — a case that used it by accident would read as one.
 */
export function fileIn(section: Section, key: string, value: unknown): void {
  section[key] = value;
}

/**
 * Replaces a whole section with a value of the wrong shape, for R01's cases.
 *
 * `registryOf(fixture).mechanisms = []` is a type error, and it is the *point* of the
 * case: a registry whose mechanism section is an array must be refused, not crash.
 * Naming the act here keeps `any` out of the test and keeps the violation visible.
 */
export function replaceSection(fixture: Fixture, key: string, value: unknown): void {
  fixture.registry[key] = value;
}

/**
 * The `response.result.value` of an artifact, as a mutable record.
 *
 * R34 and R35 read the programdata payload and R17 reads the pool account; several
 * cases need to change one field of that payload while keeping the rest coherent. The
 * cast is the fixture saying "this artifact has the RPC shape", which is a fact the
 * fixture itself established when it built the artifact.
 */
export function responseValueOf(artifact: Draft): Draft {
  const response = artifact.response as Draft;

  return (response.result as Draft).value as Draft;
}

/**
 * The classifier input for a fixture, with overridable knobs.
 *
 * `"snapshotType" in over` rather than `??`, because `null` is a value the tests
 * deliberately pass and a nullish default would silently replace it with `"clmm"`.
 * A fixture that cannot express "the snapshot type is null" cannot test that the
 * classifier refuses it.
 */
export function inputOf(
  fixture: Fixture,
  over: { asOf?: string; snapshotType?: unknown; pool?: string; hasher?: unknown } = {},
): ClassifyInput {
  return {
    registry: fixture.registry,
    pool: "pool" in over ? over.pool : POOL,
    snapshotType: "snapshotType" in over ? over.snapshotType : "clmm",
    asOf: over.asOf ?? AS_OF,
    artifacts: fixture.artifacts,
    // `hasher` is typed `unknown` in `over` so a test can pass a non-function and
    // assert that `classify` refuses it rather than calling it. The cast is the
    // fixture admitting it may build an input the type says is impossible — which is
    // exactly what an adversarial case is.
    hasher: (over.hasher ?? sha256) as ClassifyInput["hasher"],
  };
}
