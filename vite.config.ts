import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { defineConfig } from "vite-plus";

// Settings for `vp check` and `vp lint`. The packages build with `vp pack`
// (see their own vite.config.ts) and the sites with Astro.
export default defineConfig({
  check: { fmt: false }, // The repo has no formatter.

  lint: {
    extends: [cloudflare],
    env: cloudflare.env,
    options: {
      // `pnpm typecheck` covers compiler errors. It also reports types that can't be written to the
      // published declarations, which this can't, and it needs a build first.
      typeCheck: false,
    },
    ignorePatterns: [
      ...cloudflare.ignorePatterns,
      "**/dist/**",
      "**/.generated/**",
      // Lint covers the source of the two published packages. The starter and the registry are
      // copied into users' sites, so linting them needs its own change.
      "apps/**",
      "examples/**",
      "scripts/**",
      "packages/nimbus-starter-source/**",
      "packages/*/test/**",
      "packages/*/scripts/**",
      "!packages/create-nimbus-docs/scripts/repin-preview.mjs",
      "**/*.astro",
    ],
    rules: {
      // Project rules the preset doesn't have, or sets differently.
      "eslint/no-unassigned-vars": "error",
      "eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "typescript/no-namespace": ["error", { allowDeclarations: true }],
      "typescript/no-this-alias": "error",
      // `x == null` is used on purpose to match both null and undefined.
      "eslint/eqeqeq": ["error", "always", { null: "ignore" }],
      // Inline `import("…").T` types are used throughout.
      "typescript/consistent-type-imports": ["error", { disallowTypeAnnotations: false }],

      // Style only. Enabling these rewrites thousands of lines and conflicts with open pull requests.
      "eslint/curly": "off",
      "eslint/object-shorthand": "off",
      "import/consistent-type-specifier-style": "off",
      "typescript/array-type": "off",
      "unicorn/catch-error-name": "off",
      "unicorn/no-hex-escape": "off",
      "unicorn/no-typeof-undefined": "off",
      "unicorn/numeric-separators-style": "off",
      "unicorn/prefer-at": "off",
      "unicorn/prefer-dom-node-append": "off",
      "unicorn/prefer-import-meta-properties": "off",
      "unicorn/prefer-number-properties": "off",
      "unicorn/prefer-single-call": "off",
      "unicorn/prefer-string-raw": "off",
      "unicorn/prefer-string-replace-all": "off",
      "unicorn/text-encoding-identifier-case": "off",

      // OpenAPI documents, frontmatter and Markdown trees are asserted or `any` today. Typing them needs its own review.
      "quality/no-chained-type-assertions": "off",
      "quality/no-unknown-returns": "off",
      "quality/no-unsafe-dictionary-type": "off",
      "typescript/no-explicit-any": "off", // Also off before the preset.
      "typescript/no-non-null-assertion": "off",
      "typescript/no-unnecessary-type-assertion": "off",
      "typescript/no-unsafe-argument": "off",
      "typescript/no-unsafe-assignment": "off",
      "typescript/no-unsafe-call": "off",
      "typescript/no-unsafe-member-access": "off",
      "typescript/no-unsafe-return": "off",
      "typescript/no-unsafe-type-assertion": "off",

      // Existing patterns: empty `catch` blocks for optional reads, regexes that reject control characters,
      // proxies built with Reflect, code-point spreads of strings, and async watcher callbacks.
      "@nkzw/no-instanceof": "off",
      "eslint/no-control-regex": "off",
      "eslint/no-empty": "off",
      "eslint/no-promise-executor-return": "off",
      "eslint/no-useless-assignment": "off",
      "eslint/no-useless-escape": "off",
      "eslint/preserve-caught-error": "off",
      "quality/no-reflect-apply": "off",
      "quality/no-reflect-get": "off",
      "typescript/no-misused-promises": "off",
      "typescript/no-misused-spread": "off",
      "typescript/unbound-method": "off",

      // Existing structure.
      "eslint/prefer-object-has-own": "off",
      "import/no-namespace": "off",
      "quality/no-array-filter-map": "off",
      "quality/no-conditional-empty-object-spread": "off",
      "unicorn/consistent-function-scoping": "off",
      "unicorn/no-useless-spread": "off", // Copies taken before deleting while iterating.
    },
    overrides: [
      {
        // The preset turns this on in a TypeScript override, so it has to be turned off in one.
        files: ["**/*.{ts,tsx}"],
        rules: {
          "typescript/only-throw-error": "off", // Caught errors are kept as `unknown` and rethrown.
        },
      },
      {
        // This script already had ESLint's recommended rules, with their default options.
        files: ["packages/create-nimbus-docs/scripts/repin-preview.mjs"],
        // `no-undef` accepts only these globals here, not everything in browsers and Node.js.
        env: { browser: false, node: false },
        globals: {
          Buffer: "readonly",
          console: "readonly",
          process: "readonly",
          setTimeout: "readonly",
          clearTimeout: "readonly",
          URL: "readonly",
          URLSearchParams: "readonly",
        },
        rules: {
          "eslint/no-control-regex": "error",
          "eslint/no-empty": "error",
          // "^$" because Oxlint ignores names that start with "_" by default.
          "eslint/no-unused-vars": [
            "error",
            { args: "after-used", argsIgnorePattern: "^$", caughtErrors: "all", varsIgnorePattern: "^$" },
          ],
          "eslint/no-useless-assignment": "error",
          "eslint/no-useless-escape": "error",
          "eslint/preserve-caught-error": "error",
        },
      },
      // Single reviewed cases. The rules stay on everywhere else.
      {
        files: ["packages/nimbus-docs/src/integration.ts"],
        rules: {
          "eslint/no-unsafe-finally": "off", // Throws cleanup errors only when nothing else failed.
        },
      },
      {
        files: ["packages/nimbus-docs/src/_internal/review/server.ts"],
        rules: {
          "promise/no-multiple-resolved": "off", // `close` also fires after `end`, when rejecting does nothing.
        },
      },
      {
        files: ["packages/nimbus-docs/src/_internal/mcp/handler.ts"],
        rules: {
          "unicorn/no-invalid-fetch-options": "off", // The method comes from the incoming POST request.
        },
      },
      {
        files: ["packages/nimbus-docs/src/_internal/content-sources.ts"],
        rules: {
          "typescript/require-array-sort-compare": "off", // Sorts collection names.
        },
      },
      {
        files: ["packages/nimbus-docs/src/_internal/api/coordinates.ts"],
        rules: {
          "unicorn/prefer-set-has": "off", // A two-item array.
        },
      },
      {
        files: ["packages/nimbus-docs/src/_internal/api/request-plan.ts"],
        rules: {
          "unicorn/prefer-structured-clone": "off", // The JSON round trip drops values JSON can't hold.
        },
      },
      {
        files: ["packages/nimbus-docs/src/cli/check.ts"],
        rules: {
          "typescript/switch-exhaustiveness-check": "off", // The other fix kinds are applied earlier or by hand.
        },
      },
      {
        files: ["packages/nimbus-docs/src/lint/disables.ts"],
        rules: {
          "eslint/no-irregular-whitespace": "off", // A zero-width space keeps an example from closing its comment.
        },
      },
      {
        // Refs that hold the latest value, and effects that measure the DOM after each commit.
        files: ["packages/nimbus-docs/src/react/**"],
        rules: {
          "@nkzw/require-use-effect-arguments": "off",
          "react/refs": "off",
          "react/set-state-in-effect": "off",
        },
      },
    ],
  },
});
