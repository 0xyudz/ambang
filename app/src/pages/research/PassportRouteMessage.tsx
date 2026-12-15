/**
 * The two sentence-shaped states a passport route can land on.
 *
 * ## Why these are one component and not two
 *
 * "This link names no pool" and "the catalogue could not be read" are different findings
 * with the same shape: a heading, a sentence, and a way back to Research. Writing them once
 * means they cannot drift in tone, and the difference between them stays where it belongs —
 * in the words, which the caller supplies.
 *
 * ## Why it now delegates to the module shell
 *
 * The shape it describes *is* the shell: crumb, title, lede, way back. Holding a second copy
 * of that here is how the passport's own header came to disagree with the other three
 * modules about whether the module name was an eyebrow or a crumb.
 */
import { ResearchBack, ResearchModuleShell } from "./ResearchShell.js";

export function PassportRouteMessage({
  module = "Pool Risk Passport",
  title,
  lede,
}: {
  /** The module this route belongs to. Defaults to the Passport, the only caller. */
  readonly module?: string;
  readonly title: string;
  readonly lede: string;
}) {
  return (
    <ResearchModuleShell module={module} title={title} lede={lede}>
      <ResearchBack />
    </ResearchModuleShell>
  );
}
