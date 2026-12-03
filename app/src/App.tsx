import { useEffect, useState } from "react";

import { Layout } from "./components/Layout.js";
import { ConfiguratorPage } from "./pages/configurator/ConfiguratorPage.js";
import { PoolPickerPage } from "./pages/pool-picker/PoolPickerPage.js";
import { RangeCurvePage } from "./pages/range-curve/RangeCurvePage.js";
import { ResultPage } from "./pages/result/ResultPage.js";
import { RollingEntryPage } from "./pages/rolling-entry/RollingEntryPage.js";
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
 */
export function App() {
  const [hash, setHash] = useState(() => window.location.hash);

  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);

  return <Layout>{renderRoute(parseRoute(hash))}</Layout>;
}

/** Every screen that is not built yet is one row here, not one `if` each. */
const PENDING: Readonly<
  Record<"methodology" | "judge-lab", { readonly title: string; readonly detail: string }>
> = {
  methodology: {
    title: "Methodology",
    detail: "Formulas, assumptions and limits will be written here.",
  },
  "judge-lab": { title: "Judge Lab", detail: "Six checks will live here." },
};

function renderRoute(route: Route) {
  if (route.name === "pools") return <PoolPickerPage />;
  if (route.name === "size") return <ConfiguratorPage pool={route.pool} />;
  if (route.name === "result") return <ResultPage query={route.query} />;
  if (route.name === "curve") return <RangeCurvePage query={route.query} />;
  if (route.name === "rolling") return <RollingEntryPage query={route.query} />;

  const pending = PENDING[route.name];
  return <Placeholder title={pending.title} detail={pending.detail} />;
}

function Placeholder({ title, detail }: { readonly title: string; readonly detail: string }) {
  return (
    <section className="placeholder">
      <h1>{title}</h1>
      <p>{detail}</p>
      <p className="placeholder__note">This screen arrives in a later session.</p>
    </section>
  );
}
