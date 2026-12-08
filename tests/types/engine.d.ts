/**
 * The bundle `scripts/verify.mjs` imports, as the tests see it.
 *
 * `dist/engine.mjs` is built by `npm run build:engine` and is plain JavaScript with
 * no `.d.ts` beside it, so TypeScript treats it as `any` and `noImplicitAny` refuses
 * the import. This declaration names the surface `application/engine-entry.ts`
 * exports — and only that surface, deliberately:
 *
 * - `buildIssuanceReceipt` and `buildReceipt` are **absent**, because the offline
 *   verifier must not be able to mint a receipt (Phase 3.12 §3.2). A test asserting
 *   the absence is what keeps that true.
 * - `recomputeReceipt` returns `ReplayOutcome`, whose variants have no receipt
 *   fields, so the replay path cannot be turned into an issuer either.
 *
 * The types mirror the source rather than restating it loosely, because a test that
 * compared against a permissive declaration would not notice the bundle changing.
 */
declare module "*/engine.mjs" {
  export type ReceiptShape =
    | { readonly kind: "legacy" }
    | { readonly kind: "v2" }
    | { readonly kind: "malformed"; readonly problems: readonly string[] };

  export type ReplayOutcome =
    | {
        readonly kind: "recomputed";
        readonly shape: "legacy" | "v2";
        readonly resultHash: string;
      }
    | { readonly kind: "malformed"; readonly problems: readonly string[] };

  export function readReceiptShape(value: unknown): ReceiptShape;

  export function recomputeReceipt(input: {
    readonly receipt: {
      readonly engineVersion: string;
      readonly snapshotHash: string;
      readonly params: unknown;
      readonly authorization?: unknown;
    };
    readonly result: unknown;
    readonly hasher: (input: string) => string;
  }): ReplayOutcome;

  export function simulate(input: unknown): unknown;
  export function canonicalize(value: unknown): string;
  export function sha256(input: string): string;
  export function parseMemoText(
    text: string,
    prefix: string,
  ): { readonly resultId: string; readonly resultHash: string } | null;
}
