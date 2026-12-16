/**
 * Captures the four README screenshots from a running instance of the app.
 *
 * ```
 * node scripts/capture-screenshots.mjs
 * node scripts/capture-screenshots.mjs http://localhost:5173 docs/screenshots
 * ```
 *
 * ## Why four shots
 *
 * The README uses one capture per working area: Discover, the Planner live
 * estimate, Intelligence and the Pool Risk Passport. Four is enough to show the
 * current UI without turning the README into a gallery, and every file this
 * script writes is referenced there. The previous UI's captures were deleted.
 *
 * ## Why the default is the deployed URL
 *
 * The README describes the product as a reader meets it, so the screenshots are
 * taken from the deployment by default. The base URL stays an argument because
 * the same script has to be able to photograph a local build.
 *
 * ## Why Playwright is resolved at runtime instead of imported
 *
 * Playwright is deliberately **not** a project dependency. It is a ~300 MB
 * browser download, and nothing in the product needs it — only this file does,
 * and only when someone is preparing a submission. Making it a dependency would
 * mean every `npm install`, including a judge's, downloads a browser to check
 * arithmetic that needs none.
 *
 * So it is resolved in two steps: the ordinary `import("playwright")` first, in
 * case it is installed; then the npm `_npx` cache, which is where
 * `npx playwright` leaves it. A missing browser is reported with the command
 * that fixes it rather than a stack trace.
 *
 * ## Why every shot waits on content rather than on a timeout
 *
 * A screenshot of a loading state in a README is a screenshot of nothing. The
 * deployed market routes are serverless and cold-start, so a fixed sleep is
 * either too short on a cold instance or wasted on a warm one. Each shot waits
 * for the element that only exists once the data has arrived, and the wait is
 * generous.
 *
 * ## Why one shot clicks
 *
 * The live estimate does not exist until the reader asks for it: it is behind
 * `Run live estimate`. That card is the point of the screen, so the capture
 * performs the click and then waits for the `LIVE ESTIMATE — NO RECEIPT` label.
 */
import { mkdirSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const BASE = (process.argv[2] ?? "https://ambang-gilt.vercel.app").replace(/\/$/, "");
const OUT = process.argv[3] ?? "docs/screenshots";

/** A committed pool: Orca SOL/USDC, the pool the README examples describe. */
const COMMITTED = "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE";

/**
 * A live-only pool: cbBTC/USDC on Orca.
 *
 * It is not in the committed catalogue, so `#/size?pool=` opens on a live
 * CoinGecko reading and offers the live estimate — the one path on the
 * deployment that produces engine output without a receipt.
 */
const LIVE = "HxA6SKW5qA4o12fjVgTpXdq2YnZ5Zv1s7SB4FFomsyLM";

const VIEWPORT = { width: 1600, height: 1000 };
const WAIT = 90_000;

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

/**
 * Launches Chromium, preferring the browser Playwright manages.
 *
 * The bundled download is used when it is present; a machine that only has
 * Chrome installed falls back to that channel rather than failing the capture.
 */
async function launch(chromium) {
  try {
    return await chromium.launch();
  } catch {
    return await chromium.launch({ channel: "chrome" });
  }
}

/** One screenshot of one route, after an optional interaction. */
async function shot(page, { route, file, wait, act }) {
  await page.goto(`${BASE}/${route}`, { waitUntil: "domcontentloaded", timeout: WAIT });
  await wait();
  if (act) await act();
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(OUT, file) });
  console.log(`saved ${file}  (${route})`);
}

/** The heading a screen prints, once the route has resolved to that screen. */
function heading(page, name) {
  return () => page.getByRole("heading", { name, level: 1 }).waitFor({ timeout: WAIT });
}

/**
 * Discover: the live ranking table is the signal.
 *
 * The screen renders its header immediately and its rows once the bridge
 * answers, so the row is what proves the capture is of data rather than of the
 * shell.
 */
function discoverReady(page) {
  return async () => {
    await page.locator("tbody tr").first().waitFor({ timeout: WAIT });
    await page.getByText("Pools shown").first().waitFor({ timeout: WAIT });
  };
}

/**
 * The live estimate, on a pool with no committed snapshot.
 *
 * The button is the door; the card behind it carries the
 * `LIVE ESTIMATE — NO RECEIPT` label that distinguishes it from a receipted
 * run. The capture waits for that label and scrolls the card into frame,
 * because the card renders below the form.
 */
function liveEstimate(page) {
  return {
    act: async () => {
      const run = page.getByRole("button", { name: /Run live estimate/i }).first();
      await run.waitFor({ timeout: WAIT });
      await run.click();
      await page.getByText("LIVE ESTIMATE — NO RECEIPT").first().waitFor({ timeout: WAIT });
      await page.locator(".live-estimate").first().scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
    },
  };
}

/** Intelligence landing: the three status cards above the KPI row. */
function intelligenceReady(page) {
  return async () => {
    await heading(page, "Intelligence")();
    await page.getByText("Data availability").first().waitFor({ timeout: WAIT });
  };
}

/**
 * The committed passport is the slowest screen on the deployment.
 *
 * It resolves through the pool bridge and only then reads the committed record,
 * so the capture waits for the identity table — the first block that needs the
 * record — rather than for the heading, which is the pool's name and renders
 * early.
 */
function passportReady(page) {
  return async () => {
    await page.getByText("Pool Identity").first().waitFor({ timeout: WAIT });
    await page.getByText("Data Coverage").first().waitFor({ timeout: WAIT });
  };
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

const browser = await launch(playwright.chromium);
const context = await browser.newContext({ viewport: VIEWPORT, locale: "en-US", timezoneId: "UTC" });
const page = await context.newPage();

// Warm the serverless functions once: the first cold read of each route can take
// several seconds, and every capture after this one is measured on a warm instance.
await page.goto(`${BASE}/#/discover`, { waitUntil: "domcontentloaded", timeout: WAIT });
await page.locator("tbody tr").first().waitFor({ timeout: WAIT }).catch(() => {});

await shot(page, { route: "#/discover", file: "01-discover.png", wait: discoverReady(page) });

await shot(page, {
  route: `#/size?pool=${LIVE}`,
  file: "03-planner-live-estimate.png",
  wait: heading(page, "Size the position"),
  ...liveEstimate(page),
});

await shot(page, {
  route: `#/intelligence?pool=${COMMITTED}`,
  file: "04-intelligence.png",
  wait: intelligenceReady(page),
});

await shot(page, {
  route: `#/research-passport/${COMMITTED}`,
  file: "10-research-passport.png",
  wait: passportReady(page),
});

await browser.close();
console.log(`\n4 screenshots written to ${OUT} from ${BASE}`);
