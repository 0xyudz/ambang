import tseslint from "typescript-eslint";

const LIMITS = {
  maxLines: 150,
  maxLinesPerFunction: 40,
  maxParams: 4,
  maxDepth: 3,
  complexity: 8,
  maxStatements: 15,
};

export default tseslint.config(
  { ignores: ["node_modules/**", "dist/**", "data/**", "coverage/**"] },

  ...tseslint.configs.recommended,

  {
    files: ["**/*.ts", "**/*.tsx"],
    rules: {
      "max-lines": ["error", { max: LIMITS.maxLines, skipBlankLines: true, skipComments: true }],
      "max-lines-per-function": [
        "error",
        { max: LIMITS.maxLinesPerFunction, skipBlankLines: true, skipComments: true },
      ],
      "max-params": ["error", LIMITS.maxParams],
      "max-depth": ["error", LIMITS.maxDepth],
      complexity: ["error", LIMITS.complexity],
      "max-statements": ["error", LIMITS.maxStatements],
      "no-else-return": "error",
      "no-nested-ternary": "error",
      "prefer-const": "error",
      "no-var": "error",
      eqeqeq: ["error", "always"],
      "no-implicit-coercion": "error",
      "no-console": ["error", { allow: ["warn", "error"] }],
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },

  {
    files: ["core/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["node:*", "fs", "fs/*", "path", "axios", "@solana/*", "**/adapters/**", "**/application/**", "**/app/**"],
              message: "core/ must stay pure: no I/O, no SDKs, no upper layers.",
            },
            {
              group: ["**/utils", "**/helpers", "**/misc", "**/common", "**/shared"],
              message: "God-file names are banned. Name the responsibility instead.",
            },
          ],
        },
      ],
      "no-restricted-properties": [
        "error",
        { object: "Date", property: "now", message: "Inject time instead of reading the clock." },
        { object: "Math", property: "random", message: "core/ must be deterministic." },
      ],
      "no-restricted-globals": [
        "error",
        { name: "fetch", message: "core/ must not perform I/O." },
        { name: "process", message: "core/ must not read env or globals." },
        { name: "window", message: "core/ must run in any environment." },
      ],
    },
  },

  {
    files: ["adapters/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/application/**", "**/app/**"],
              message: "adapters/ must not reach upward.",
            },
          ],
        },
      ],
    },
  },

  {
    files: ["application/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [{ group: ["**/app/**"], message: "application/ must not reach upward." }],
        },
      ],
    },
  },

  {
    files: ["app/**/*.ts", "app/**/*.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/adapters/coingecko/**", "**/scripts/**", "node:*"],
              message: "The browser must never call Coingecko directly, and must not use Node APIs.",
            },
          ],
        },
      ],
    },
  },

  {
    files: ["scripts/**/*.mjs", "scripts/**/*.ts", "tests/**/*.ts", "tests/**/*.tsx"],
    rules: {
      "no-console": "off",
      "max-lines": ["error", { max: 400, skipBlankLines: true, skipComments: true }],
    },
  },

  {
    // Tests are linear by nature: arrange, act, assert, repeat. The size metrics
    // below measure branching complexity, which is not what makes a test hard to
    // read. Structure is enforced instead by one behaviour per `it()` block.
    // `max-lines` still applies from the block above.
    files: ["tests/**/*.ts", "tests/**/*.tsx"],
    rules: {
      "max-statements": "off",
      "max-lines-per-function": "off",
      complexity: "off",
      "max-depth": "off",
      "@typescript-eslint/no-non-null-assertion": "off",
    },
  },
);
