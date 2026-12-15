/**
 * The shell: a left rail, a top bar, the page, and the closing band.
 *
 * ## Why the layout is two columns and not a stacked header
 *
 * The mockups frame every screen the same way: a fixed rail on the left carrying the four
 * working areas, and a top bar carrying the wordmark, the tagline and the account control.
 * The page then scrolls inside the remaining width. That is a real change from the
 * previous shell, where the nav sat in the same row as the wordmark and the content was
 * centred in the full viewport — the rail costs 240px of width and gives back a permanent
 * map of the product plus a stable content column that does not re-centre as the nav
 * wraps.
 *
 * ## Why the rail is `position: sticky` and the top bar is not
 *
 * The rail is tall and mostly empty below its links; making it sticky means it stays
 * usable while a long table scrolls, and `align-self: start` is what allows that inside a
 * flex row. The top bar scrolls away deliberately: it carries nothing a reader needs once
 * they are inside the content, and pinning it would cost 65px of vertical space on every
 * phone.
 *
 * ## Why the account control is a disabled chip and not a wallet button
 *
 * The mockup shows `0x4e…9f2a` with a chevron. This build has no wallet connection, no
 * account, and no address to show — printing a made-up address would be the clearest
 * possible fabricated value on the screen. So the chip is drawn in the same place with
 * the same shape and says what is true: `No wallet connected`. It is `aria-disabled`
 * because there is nothing to open.
 *
 * ## Why the footer stays
 *
 * The mockups end at the content. This build has a verifier command and an attribution
 * that a judge needs, so the closing band stays — it is the one place the product can
 * state where its data comes from and how to check a receipt.
 */
import type { ReactNode } from "react";

import { Attribution } from "./Attribution.js";
import { Icon } from "./Icon.js";
import { SideNav } from "./SideNav.js";
import { VERIFY_COMMAND } from "../verify-command.js";

/**
 * The wordmark is the only place the product's name is set.
 *
 * It links to Discover because that is the one screen that needs no arguments — the same
 * rule the previous header used.
 */
function TopBar() {
  return (
    <header className="top-bar">
      <div className="top-bar__inner">
        <div className="top-bar__brand">
          <a className="wordmark" href="#/discover">
            Ambang
          </a>
          <p className="tagline">Know your threshold before you enter.</p>
        </div>
        <span className="account-chip" aria-disabled="true">
          <span className="account-chip__dot" aria-hidden="true" />
          No wallet connected
        </span>
      </div>
    </header>
  );
}

export function Layout({
  children,
  currentRoute,
}: {
  readonly children: ReactNode;
  /** The screen being rendered, so the rail can mark its area. */
  readonly currentRoute: string;
}) {
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <div className="app-shell__body">
        <SideNav currentRoute={currentRoute} />
        <div className="app-shell__column">
          <TopBar />
          <main className="site-main" id="main">
            {children}
          </main>
          <SiteFooter />
        </div>
      </div>
    </div>
  );
}

const REFERENCE = [
  { href: "#/methodology", label: "Methodology" },
  { href: "#/judge-lab", label: "Judge Lab" },
] as const;

function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <div className="site-footer__group">
          <Attribution />
          {REFERENCE.map((item) => (
            <a key={item.href} href={item.href}>
              {item.label}
            </a>
          ))}
        </div>
        <p className="site-footer__verify">
          verify a receipt: <code>{VERIFY_COMMAND}</code>
        </p>
      </div>
    </footer>
  );
}

/** Re-exported so a page that wants the same search affordance can reuse the glyph. */
export { Icon };
