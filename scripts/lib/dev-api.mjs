/**
 * The development API layer: `/api/*` runs the real serverless handlers.
 *
 * ## Why this exists, and what its absence actually caused
 *
 * Measured on this repository before the fix:
 *
 *     curl.exe -i "http://localhost:5199/api/market/pool?network=solana&address=…"
 *     HTTP/1.1 200 OK
 *     Content-Type: text/javascript
 *     import { poolResponse } from "/application/market-api/bridge.ts";
 *     ...
 *
 * Vite has no `server.proxy` here, and a Vercel function is not a Vite route. So a
 * request to an API path fell through to Vite's own file resolution, which found
 * `api/market/pool.ts` **on disk** and served it as a module — a 200 carrying
 * JavaScript source. The browser's transport saw a 2xx whose body was neither
 * empty nor HTML nor JSON, classified it `other`, and every screen that reads
 * market data printed "The market service returned a response that is not JSON."
 *
 * That one missing layer is the whole of three separately-reported defects:
 * Research Passport, Historical Market Analysis, and Discover's live search. They
 * were never three bugs; they were one absent route table.
 *
 * ## Why it delegates instead of re-implementing
 *
 * This plugin contains **no** market logic. It resolves `/api/<route>` to the
 * `api/<route>.ts` file that Vercel already serves in production, loads it through
 * Vite's own SSR pipeline, and hands it a standard `Request`. The handler under
 * `api/` is unchanged, so `check-arch`'s api-delegation rule still holds and a
 * development response cannot diverge from a deployed one: both call the same
 * function with the same environment contract.
 *
 * The alternative — a proxy to a separate dev server — was rejected because it
 * would introduce a second process, a second port, and a second way for the
 * browser to be talking to something the developer did not expect. That is the
 * class of mistake this repository already paid for once.
 *
 * ## Why the environment is loaded here
 *
 * `api/market/*.ts` reads `process.env`, because that is what a Vercel function
 * receives. Vite loads `.env` into `import.meta.env` and **not** into
 * `process.env`, so without this step every development request would answer 503
 * "no CoinGecko API key" while a deployed instance worked. The values are copied
 * into `process.env` and never logged, echoed, or placed in a response.
 *
 * ## What lives where
 *
 * Routing, the environment copy and the header rules are pure and live in
 * `dev-api-internals.mjs`, where `tests/unit/scripts/dev-api.test.ts` drives them. This
 * file owns only the Vite plugin and the node socket.
 */
import { loadEnv } from "vite";

import {
  SKIP_HEADERS,
  copyEnvironment,
  isApiRequest,
  messageOf,
  routeFileOf,
} from "./dev-api-internals.mjs";

export function devApi() {
  return {
    name: "ambang-dev-api",
    /** Serve only. A build has no dev server, and production has real functions. */
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (!isApiRequest(request)) return next();

        void dispatch(server, request, response).catch((error) => {
          sendJson(response, 500, {
            ok: false,
            error: `The development API layer failed: ${messageOf(error)}`,
          });
        });
      });
    },
  };
}

/**
 * Loads the API module, calls its handler, and writes the answer.
 *
 * `ssrLoadModule` is what makes this the *real* handler: it runs the module
 * through Vite's transform so the `.js` specifiers every file uses resolve to
 * their `.ts` neighbours, exactly as the test runner does. A plain `import()`
 * would fail on the first hop.
 *
 * Each route exports `{ fetch }`, the shape Vercel recognises as a Web handler.
 * A bare default function is treated as the legacy Node `(req, res)` signature,
 * so Vercel calls it with an `IncomingMessage` and ignores the returned
 * `Response` — in production that request hangs instead of answering. This
 * loader accepts only the `fetch` shape, so the same mistake fails in dev.
 */
async function dispatch(server, request, response) {
  const routeFile = routeFileOf(server.config.root, request.url);
  if (routeFile === null) {
    sendJson(response, 404, { ok: false, error: "No API route is served at this address." });
    return;
  }

  copyEnvironment(server.config, loadEnv(server.config.mode, server.config.envDir ?? server.config.root, ""));
  const loaded = await server.ssrLoadModule(routeFile);
  const handler = loaded.default?.fetch;
  if (typeof handler !== "function") {
    sendJson(response, 500, {
      ok: false,
      error: "That API route does not export the Vercel fetch handler.",
    });
    return;
  }

  await writeResponse(response, await handler(await toRequest(request)));
}

/** The node request as the standard `Request` the handlers are written against. */
async function toRequest(request) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (typeof value === "string") headers.set(name, value);
    else if (Array.isArray(value)) headers.set(name, value.join(", "));
  }

  const body = await bodyOf(request);
  const init = { method: request.method ?? "GET", headers, ...(body === null ? {} : { body }) };

  return new Request(`http://${request.headers.host ?? "dev.local"}${request.url ?? "/"}`, init);
}

/** The request body, or `null` when there is none. `duplex` is required for a stream. */
async function bodyOf(request) {
  if (request.method === "GET" || request.method === "HEAD") return null;

  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  if (chunks.length === 0) return null;

  return new Blob([Buffer.concat(chunks)]);
}

/** Writes a handler's `Response` to the node socket. */
async function writeResponse(response, answer) {
  response.statusCode = answer.status;

  answer.headers.forEach((value, name) => {
    if (!SKIP_HEADERS.has(name.toLowerCase())) response.setHeader(name, value);
  });

  const bytes = Buffer.from(await answer.arrayBuffer());
  response.setHeader("content-length", String(bytes.length));
  response.end(bytes);
}

/** A JSON error body, so a failure is still machine-readable. */
function sendJson(response, status, body) {
  if (response.headersSent) {
    response.end();
    return;
  }

  const text = JSON.stringify(body);
  response.statusCode = status;
  response.setHeader("content-type", "application/json; charset=utf-8");
  response.setHeader("cache-control", "no-store");
  response.setHeader("content-length", String(Buffer.byteLength(text)));
  response.end(text);
}
