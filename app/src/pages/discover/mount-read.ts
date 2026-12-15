/**
 * The "read once on arrival" guard both live hooks share.
 *
 * ## Why this is a function and not an effect body
 *
 * `main.tsx` renders under `StrictMode`, which mounts, unmounts and re-mounts every
 * component in development, running each effect twice. A naive effect would spend two
 * metered CoinGecko calls for one page view, and the second would be invisible because
 * the first response had already arrived.
 *
 * The guard cannot be observed from a test: there is no DOM environment in this
 * repository, and `renderToStaticMarkup` never runs effects. So the effect's whole body
 * is this call, which a test can invoke twice with the same mutable cell to reproduce
 * the StrictMode double-run.
 *
 * ## Why it is generic and shared
 *
 * Two hooks now read a list on arrival — the feeds and the discovery lists — and they
 * take different request shapes. Duplicating the guard would mean two chances to drop
 * it, and the failure is silent and costs money. `T` is the request the hook sends.
 *
 * `asked` is the ref's mutable cell rather than the ref itself, so a test can pass
 * `{ current: false }` without React.
 */
export function runMountRead<T>(
  initial: T | null,
  asked: { current: boolean },
  load: (value: T) => void,
): void {
  if (initial === null || asked.current) return;
  asked.current = true;
  load(initial);
}
