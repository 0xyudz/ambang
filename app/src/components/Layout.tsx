import type { ReactNode } from "react";

import { Attribution } from "./Attribution.js";
import { MainNav } from "./MainNav.js";
import { VERIFY_COMMAND } from "../verify-command.js";

/**
 * The shell: wordmark, tagline, the six-screen nav, attribution and the verifier
 * command.
 *
 * ## Why the header, main and footer are three components
 *
 * The shell used to be one render, and it grew until it was the longest function in the
 * app. Splitting it by the three regions the page actually has keeps each one readable
 * and, more importantly, lets the nav's active-item rule live in a file named after the
 * nav rather than inside a long shell render.
 *
 * ## Why the reference screens live in the footer
 *
 * The five steps are one journey: find a pool, size a position, read the result, then
 * the two analyses that qualify it. Methodology and the judge lab are not steps; they
 * are how a reader checks the work. Putting them in the same row as `Result` would
 * suggest they are a sixth thing to do.
 *
 * ## Why the wordmark keeps its Indonesian spelling
 *
 * `Ambang` is the product's name — the Indonesian word for *threshold*. Every other
 * string on the surface is English; a proper noun is not a translated word.
 */
export function Layout({
  children,
  currentRoute,
}: {
  readonly children: ReactNode;
  /** The screen being rendered, so the header can mark it. */
  readonly currentRoute: string;
}) {
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <SiteHeader currentRoute={currentRoute} />
      <main className="site-main" id="main">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}

function SiteHeader({ currentRoute }: { readonly currentRoute: string }) {
  return (
    <header className="site-header">
      <div className="site-header__inner">
        <div className="site-header__brand">
          <a className="wordmark" href="#/pools">
            Ambang
          </a>
          <p className="tagline">Know your threshold before you enter.</p>
        </div>
        <MainNav currentRoute={currentRoute} />
      </div>
    </header>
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
