/**
 * The receipt footer: the hash, the file, and the command that re-derives it.
 *
 * ## Why the hash is abbreviated but never rounded
 *
 * `sha256:9c21…` is a prefix of the real digest, not a rounded one — the full 64
 * characters are one click away and one click from the clipboard. Printing the
 * whole digest inline would push the verify command off a narrow card, and a
 * *rounded* digest would be a string no verifier ever produces, which is worse
 * than no digest at all.
 *
 * ## Why there is a download button
 *
 * `scripts/verify.mjs` takes a receipt file. A judge reading a screenshot cannot
 * reconstruct one, and asking them to copy JSON out of a `<pre>` block is how a
 * verification path stops being used. So the card offers the exact bytes the
 * verifier expects, under the exact filename the printed command names.
 *
 * ## Why the command is complete and copy-pasteable
 *
 * A judge who has to guess the invocation has not been given a verification path.
 * The command names the script and the downloaded file, in the order the script
 * requires.
 *
 * It is `npm run verify -- <file>`, not the published-package form. The package is
 * private and unpublished, so an `npx` invocation asks the registry for a package
 * that is not there and the command never starts. The command a reader is told to
 * run has to be one that runs in the checkout they have;
 * `app/src/verify-command.ts` holds it so the footer, this line and the README
 * cannot drift apart.
 *
 * ## Why a legacy receipt is labelled here too (Phase 3.12 §8.1 P6)
 *
 * The page's own receipts are always v2 — it issues through `runSimulation`, which
 * requires an authorization — so a legacy receipt can only arrive from outside, for
 * example a file a reader downloaded before v2 existed and then re-opened. When one
 * does, the footer must not present it as a current result. P6 is explicit: legacy
 * verification output is labelled `legacy`, and the UI must not render a legacy
 * receipt as a current result.
 *
 * The label states the one thing that is true of every legacy receipt and false of
 * every v2 one: it carries no classification, because it was written before
 * classification existed. It does not say the numbers are wrong — a pinned legacy
 * receipt recomputes exactly — and it does not say they are authorized either.
 *
 * ## Why the note is a `role="status"` region
 *
 * Every control in this footer reports its outcome by rewriting that one paragraph:
 * "Hash copied.", "Receipt downloaded…", and on a browser with no `navigator.clipboard`,
 * "This browser would not let the page copy or save. Select the text instead." A
 * screen-reader user pressing "Copy hash" got no feedback at all, because a paragraph that
 * changes after the click is not announced — the failure message in particular told them
 * nothing, and the clipboard silently kept whatever was there before. `role="status"` is
 * polite rather than an alert: a successful copy is not an alarm, and it waits for a pause
 * instead of interrupting the button's own announcement.
 *
 * ## Why the hash button carries `aria-controls`
 *
 * It is a disclosure, so `aria-expanded` alone leaves a screen-reader user guessing what
 * changed. The target is the `<span>` inside the button whose text it swaps, which is
 * literally the region the control governs — not a second element invented for the
 * attribute's sake. A reference to an id that does not exist is worse than none at all
 * (WCAG 4.1.2), so the span is the only honest target here: the full digest is revealed in
 * place, exactly where the short one was.
 */
import { useId, useState } from "react";

import { verifyCommandFor } from "../../verify-command.js";
import type { Receipt } from "../../../../application/build-receipt.js";

/** `sha256:` plus four hex characters: enough to recognise a hash in a list. */
const SHORT_HASH_CHARS = "sha256:".length + 4;

/**
 * Whether this receipt predates the v2 contract.
 *
 * Read from the value's own shape rather than from a flag: `schema` is the
 * discriminator `readReceiptShape` uses, so a receipt is legacy here for the same
 * reason the verifier calls it legacy. A receipt with `schema` but no `authorization`
 * is malformed, not legacy, and this returns `false` for it — the verifier refuses it
 * before any label would matter.
 */
export function isLegacyReceipt(receipt: Receipt): boolean {
  return !Object.hasOwn(receipt, "schema");
}

/** The P6 label. One sentence, and only for a receipt that has no classification. */
const LEGACY_LABEL =
  "Legacy receipt: issued before the v2 contract. It records a computation, not a " +
  "pool classification, so it carries no authorization.";

/** The filename the download uses, and the name the command refers to. */
export function receiptFileName(receipt: Receipt): string {
  return `${receipt.resultId}.json`;
}

/** The command, built once so the copy button and the text cannot disagree. */
export function verifyCommand(receipt: Receipt): string {
  return verifyCommandFor(receiptFileName(receipt));
}

/** The digest, abbreviated but never rounded: a prefix of the real value. */
export function shortHash(hash: string): string {
  if (hash.length <= SHORT_HASH_CHARS) return hash;
  return `${hash.slice(0, SHORT_HASH_CHARS)}\u2026`;
}

