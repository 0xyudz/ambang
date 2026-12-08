/**
 * The shared loading indicator.
 *
 * ## Why three dots and not a spinner
 *
 * A spinner is a large rotating element that says "wait" without saying what for. Three
 * phosphor dots beside the sentence that names what is being read say both, and they stay
 * small enough that a 200ms load does not flash a hole in the layout.
 *
 * ## Why it is a live region
 *
 * A screen reader user gets no visual cue at all, so the sentence has to be announced
 * once when it appears. `role="status"` is polite: it waits for a pause rather than
 * interrupting whatever the reader is already hearing.
 *
 * ## Why the dots are `aria-hidden`
 *
 * They carry no information the sentence does not. Announcing "dot, dot, dot" before
 * "Reading the catalogue" would be noise.
 */
import type { ReactNode } from "react";

export function Loading({ children }: { readonly children: ReactNode }) {
  return (
    <p className="ui-loading" role="status">
      <span className="ui-loading__dots" aria-hidden="true">
        <span className="ui-loading__dot" />
        <span className="ui-loading__dot" />
        <span className="ui-loading__dot" />
      </span>
      {children}
    </p>
  );
}
