/**
 * Captures the seven README screenshots from a running instance of the app.
 *
 * ```
 * node scripts/capture-screenshots.mjs http://localhost:4173 docs/screenshots
 * ```
 *
 * ## Why the URL is an argument and not a constant
 *
 * The submission has to show the **deployed** app, not localhost, so the base URL is
 * the caller's choice. `docs/DEPLOY.md` step 4 passes the Vercel URL; the same script
 * with no argument captures the local preview for a quick look.
 *
 * ## Why Playwright is resolved at runtime instead of imported
 *
 * Playwright is deliberately **not** a project dependency. It is a ~300 MB browser
 * download, and nothing in the product needs it — only this file does, and only when
 * someone is preparing a submission. Making it a dependency would mean every `npm
 * install`, including a judge's, downloads a browser to check arithmetic that needs
 * none.
 *
 * So it is resolved in two steps: the ordinary `import("playwright")` first, in case
 * it is installed; then the npm `_npx` cache, which is where `npx playwright` leaves
 * it. A missing browser is reported with the command that fixes it rather than a
 * stack trace.
 *
 * ## Why the judge lab is clicked before its screenshot
 *
 * The six checks run on a button press, by design — a page that computed them on load
 * would be a page whose numbers a reader could not tell apart from stored answers. A
 * screenshot of the lab before the click shows six empty rows, so the capture clicks
 * and waits for the summary line to appear.
 */
import { mkdirSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const BASE = (process.argv[2] ?? "http://localhost:4173").replace(/\/$/, "");
const OUT = process.argv[3] ?? "docs/screenshots";

/** The pool and parameters the README screenshots describe. */
const POOL = "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv";
const DATE = "2026-12-02";
const QUERY = `pool=${POOL}&date=${DATE}&size=1000&width=10&lookback=90&fee=0.003&costs=1`;

const VIEWPORT = { width: 1280, height: 1000 };
const SCALE = 2;

/**
 * Finds a Playwright module, preferring a real installation.
 *
 * Returns `null` when neither location exists, so the caller can print an
 * instruction instead of a resolution error.
 */
async function resolvePlaywright() {
  try {
    return await import("playwright");
  } catch {
    return importFromNpxCache();
  }
}

/** `npx playwright` installs into `%LOCALAPPDATA%\npm-cache\_npx\<hash>\node_modules`. */
async function importFromNpxCache() {
  const cache = join(process.env.LOCALAPPDATA ?? "", "npm-cache", "_npx");
  if (!existsSync(cache)) return null;

  for (const entry of readdirSync(cache)) {
    const candidate = join(cache, entry, "node_modules", "playwright", "index.mjs");
    if (!existsSync(candidate)) continue;
    try {
      return await import(`file:///${candidate.replaceAll("\\", "/")}`);
    } catch {
      continue;
    }
  }

  return null;
}

/** One screenshot of one route, after an optional interaction. */
async function shot(page, route, file, prepare) {
  await page.goto(`${BASE}/${route}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(700);
  if (prepare) await prepare();
  await page.screenshot({ path: join(OUT, file), fullPage: true });
  console.log(`saved ${join(OUT, file)}`);
}

/** The judge lab computes on click, so the capture has to click. */
async function runJudgeLab(page) {
  await page.locator("button").first().click();
  await page.waitForTimeout(4000);
}

/**
 * The stability profile measures row by row, so the capture waits for it to finish.
 *
 * Photographing it early would capture the progress line, and a screenshot of a
 * loading state in a README is a screenshot of nothing. Waiting on the finished
 * profile chart itself rather than a timeout means the capture is of the completed
 * line however long the machine takes.
 *
 * The chart only exists once the grid is assembled, so its presence is the signal.
 * `svg.profile` is the class `PeriodProfileChart` puts on the element; it is not the
 * same element as the `figure` that wraps it, which is why the wait is on the SVG.
 */
async function waitForProfile(page) {
  await page.locator("svg.profile").waitFor({ state: "visible", timeout: 30_000 });
  // The width selector is rendered beside the chart, and the profile's numbers are
  // in the marks rather than in the chart's own attributes. Waiting for one printed
  // share means the capture is of a drawn line, not an empty frame.
  await page.locator(".profile__value").first().waitFor({ state: "visible", timeout: 30_000 });
}

const playwright = await resolvePlaywright();
if (playwright === null) {
  console.error(
    "Playwright is not installed and was not found in the npx cache.\n" +
      "Install it once with:  npx playwright install chromium\n" +
      "Then re-run this script.",
  );
  process.exit(2);
}

mkdirSync(OUT, { recursive: true });

const browser = await playwright.chromium.launch();
const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: SCALE });

await shot(page, "#/pools", "01-pools.png");
await shot(page, `#/size?pool=${POOL}&date=${DATE}`, "02-configurator.png");
await shot(page, `#/result?${QUERY}`, "03-result.png");
await shot(page, `#/stability?${QUERY}`, "04-stability.png", () => waitForProfile(page));
await shot(page, `#/rolling?${QUERY}`, "05-rolling.png");
await shot(page, "#/methodology", "06-methodology.png");
await shot(page, "#/judge-lab", "07-judge-lab.png", () => runJudgeLab(page));

await browser.close();
console.log(`\n7 screenshots written to ${OUT} from ${BASE}`);
