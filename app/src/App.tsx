import { useEffect, useState } from "react";
import type { ReactElement } from "react";

import { Layout } from "./components/Layout.js";
import { ConfiguratorPage } from "./pages/configurator/ConfiguratorPage.js";
import { DiscoverPage } from "./pages/discover/DiscoverPage.js";
import { PoolDetailPage } from "./pages/discover/PoolDetailPage.js";
import { ConcentrationPage } from "./pages/intelligence/concentration/ConcentrationPage.js";
import { CoveragePage } from "./pages/intelligence/coverage/CoveragePage.js";
import { FeeQualityPage } from "./pages/intelligence/fee-quality/FeeQualityPage.js";
import { IntelligencePage } from "./pages/intelligence/IntelligencePage.js";
import { VolumePage } from "./pages/intelligence/volume/VolumePage.js";
import { JudgeLabPage } from "./pages/judge-lab/JudgeLabPage.js";
import { MethodologyPage } from "./pages/methodology/MethodologyPage.js";
import { PlannerPage } from "./pages/planner/PlannerPage.js";
import { PoolRiskPassportPage } from "./pages/research/PoolRiskPassportPage.js";
import { HistoricalMarketAnalysisPage } from "./pages/research/HistoricalMarketAnalysisPage.js";
import { CrossVenueIntelligencePage } from "./pages/research/CrossVenueIntelligencePage.js";
import { StrategyAutopsyPage } from "./pages/research/StrategyAutopsyPage.js";
import { ResearchPage } from "./pages/research/ResearchPage.js";
import { ResultPage } from "./pages/result/ResultPage.js";
import { RollingEntryPage } from "./pages/rolling-entry/RollingEntryPage.js";
import { StabilityPage } from "./pages/stability/StabilityPage.js";
import { parseRoute } from "./routes.js";
import type { Route } from "./routes.js";

/**
 * The screen switch.
 *
 * A hash-based switch, not a router: the app has a fixed set of screens and no nested
 * routes, so a dependency would add more surface than it removes. The parser lives in
 * `routes.ts` because a `.tsx` module exporting both a component and a function breaks
 * React Fast Refresh, and because "an unknown hash lands on Discover" is a claim worth
 * testing without React.
 *
 * ## Why the four areas and their screens are both here
 *
 * The header offers four areas; the switch serves eleven routes. A landing page is a real
 * screen with a real job — saying what the area is for and which of its screens the pool
 * in context can actually open — so it is a route of its own rather than a menu that
 * expands in place. Every area landing page and every screen inside it stays directly
 * addressable, which is what keeps a link in a chat message working.
 */
export function App() {
  const [hash, setHash] = useState(() => window.location.hash);

  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);

  const route = parseRoute(hash);

  return (
    <Layout currentRoute={route.name}>
      {renderRoute(route)}
    </Layout>
  );
}

/**
 * The screen for a route, in two groups.
 *
 * Split because eleven branches is past what one reader can hold, and because the split
 * is real: four of these routes are the areas' landing pages, which take no arguments,
 * and the rest are the screens that do. `renderRoute` cannot silently drop a route,
 * because the second group's last line is a total fallback rather than a `null`.
 */
function renderRoute(route: Route) {
  return renderLanding(route) ?? renderWork(route);
}

/** The four area landing pages. `null` when the route is not one of them. */
function renderLanding(route: Route): ReactElement | null {
  if (route.name === "discover") return <DiscoverPage />;
  if (route.name === "planner") return <PlannerPage />;
  if (route.name === "intelligence") return <IntelligencePage query={route.query} />;
  if (route.name === "research") return <ResearchPage />;

  return null;
}

/**
 * Every route that is not a landing page.
 *
 * ## Why this is a chain of three groups rather than one long list
 *
 * Two of the screens below are families, not routes: four research workspaces and four
 * Intelligence sub-screens, each needing a pool or a query rather than only a component name.
 * Listing all of them here would put fourteen branches in one function, which is past what a
 * reader can hold and past the complexity budget — a signal that it was answering two questions
 * ("which family is this" and "which other screen is it"). So each family answers for itself and
 * `renderOther` holds the routes that are simply themselves.
 *
 * The order matters only in that each family declines routes it does not own; no route is
 * claimed twice, because the route union names each one once.
 */
function renderWork(route: Route) {
  return renderResearch(route) ?? renderIntelligence(route) ?? renderOther(route);
}

/**
 * The routes that are one component each.
 *
 * The last line is the judge lab, which is the only route left once the families and these six
 * are named — so the fallback is exhaustive rather than a guess.
 */
function renderOther(route: Route) {
  if (route.name === "pool") return <PoolDetailPage pool={route.pool} />;
  if (route.name === "size") return <ConfiguratorPage pool={route.pool} />;
  if (route.name === "result") return <ResultPage query={route.query} />;
  if (route.name === "stability") return <StabilityPage query={route.query} />;
  if (route.name === "rolling") return <RollingEntryPage query={route.query} />;
  if (route.name === "methodology") return <MethodologyPage />;

  return <JudgeLabPage />;
}

/**
 * One of the four Intelligence sub-screens, or `null` when this route is a different screen.
 *
 * They are separate from `renderLanding` because none of them is a landing page: each takes
 * the same locator the landing page does and measures one pool. They are separate from the
 * rest of `renderWork` for the same reason the research screens are — one function answering
 * "which of these four" and "which other screen" is over the complexity budget, and the two
 * are genuinely different questions.
 */
function renderIntelligence(route: Route) {
  if (route.name === "intelligence-concentration") {
    return <ConcentrationPage query={route.query} />;
  }
  if (route.name === "intelligence-fees") return <FeeQualityPage query={route.query} />;
  if (route.name === "intelligence-volume") return <VolumePage query={route.query} />;
  if (route.name === "intelligence-coverage") return <CoveragePage query={route.query} />;

  return null;
}

/**
 * One of the four research workspaces, or `null` when this route is a different screen.
 *
 * None of them takes a way back any more: each renders its own crumb and footer link to
 * `#/research`, so the control works on a cold load from a bookmark and does not need a
 * callback threaded through the router. That is why `backToResearch` is gone.
 */
function renderResearch(route: Route) {
  if (route.name === "research-passport") return <PoolRiskPassportPage pool={route.pool} />;
  if (route.name === "research-historical") {
    return <HistoricalMarketAnalysisPage poolAddress={route.pool} />;
  }
  if (route.name === "research-cross-venue") {
    return <CrossVenueIntelligencePage pool={route.pool} />;
  }
  if (route.name === "research-strategy-autopsy") {
    return <StrategyAutopsyPage query={route.query} />;
  }

  return null;
}
