/**
 * The sidebar's icons, drawn inline.
 *
 * ## Why inline SVG and not an icon package
 *
 * The repo has no icon dependency and adding one would change `package.json` and the
 * lockfile in a working tree this task is told to preserve. Six icons is not worth a
 * dependency: each is one `<path>` on a 24-unit grid, and inlining them means the shell
 * paints in the first frame instead of after a second network round trip.
 *
 * ## Why the paths are data and the component is one function
 *
 * A component per icon would be six near-identical functions differing only in a string,
 * which is the shape that makes an icon set drift. The set is a lookup table, so adding
 * the seventh icon is one line and an audit can list every glyph the product draws.
 *
 * ## Why every icon is `aria-hidden`
 *
 * The icon is never the only carrier of meaning: each one sits beside its own visible
 * label. Announcing both would make a screen reader say "Discover, magnifying glass,
 * Discover". `aria-hidden` on the `<svg>` leaves the text as the name, which is the
 * correct one.
 */
import type { ReactNode } from "react";

/**
 * The glyphs, as SVG path data on a 24×24 grid.
 *
 * `search` is a circle plus a handle; `planner` a calendar; `intelligence` three bars;
 * `research` an open book; `settings` a gear simplified to a ring and a dot (a true gear
 * needs ~40 path commands and reads as mush at 20px); `help` a ringed question mark.
 *
 * ## Why the second group exists
 *
 * The analytical screens (Fee Quality, Volume by Price, Market Concentration) put an icon in
 * every card heading and every KPI card. Reusing the six navigation glyphs there would have
 * made a magnifying glass mean "liquidity" on one card and "Discover" in the rail, so the
 * vocabulary grew with the screens that needed it. Each addition is still one path on the
 * same grid and in the same 1.8 stroke, so the set stays visually one family.
 *
 * ## What these are *not* allowed to claim
 *
 * An icon is decoration on a heading that already carries a word, and every one of them is
 * `aria-hidden`. `shield` and `check` in particular must never be the only mark of a
 * verification: a shield beside "Fee Stability" does not say the fee is stable, and no
 * screen here uses one as a verdict.
 */
const PATHS: Readonly<Record<IconName, string>> = {
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm10 17-5.2-5.2",
  planner: "M4 6h16v14H4zM8 3v4M16 3v4M4 11h16",
  intelligence: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  research: "M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v14",
  settings:
    "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm0-6v2m0 14v2M3 12h2m14 0h2M5.6 5.6l1.4 1.4m10 10 1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4",
  help: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm-2.2 6.4a2.4 2.4 0 1 1 3.2 2.3c-.6.2-1 .8-1 1.4v.6M12 17h.01",
  /* A stack of coins: the fee-and-value vocabulary. */
  coins: "M4 7a8 3.2 0 1 0 16 0 8 3.2 0 1 0-16 0M4 7v10a8 3.2 0 0 0 16 0V7",
  percent: "M6 18 18 6M7.5 6a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm9 9a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z",
  shield: "M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6l-7-3Z",
  scale: "M12 4v16M6 20h12M4 9h16M8 9l-3 5a3 3 0 0 0 6 0L8 9Zm8 0-3 5a3 3 0 0 0 6 0l-3-5Z",
  droplet: "M12 3c3.5 4.5 6 7.6 6 10.5a6 6 0 0 1-12 0C6 10.6 8.5 7.5 12 3Z",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  bulb: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.5.4.8 1 .8 1.6V17h5.4v-1.5c0-.6.3-1.2.8-1.6A6 6 0 0 0 12 3Z",
  alert: "M12 4 2.5 20h19L12 4Zm0 5v6m0 3h.01",
  building: "M5 21V4h9v17M14 9h5v12M8 8h3M8 12h3M8 16h3M17 13h.01M17 17h.01M3 21h18",
  chart: "M3 17l6-6 4 4 8-8M21 7v5h-5",
  pie: "M21 12a9 9 0 1 1-9-9v9h9Z",
  check: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm-4 9 3 3 5-6",
  info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 5h.01M11 12h1v5h1",
  layers: "M12 3 3 8l9 5 9-5-9-5ZM3 13l9 5 9-5",
  /* A calendar: a series of days, for the coverage and depth figures. */
  calendar: "M4 6h16v14H4zM8 3v4M16 3v4M4 11h16",
  /* A clock: an hour of a day, for the hourly series. */
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4v5l3.5 2",
};

export type IconName =
  | "search"
  | "planner"
  | "intelligence"
  | "research"
  | "settings"
  | "help"
  | "coins"
  | "percent"
  | "shield"
  | "scale"
  | "droplet"
  | "grid"
  | "bulb"
  | "alert"
  | "building"
  | "chart"
  | "pie"
  | "check"
  | "info"
  | "layers"
  | "calendar"
  | "clock";

/**
 * One icon at the size its container sets.
 *
 * `stroke` is inherited from `currentColor` so an icon takes the colour of the label it
 * sits beside — muted for an idle item, forest for the active one, and the same value on
 * a forest field without a second rule.
 */
export function Icon({ name }: { readonly name: IconName }): ReactNode {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
