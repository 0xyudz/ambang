/**
 * The three states a sub-screen can be in before it has anything to draw.
 *
 * ## Why these are shared rather than written per screen
 *
 * All four sub-screens load the same thing — one committed snapshot, through the same
 * `useIntelligence` — so all four reach the same three pre-content states: reading, no pool
 * named, and the read failed. Four copies of "this link names no pool" would be four chances
 * to word it differently, and the reader would then be told two different things about the
 * same missing argument on two screens of the same area.
 *
 * ## Why a failed read may alert and a missing pool may not
 *
 * G-7 rations `role="alert"` to a refusal, a withheld run and a failed load. A failed
 * catalogue read is the third; a bare `#/intelligence-fees` with no pool is none of them —
 * it is an ordinary entry point, and the rail links to routes with no arguments all over the
 * product. So the failure alerts and the missing pool is plain content with a door.
 */
import { Blocked } from "../../components/Blocked.js";
import { Loading } from "../../components/Loading.js";
import { SubScreenHead } from "./SubScreenHead.js";
import type { ReactNode } from "react";

/** The lede each screen uses for its own pre-content states, so they still say what it is. */
export type SubScreenCopy = {
  readonly title: string;
  readonly lede: string;
};

export function SubScreenLoading({
  copy,
  message,
  pool = null,
  poolName = null,
}: {
  readonly copy: SubScreenCopy;
  readonly message: string;
  /** The pool being read, so the crumb does not vanish while the file loads. */
  readonly pool?: string | null;
  readonly poolName?: string | null;
}) {
  return (
    <section className="section-page">
      <SubScreenHead title={copy.title} pool={pool} poolName={poolName} lede={copy.lede} />
      <Loading>{message}</Loading>
    </section>
  );
}

/**
 * The route with no pool in it.
 *
 * The door is the landing page rather than Discover: this screen is one of four cards on
 * `#/intelligence`, and a reader who followed a bare bookmark wants the list of four, not
 * the whole catalogue.
 */
export function SubScreenNoPool({ copy }: { readonly copy: SubScreenCopy }) {
  return (
    <section className="section-page">
      <SubScreenHead title={copy.title} pool={null} poolName={null} lede={copy.lede} />
      <p className="ui-empty">
        This screen measures one pool, and the link that opened it named none. Pick a pool on
        Intelligence and the card for this screen will carry it across.
      </p>
      <p className="intelligence-head__actions">
        <a className="ui-button ui-button--secondary" href="#/intelligence">
          Choose a pool on Intelligence
        </a>
      </p>
    </section>
  );
}

/**
 * The catalogue read that failed.
 *
 * The address travels in the message because a reader who arrived by hand-editing a link
 * needs to know which address failed, and "could not read the catalogue" alone is a sentence
 * they cannot act on.
 */
export function SubScreenFailure({
  copy,
  pool,
  message,
}: {
  readonly copy: SubScreenCopy;
  readonly pool: string | null;
  readonly message: string;
}) {
  return (
    <section className="section-page">
      <SubScreenHead title={copy.title} pool={pool} poolName={null} lede={copy.lede} />
      <Blocked
        title="The evidence for this pool could not be read"
        message={message}
        note={
          "Nothing was measured and no figure on this screen was computed. This is a problem " +
          "reading a committed file, not a finding about the pool."
        }
        ways={[
          { href: "#/intelligence", label: "Back to Intelligence" },
          { href: "#/discover", label: "Pick a pool" },
        ]}
      />
    </section>
  );
}

/** The page column every sub-screen body sits in, so the four share one rhythm. */
export function SubScreenPage({ children }: { readonly children: ReactNode }) {
  return <section className="section-page">{children}</section>;
}

/**
 * A link that names a position whose own keys do not read.
 *
 * ## Why this is not `SubScreenFailure`
 *
 * That component's note says "this is a problem reading a committed file, not a finding about
 * the pool", which is true of a catalogue that would not parse and false here: the file is
 * fine, the reader's link is not. Reusing it would tell someone who mistyped a width that a
 * committed snapshot is corrupt, and send them to Discover to look for a pool that was never
 * the problem.
 *
 * ## Why it still alerts
 *
 * A malformed link is a refusal: the screen cannot measure the position the link described, and
 * silently falling back to the product's defaults would audit a range nobody configured. G-7
 * allows `role="alert"` for a refusal, and this is one.
 */
export function SubScreenBadLink({
  copy,
  pool,
  message,
}: {
  readonly copy: SubScreenCopy;
  readonly pool: string;
  readonly message: string;
}) {
  return (
    <section className="section-page">
      <SubScreenHead title={copy.title} pool={pool} poolName={null} lede={copy.lede} />
      <Blocked
        title="This link names a position Ambang cannot read"
        message={message}
        note={
          "Nothing was measured and no figure on this screen was computed. The committed files " +
          "for this pool are not the problem — the position in the link is. Open this screen " +
          "from a configured position and the range travels with it."
        }
        ways={[
          { href: `#/pool/${encodeURIComponent(pool)}`, label: "Open the pool" },
          { href: "#/intelligence", label: "Back to Intelligence" },
        ]}
      />
    </section>
  );
}
