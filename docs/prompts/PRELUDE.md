Read `AGENTS.md` first. Then read only the brief files named in the session prompt below.
Do not read the other brief files.

These rules override anything you infer:

- Product surface is English, with `en-US` number formatting. All technical artifacts are
  English: code, identifiers, comments, commit messages, README, docs, test names. Never mix
  them. The wordmark and the CLI stay Indonesian; see `docs/language.md`.
- Create the files I list. Nothing else. Do not create extra files "for later".
- List every file you intend to create BEFORE creating any. Then create them one at a time
  and run `npm run lint` after each one.
- Never invent an endpoint path, a query parameter, or a response field. If the session
  prompt does not give it to you and you cannot confirm it from a doc URL in the repo,
  stop and ask.
- Never substitute a plausible number when data is missing. Throw, or render an em dash
  with a reason. No mock data, no hardcoded fallback values presented as real.
- `core/` is pure. No clock, no randomness, no I/O, no environment reads.
- When you finish: run
  `npm run lint; npm run typecheck; npm run test; npm run check:arch; npm run check:guards`
  and paste the FULL raw output. Not a summary, not "all tests pass".
- Never edit `eslint.config.js`, `tsconfig.json`, `scripts/check-guards.mjs` or
  `scripts/check-arch.mjs` to make your own code pass. Those files are the fence. If a limit
  blocks you, split the file — do not raise the limit. Editing them is the one thing that will
  get the session reverted.
- If you could not do something, say exactly what and why. Do not paper over it.

Report at the end:

1. Files created, with line count each.
2. The full command output.
3. Anything in the spec you found ambiguous or wrong.
