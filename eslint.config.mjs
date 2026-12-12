import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

/**
 * Module boundaries (docs/03): a module is a black box. Cross-module code may
 * only import its public barrel (`@/modules/<name>` → index.ts); files inside
 * the same module use relative imports. `src/core` may not depend on any
 * module at all — the dependency direction is modules → core.
 *
 * `*` in these patterns does not cross `/`, so the deep-import ban is spelled
 * out for the depths the tree actually contains.
 */
const NO_DEEP_MODULE_IMPORTS = [
  "@/modules/*/*",
  "@/modules/*/*/*",
  "@/modules/*/*/*/*",
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: NO_DEEP_MODULE_IMPORTS,
              message:
                "Import another module only through its public barrel (@/modules/<name>); use relative paths for files inside the same module.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/core/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: NO_DEEP_MODULE_IMPORTS,
              message:
                "Import another module only through its public barrel (@/modules/<name>); use relative paths for files inside the same module.",
            },
            {
              group: ["@/modules/*"],
              message: "src/core must not depend on any module — the dependency direction is modules → core.",
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "storage/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
