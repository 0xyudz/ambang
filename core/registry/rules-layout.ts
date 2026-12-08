/**
 * R20–R23: the layout, and the account bytes measured against it.
 *
 * ## Why a layout is not a mechanism
 *
 * Phase 3.11 M5 measured that the first draft required **exactly one** mechanism to
 * claim `entry.layoutKey`, which is wrong: an account layout is a shape, and many
 * mechanisms can share a shape. Two different mechanisms on one program with one
 * layout is entirely legal.
 *
 * So the layout key identifies a **shape** (`programId:space:discriminator`) and
 * the mechanism must merely name the shape it uses (R26). Treating the key as a
 * mechanism identity would refuse a legal registry.
 *
 * ## Why the space and discriminator are compared to decoded bytes
 *
 * R22 compares a **length** and R23 compares **eight bytes**, both computed from
 * the account the artifact recorded rather than from anything the layout asserts.
 * A registry describing a shape the account does not have is refused. The
 * discriminator is what distinguishes two account types on one program, so
 * skipping it would let an entry point a CLMM pool at a CPMM layout.
 */
import { hexPrefix } from "./account-bytes.js";
import { refusalOf } from "./rules.js";
import { isRecord, passed, stopped } from "./guards.js";
import type { Stage } from "./guards.js";
import type { AccountContext, LayoutContext } from "../types/registry.js";

/** The number of leading bytes an Anchor-style discriminator occupies. */
const DISCRIMINATOR_BYTES = 8;

/** R20: the layout the entry names exists in the registry. */
export function checkLayoutExists(context: AccountContext): Stage<LayoutContext> {
  const layout = context.registry.layouts[context.layoutKey];
  if (!isRecord(layout)) return stopped(refusalOf("R20"));

  return passed({ ...context, layout });
}

/**
 * R21/R22/R23: the layout belongs to this program, has this space, and has this
 * discriminator.
 *
 * R21 is what stops an entry pointing at a real layout on a *different* program:
 * the bytes would still be owned by `observedProgramId`, but the layout describing
 * them would have been written for another program's account.
 *
 * R22 compares a number to a number, so a layout whose `space` is not a number is
 * a mismatch rather than a coercion: `"1544" !== 1544` is the honest reading, and
 * accepting the string would mean the registry's type is not part of the contract.
 */
export function checkLayoutMatches(context: LayoutContext): Stage<LayoutContext> {
  if (context.layout.programId !== context.observedProgramId) {
    return stopped(refusalOf("R21"));
  }
  if (context.account.bytes.length !== context.layout.space) return stopped(refusalOf("R22"));

  const discriminator = hexPrefix(context.account.bytes, DISCRIMINATOR_BYTES);
  if (discriminator === null || discriminator !== context.layout.discriminator) {
    return stopped(refusalOf("R23"));
  }

  return passed(context);
}
