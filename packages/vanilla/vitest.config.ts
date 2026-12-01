import { defineConfig } from "vitest/config";

export default defineConfig({
  define: {
    __SDK_VERSION__: JSON.stringify(require("./package.json").version),
    __MAGICX_AC_STYLES__: JSON.stringify(""),
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/**/*.test.{ts,tsx}"],
    css: true,
  },
});
