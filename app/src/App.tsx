import { useEffect, useState } from "react";

import { Layout } from "./components/Layout.js";
import { ConfiguratorPage } from "./pages/configurator/ConfiguratorPage.js";
import { JudgeLabPage } from "./pages/judge-lab/JudgeLabPage.js";
import { MethodologyPage } from "./pages/methodology/MethodologyPage.js";
import { PoolPickerPage } from "./pages/pool-picker/PoolPickerPage.js";
import { ResultPage } from "./pages/result/ResultPage.js";
import { RollingEntryPage } from "./pages/rolling-entry/RollingEntryPage.js";
import { StabilityPage } from "./pages/stability/StabilityPage.js";
import { parseRoute } from "./routes.js";
import type { Route } from "./routes.js";

/**
 * The screen switch.
 *
 * A hash-based switch, not a router: the app has seven screens and no nested routes,
 * so a dependency would add more surface than it removes. The parser lives in
 * `routes.ts` because a `.tsx` module exporting both a component and a function
 * breaks React Fast Refresh, and because "an unknown hash lands on the picker" is a
 * claim worth testing without React.
 *
 * Every branch is now a real screen. The `PENDING` table this function used to end
 * with is gone with its last two entries, which is the intended shape: a placeholder
 * map that outlives the placeholders is a map nobody updates.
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

function renderRoute(route: Route) {
  if (route.name === "pools") return <PoolPickerPage />;
  if (route.name === "size") return <ConfiguratorPage pool={route.pool} />;
  if (route.name === "result") return <ResultPage query={route.query} />;
  if (route.name === "stability") return <StabilityPage query={route.query} />;
  if (route.name === "rolling") return <RollingEntryPage query={route.query} />;
  if (route.name === "methodology") return <MethodologyPage />;

  return <JudgeLabPage />;
}