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
 */
import { useState } from "react";

import { verifyCommandFor } from "../../verify-command.js";
import type { Receipt } from "../../../../application/build-receipt.js";

/** `sha256:` plus four hex characters: enough to recognise a hash in a list. */
const SHORT_HASH_CHARS = "sha256:".length + 4;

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

export function ReceiptFooter({ receipt }: { readonly receipt: Receipt }) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState<Copied>("none");
  const command = verifyCommand(receipt);

  return (
    <footer className="receipt">
      <div className="receipt__row">
        <span className="receipt__label">Receipt</span>
        <button
          type="button"
          className="receipt__hash mono"
          onClick={() => setExpanded((current) => !current)}
          aria-expanded={expanded}
          title={expanded ? "Show the short hash" : "Show the full hash"}
        >
          {expanded ? receipt.resultHash : shortHash(receipt.resultHash)}
        </button>
        <button
          type="button"
          className="receipt__copy"
          onClick={() => copy(receipt.resultHash, "hash", setCopied)}
        >
          Copy hash
        </button>
        <button type="button" className="receipt__copy" onClick={() => download(receipt, setCopied)}>
          Download receipt
        </button>
      </div>

      <div className="receipt__row">
        <span className="receipt__label">Check it yourself</span>
        <code className="receipt__command">{command}</code>
        <button type="button" className="receipt__copy" onClick={() => copy(command, "command", setCopied)}>
          Copy command
        </button>
      </div>

      <p className="receipt__note">{NOTE[copied]}</p>
    </footer>
  );
}

type Copied = "none" | "hash" | "command" | "downloaded" | "failed";

const NOTE: Readonly<Record<Copied, string>> = {
  none: "The receipt is recomputed from the committed snapshot on your own machine.",
  hash: "Hash copied.",
  command: "Command copied.",
  downloaded: "Receipt downloaded. Run the command beside it to check the hash.",
  failed: "This browser would not let the page copy or save. Select the text instead.",
};

function copy(text: string, which: "hash" | "command", report: (state: Copied) => void): void {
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
function download(receipt: Receipt, report: (state: Copied) => void): void {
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
