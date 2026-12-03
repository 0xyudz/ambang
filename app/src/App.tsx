import { useEffect, useState } from "react";

import { Layout } from "./components/Layout.js";
import { ConfiguratorPage } from "./pages/configurator/ConfiguratorPage.js";
import { PoolPickerPage } from "./pages/pool-picker/PoolPickerPage.js";
import { ResultPage } from "./pages/result/ResultPage.js";

/**
 * A hash-based switch, not a router. The app has seven screens and no nested
 * routes; a dependency would add more surface than it removes.
 */
type Route =
  | { readonly name: "pools" }
  | { readonly name: "size"; readonly pool: string | null }
  | { readonly name: "result"; readonly query: string }
  | { readonly name: "curve" }
  | { readonly name: "rolling" }
  | { readonly name: "methodology" }
  | { readonly name: "judge-lab" };

const ROUTE_NAMES = [
  "pools",
  "size",
  "result",
  "curve",
  "rolling",
  "methodology",
  "judge-lab",
] as const;

type RouteName = (typeof ROUTE_NAMES)[number];

export function App() {
  const [hash, setHash] = useState(() => window.location.hash);

  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);

  return <Layout>{renderRoute(parseRoute(hash))}</Layout>;
}

function parseRoute(hash: string): Route {
  const [path = "", query = ""] = hash.replace(/^#\/?/, "").split("?");
  const name = path === "" ? "pools" : path;
  if (!isRouteName(name)) return { name: "pools" };
  if (name === "size") return { name, pool: new URLSearchParams(query).get("pool") };
  if (name === "result") return { name, query };
  return { name };
}

function isRouteName(value: string): value is RouteName {
  return (ROUTE_NAMES as readonly string[]).includes(value);
}

/** Every screen that is not built yet is one row here, not one `if` each. */
const PENDING: Readonly<
  Record<Exclude<RouteName, "pools" | "size" | "result">, { readonly title: string; readonly detail: string }>
> = {
  curve: { title: "Threshold curve", detail: "The threshold curve arrives after the result." },
  rolling: {
    title: "Rolling entry",
    detail: "The rolling entry distribution arrives after the result.",
  },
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
