import { defineConfig } from "vitest/config";
import { CSS_MODULE_SCOPED_NAME } from "./cssModuleNaming";

export default defineConfig({
  define: {
    __SDK_VERSION__: JSON.stringify(require("./package.json").version),
    __MAGICX_AC_STYLES__: JSON.stringify(""),
  },
  // Name CSS-module classes the way the build does (`aia-<local>-<hash>`), so
  // a test that reads `className` sees the shape a consumer's page receives.
  css: { modules: { generateScopedName: CSS_MODULE_SCOPED_NAME } },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/**/*.test.{ts,tsx}"],
    // "scoped" defers to the `css.modules.generateScopedName` above; Vitest's
    // default "stable" strategy would substitute `_<local>_<file-hash>`.
    css: { include: [/.+/], modules: { classNameStrategy: "scoped" } },
  },
});