/**
 * The P6 note, or nothing for a v2 receipt.
 *
 * Extracted so `ReceiptFooter` stays inside the function-size limit, and because the
 * condition is the whole of P6: a reader can see in one place exactly when the label
 * appears.
 */
function LegacyNote({ receipt }: { readonly receipt: Receipt }) {
  if (!isLegacyReceipt(receipt)) return null;

  return (
    <p className="receipt__note receipt__note--legacy" role="note">
      {LEGACY_LABEL}
    </p>
  );
}

export function ReceiptFooter({ receipt }: { readonly receipt: Receipt }) {
  const [copied, setCopied] = useState<Copied>("none");
  const command = verifyCommand(receipt);

  return (
    <footer className="receipt">
      <LegacyNote receipt={receipt} />
      <HashRow receipt={receipt} report={setCopied} />
      <CommandRow command={command} report={setCopied} />
      <p className="receipt__note" role="status">
        {NOTE[copied]}
      </p>
    </footer>
  );
}

/**
 * The digest row: the short hash, its disclosure, and the two things a reader can do with it.
 *
 * ## Why the disclosure state lives here
 *
 * `expanded` governs one element — the `<span>` inside the hash button — and nothing outside this
 * row reads it. Hoisting it into the footer would put a second piece of state in the component
 * that also owns the copy report, and the two would then be reset by the same re-render for no
 * reason.
 *
 * ## Why the id comes from `useId`
 *
 * The result page renders one footer today, but a second mount — a card repeated in a list, a
 * print view — would otherwise point both buttons at the same id, and `aria-controls` would then
 * describe the wrong element.
 */
function HashRow({ receipt, report }: { readonly receipt: Receipt; readonly report: Report }) {
  const [expanded, setExpanded] = useState(false);
  const digestId = useId();

  return (
    <div className="receipt__row">
      <span className="receipt__label">Receipt</span>
      <button
        type="button"
        className="receipt__hash mono"
        onClick={() => setExpanded((current) => !current)}
        aria-expanded={expanded}
        aria-controls={digestId}
        title={expanded ? "Show the short hash" : "Show the full hash"}
      >
        <span id={digestId}>{expanded ? receipt.resultHash : shortHash(receipt.resultHash)}</span>
      </button>
      <button
        type="button"
        className="receipt__copy"
        onClick={() => copy(receipt.resultHash, "hash", report)}
      >
        Copy hash
      </button>
      <button type="button" className="receipt__copy" onClick={() => download(receipt, report)}>
        Download receipt
      </button>
    </div>
  );
}

/**
 * The command row: the exact invocation, and a button that copies it.
 *
 * The command is passed in rather than rebuilt from the receipt, because `verifyCommand` is the
 * one place the filename and the script are joined — a second call here could produce a string
 * that differed from the one the download named.
 */
function CommandRow({ command, report }: { readonly command: string; readonly report: Report }) {
  return (
    <div className="receipt__row">
      <span className="receipt__label">Check it yourself</span>
      <code className="receipt__command">{command}</code>
      <button type="button" className="receipt__copy" onClick={() => copy(command, "command", report)}>
        Copy command
      </button>
    </div>
  );
}

type Copied = "none" | "hash" | "command" | "downloaded" | "failed";

/** How a control reports its outcome: it rewrites the footer's one live region. */
type Report = (state: Copied) => void;

const NOTE: Readonly<Record<Copied, string>> = {
  none: "The receipt is recomputed from the committed snapshot on your own machine.",
  hash: "Hash copied.",
  command: "Command copied.",
  downloaded: "Receipt downloaded. Run the command beside it to check the hash.",
  failed: "This browser would not let the page copy or save. Select the text instead.",
};

function copy(text: string, which: "hash" | "command", report: Report): void {
  // `navigator.clipboard` is absent on an insecure origin, and a silent failure
  // would leave the user pasting whatever was there before.
  if (typeof navigator === "undefined" || navigator.clipboard === undefined) {
    report("failed");
    return;
  }
  void navigator.clipboard
    .writeText(text)
    .then(() => report(which))
    .catch(() => report("failed"));
}

/**
 * The receipt, as a file, without a server.
 *
 * A `Blob` and an object URL keep the whole path in the browser: the receipt never
 * touches a backend, which matters because the product's claim is that nobody has
 * to trust one. Two-space indentation matches `adapters/storage/snapshot-writer.ts`
 * so the file is readable when a judge opens it.
 */
function download(receipt: Receipt, report: Report): void {
  if (typeof document === "undefined" || typeof URL.createObjectURL !== "function") {
    report("failed");
    return;
  }

  const blob = new Blob([`${JSON.stringify(receipt, null, 2)}\n`], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = receiptFileName(receipt);
  link.click();
  URL.revokeObjectURL(url);
  report("downloaded");
}
