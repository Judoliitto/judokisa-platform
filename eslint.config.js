// @ts-check
import css from "@eslint/css";
import js from "@eslint/js";
import { importX } from "eslint-plugin-import-x";
import tseslint from "typescript-eslint";
import { designSystemConfig } from "./packages/ui/eslint/index.js";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/",
      "**/dist/",
      "**/build/",
      "**/coverage/",
      "**/.react-router/",
      // Other checkouts of this repository, each linted on its own.
      ".claude/worktrees/",
      "specs/",
      "design/",
    ],
  },
  { files: ["**/*.{js,mjs,cjs,ts,tsx}"], extends: [js.configs.recommended] },
  {
    files: ["**/*.ts", "**/*.tsx"],
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    // Shipped code may import only its package's "dependencies", so the licence
    // check's shipped-code tier sees everything that ships (developer-experience.md §5.7).
    files: ["apps/*/src/**/*.{ts,tsx}", "packages/*/src/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}", "**/test/**", "**/__tests__/**"],
    plugins: { "import-x": importX },
    rules: {
      "import-x/no-extraneous-dependencies": [
        "error",
        { devDependencies: false, optionalDependencies: false, peerDependencies: true },
      ],
    },
  },
  {
    // React Router config is read at build time only and never ships.
    files: ["apps/web/src/routes.ts"],
    rules: { "import-x/no-extraneous-dependencies": "off" },
  },
  {
    // Loaders and actions throw responses (redirect(), data()) by React Router's design.
    files: ["apps/web/src/**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/only-throw-error": [
        "error",
        {
          allow: [
            { from: "lib", name: "Response" },
            { from: "package", package: "react-router", name: "DataWithResponseInit" },
          ],
        },
      ],
    },
  },
  {
    // Hard rule 2: shipped code logs only through @judokisa/log, which accepts
    // IDs and codes only (privacy-and-data.md §8, AC-PRV-005).
    files: ["apps/*/src/**/*.{ts,tsx}", "packages/*/src/**/*.{ts,tsx}"],
    ignores: ["packages/log/src/**", "**/*.test.{ts,tsx}", "**/*.spec.{ts,tsx}"],
    rules: {
      "no-console": "error",
      "no-restricted-properties": [
        "error",
        { object: "process", property: "stdout", message: "Log with @judokisa/log." },
        { object: "process", property: "stderr", message: "Log with @judokisa/log." },
      ],
    },
  },
  {
    // node:test's describe() and it() return promises that the runner awaits.
    files: ["**/*.test.{ts,tsx}"],
    rules: {
      "@typescript-eslint/no-floating-promises": [
        "error",
        {
          allowForKnownSafeCalls: [
            { from: "package", package: "node:test", name: ["describe", "it", "test", "suite"] },
          ],
        },
      ],
    },
  },
  // Styling and interactive elements only through packages/ui (design-system.md, BR-UI-002, BR-UI-003).
  ...designSystemConfig({ css }),
  {
    files: ["**/*.js", "**/*.mjs"],
    languageOptions: {
      globals: { console: "readonly", process: "readonly", URL: "readonly" },
    },
  },
);
