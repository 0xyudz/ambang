/**
 * The five-step nav, with the current screen marked.
 *
 * ## Why the active item is marked at all
 *
 * A reader who arrives from a link or a receipt has no idea which of five screens they
 * are on, and the header is the only element present on all of them. Without a mark the
 * nav is a list of places with no indication of which one is showing.
 *
 * ## Why the mark comes from the route name and not from the hash
 *
 * `parseRoute` is the same parser the screen switch uses, so the header cannot highlight
 * one screen while the body renders another. Comparing raw hashes would fail for a bare
 * `#/size?pool=…` against `#/size`, and a nav that is right only on exact matches is a
 * nav that is wrong whenever a reader has configured anything.
 *
 * ## Why `aria-current` and not only a class
 *
 * The accent wash is a visual cue. `aria-current="page"` is the same claim in the
 * accessibility tree, and a screen reader announces it. Colour is the second cue.
 */
const STEPS = [
  { href: "#/pools", label: "Find Pool", route: "pools" },
  { href: "#/size", label: "Size", route: "size" },
  { href: "#/result", label: "Result", route: "result" },
  { href: "#/stability", label: "Stability", route: "stability" },
  { href: "#/rolling", label: "Rolling", route: "rolling" },
] as const;

export function MainNav({ currentRoute }: { readonly currentRoute: string }) {
  return (
    <nav className="main-nav" aria-label="Main navigation">
      {STEPS.map((item) => {
        const active = item.route === currentRoute;
        return (
          <a
            key={item.href}
            href={item.href}
            className={active ? "main-nav__link main-nav__link--active" : "main-nav__link"}
            aria-current={active ? "page" : undefined}
          >
            {item.label}
          </a>
        );
      })}
    </nav>
  );
}
