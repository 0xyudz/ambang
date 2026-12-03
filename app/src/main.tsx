import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App.js";
import "./styles/tokens.css";
import "./styles/app.css";
import "./styles/configurator.css";
import "./styles/result.css";
import "./styles/charts.css";
import "./styles/trust.css";

const container = document.getElementById("root");
if (container === null) throw new Error("index.html is missing #root.");

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
