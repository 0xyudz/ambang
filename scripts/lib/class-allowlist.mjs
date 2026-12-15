/**
 * Known class names that TSX applies and no stylesheet defines.
 *
 * ## Why an allowlist exists at all
 *
 * The honest answer to "why does this class have no rule" is sometimes "because
 * it does not need one" — a purely semantic hook, or a class that only ever
 * appears alongside a styled sibling. Without somewhere to record that, the
 * checker would carry a permanent red list, which is the fastest way to make a
 * checker useless.
 *
 * ## Why it is empty right now
 *
 * Every one of the 46 classes the audit reports at Phase 10.6.1 is a real
 * defect: a component applies a class and no stylesheet ever caught up. None of
 * them is a semantic-only hook. So the truthful list is empty, and this comment
 * is here to say that the emptiness is a finding, not an oversight. They are
 * fixed in later tiers, not excused here.
 *
 * ## Why every entry must name an owner and a reason
 *
 * An allowlist is a place defects go to be forgotten. Requiring `owner` and
 * `reason` means an entry is a decision someone made, not a default. The audit
 * makes the list self-cleaning in both directions: an entry for a class nothing
 * applies is reported as stale, and an entry for a class that *does* have a rule
 * is reported as obsolete — the second matters because a written claim that a
 * class is unstyled is false, and would hide the defect if the rule were deleted.
 *
 * ## Why D-3 and D-4 are deliberately NOT in this list
 *
 * `.discover-list` and `.discover-list__item` are real, measured defects
 * (Phase 10.5, D-3): they are the reason this audit exists. Excusing them would
 * make the audit pass on the very defect it was built to catch, and would leave
 * a 40px-indented disc marker on the product's primary search results. They
 * stay failures until Tier 2 replaces them with `.pool-list`.
 */

/**
 * @typedef {object} ClassExcuse
 * @property {string} className The class token exactly as written in TSX.
 * @property {string} owner Where it lives, so the reader can judge the excuse.
 * @property {string} reason Why having no rule is correct rather than a defect.
 */

/** @type {readonly ClassExcuse[]} */
export const CLASS_ALLOWLIST = [];
