import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "tsup";

const coreStyles = fs.readFileSync(path.resolve(__dirname, "src/styles.css"), "utf8");
const appearanceStyles = fs.readFileSync(path.resolve(__dirname, "src/appearance.css"), "utf8");
const stackPrimitive = fs.readFileSync(path.resolve(__dirname, "src/layout/Stack.css"), "utf8");
const clusterPrimitive = fs.readFileSync(path.resolve(__dirname, "src/layout/Cluster.css"), "utf8");
const gridPrimitive = fs.readFileSync(path.resolve(__dirname, "src/layout/Grid.css"), "utf8");

// The layout primitives are plain, unlayered rules like everything else here:
// the consumer-isolation reset in appearance.css is unlayered, and a rule in a
// cascade layer would lose to it whatever its specificity. Stack / Cluster /
// Grid are the only ones the library currently needs — keep it that way until
// a new layout demands more.
const bundledStyles = [
  stackPrimitive,
  clusterPrimitive,
  gridPrimitive,
  coreStyles,
  appearanceStyles,
].join("\n");

export default defineConfig({
  entry: ["src/index.ts"],
  // iife is the script-tag build: dist/index.global.js sets window.MagicxAIAutocomplete.
  format: ["esm", "cjs", "iife"],
  dts: true,
  sourcemap: true,
  clean: true,
  outDir: "dist",
  minify: true,
  define: {
    __SDK_VERSION__: JSON.stringify(require("./package.json").version),
    __MAGICX_AC_STYLES__: JSON.stringify(bundledStyles),
  },
  globalName: "MagicxAIAutocomplete",
});
