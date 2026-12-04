import type { ReactNode } from "react";

import { Attribution } from "./Attribution.js";
import { VERIFY_COMMAND } from "../verify-command.js";

/**
 * The shell: wordmark, tagline, five-screen nav, attribution and the verifier
 * command. The two secondary screens live in the footer so the main nav stays
 * the five steps of the product's question.
 */
const NAV = [
  { href: "#/pools", label: "Find Pool" },
  { href: "#/size", label: "Size" },
  { href: "#/result", label: "Result" },
  { href: "#/stability", label: "Stability" },
  { href: "#/rolling", label: "Rolling" },
] as const;

export function Layout({ children }: { readonly children: ReactNode }) {
  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="site-header__brand">
          <a className="wordmark" href="#/pools">
            Ambang
          </a>
          <p className="tagline">Know your threshold before you enter.</p>
        </div>
        <nav className="main-nav" aria-label="Main navigation">
          {NAV.map((item) => (
            <a key={item.href} href={item.href}>
              {item.label}
            </a>
          ))}
        </nav>
      </header>

      <main className="site-main">{children}</main>

      <footer className="site-footer">
        <Attribution />
        <span className="site-footer__verify">
          verify a receipt: <code>{VERIFY_COMMAND}</code>
        </span>
        <a href="#/methodology">Methodology</a>
        <a href="#/judge-lab">Judge Lab</a>
      </footer>
    </div>
  );
}
