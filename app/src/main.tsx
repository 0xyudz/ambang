import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App.js";
import "./styles/tokens.css";
import "./styles/system.css";
import "./styles/card.css";
import "./styles/app.css";
import "./styles/discover.css";
import "./styles/intelligence.css";
import "./styles/configurator.css";
import "./styles/result.css";
import "./styles/exit.css";
import "./styles/basis.css";
import "./styles/research.css";
import "./styles/pool-logos.css";
import "./styles/charts.css";
import "./styles/trust.css";

const container = document.getElementById("root");
if (container === null) throw new Error("index.html is missing #root.");

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
