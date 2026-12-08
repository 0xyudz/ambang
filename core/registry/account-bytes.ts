/**
 * Account bytes, decoded strictly, because R22 and R23 measure them.
 *
 * ## Why not `Buffer` or `atob`
 *
 * `core/` may not import `node:buffer`, and `atob` is a host global whose
 * leniency differs between engines: some implementations accept missing padding,
 * some ignore whitespace, and none guarantees the same byte count for the same
 * string across versions. R22 compares a **length** and R23 compares **eight
 * bytes**, so a decoder that disagrees with another decoder by one byte turns a
 * structural check into a coin flip.
 *
 * So this file decodes, and it is the only decoder. A string it cannot decode is
 * `null`, and the rule that needed bytes refuses by name rather than comparing
 * against a guess.
 *
 * ## Why the alphabet is checked before decoding
 *
 * `atob("!!!")` throws; a hand-rolled decoder that skips validation would return
 * `[]` and R22 would then compare a fabricated length of zero. Refusing to decode
 * is the only answer that cannot be mistaken for a measurement.
 */

/** Four-character groups, with padding only in the final group. */
const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

/** The six-bit value of one base64 character. Only called on validated text. */
function sextet(character: string): number {
  const code = character.charCodeAt(0);
  if (code >= 65 && code <= 90) return code - 65;
  if (code >= 97 && code <= 122) return code - 71;
  if (code >= 48 && code <= 57) return code + 4;
  return character === "+" ? 62 : 63;
}

/**
 * The bytes `text` encodes, or `null` when it is not valid base64.
 *
 * An empty string decodes to zero bytes. That is a real measurement — a
 * zero-length account — and R22 will refuse it against any real `layout.space`.
 */
export function decodeBase64(text: string): readonly number[] | null {
  if (!BASE64.test(text)) return null;

  const body = text.replace(/=+$/, "");
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;

  for (let index = 0; index < body.length; index += 1) {
    buffer = ((buffer << 6) | sextet(body.charAt(index))) & 0xffffff;
    bits += 6;
    if (bits < 8) continue;
    bits -= 8;
    bytes.push((buffer >> bits) & 0xff);
  }

  return bytes;
}

/**
 * The first `count` bytes as lowercase hex, for R23's discriminator comparison.
 *
 * Returns `null` when the account is shorter than `count`: a truncated account
 * has no discriminator, and comparing a short hex string to a layout's would
 * report a mismatch where the honest answer is "there are not eight bytes".
 */
export function hexPrefix(bytes: readonly number[], count: number): string | null {
  if (bytes.length < count) return null;

  return bytes
    .slice(0, count)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
