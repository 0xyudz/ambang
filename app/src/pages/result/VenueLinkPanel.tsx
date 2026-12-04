/**
 * The "open this pool on its venue" panel.
 *
 * ## Why this is the last panel on the card
 *
 * Every panel above it qualifies a figure. This one does not — it is the handoff,
 * the place the reader leaves. Putting it earlier would invite a click before the
 * reader has met the qualifications, and a reader who leaves at the link never
 * learns what the resolution gap or the fee audit had to say.
 *
 * ## Why the link is a real anchor and not a button
 *
 * A button that called `window.open` would be a link that middle-click and
 * "copy address" could not see, and the whole point is that the reader can leave.
 * `rel="noreferrer"` because the venue has no business knowing where the reader
 * came from, and `target="_blank"` so the result card is still there when they
 * come back.
 *
 * ## Why the URL is printed as text as well as linked
 *
 * A judge reading a screenshot, or a reader whose browser blocks the popup, needs
 * the destination in a form they can copy. The anchor's own text is the URL, which
 * makes the two the same claim.
 */
import type { VenueLinkPanel as Panel } from "./venue-link-lines.js";

export function VenueLinkPanelView({ panel }: { readonly panel: Panel }) {
  return (
    <section className="venue-link" aria-labelledby="venue-link-heading">
      <h2 className="venue-link__heading" id="venue-link-heading">
        {panel.heading}
      </h2>
      <p className="venue-link__disclosure">{panel.disclosure}</p>

      {panel.url === null ? null : (
        <a className="venue-link__anchor" href={panel.url} target="_blank" rel="noreferrer">
          {panel.url}
        </a>
      )}

      <div className="venue-link__group" aria-label="Venue link">
        {panel.lines.map((line) => (
          <p
            key={line.key}
            className={
              line.kind === "missing" ? "venue-link__line venue-link__line--missing" : "venue-link__line"
            }
          >
            {line.text}
          </p>
        ))}
      </div>
    </section>
  );
}
