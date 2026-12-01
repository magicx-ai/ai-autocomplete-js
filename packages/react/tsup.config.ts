import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Plugin } from "esbuild";
import postcss from "postcss";
import postcssModules from "postcss-modules";
import { defineConfig } from "tsup";
import { CSS_MODULE_SCOPED_NAME } from "./cssModuleNaming";

/**
 * Inject plain (non-module) .css imports as <style> tags at runtime, the same
 * way cssModulesPlugin does for .module.css. Keeps appearance.css and friends
 * from being orphaned in dist/index.css when the consumer only imports the JS.
 */
function plainCssPlugin(): Plugin {
  return {
    name: "plain-css-inject",
    setup(build) {
      // Runs after cssModulesPlugin, so .module.css is already claimed.
      // Append `.js` so tsup's built-in CSS pipeline doesn't intercept us.
      build.onResolve({ filter: /\.css$/ }, (args) => {
        if (args.path.endsWith(".module.css")) return undefined;
        return {
          path: `${path.resolve(args.resolveDir, args.path)}.js`,
          namespace: "plain-css",
        };
      });

      build.onLoad({ filter: /.*/, namespace: "plain-css" }, async (args) => {
        const cssPath = args.path.replace(/\.js$/, "");
        const source = await fs.promises.readFile(cssPath, "utf8");
        const cssText = source.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$/g, "\\$");
        const hash = createHash("md5").update(cssPath).digest("hex").slice(0, 8);
        const styleId = `ac-style-${hash}`;
        return {
          contents: [
            `if (typeof document !== "undefined" && !document.getElementById("${styleId}")) {`,
            `  const s = document.createElement("style");`,
            `  s.id = "${styleId}";`,
            `  s.textContent = \`${cssText}\`;`,
            `  document.head.appendChild(s);`,
            `}`,
            `export {};`,
          ].join("\n"),
          loader: "js",
        };
      });
    },
  };
}

/**
 * Custom esbuild plugin that compiles CSS Modules and injects styles at runtime.
 * Renames .module.css imports to .module.css.js virtual files to prevent
 * tsup's CSS pipeline from intercepting them.
 */
function cssModulesPlugin(): Plugin {
  return {
    name: "css-modules",
    setup(build) {
      // Redirect .module.css → .module.css.js (virtual) to dodge tsup's CSS pipeline
      build.onResolve({ filter: /\.module\.css$/ }, (args) => ({
        path: `${path.resolve(args.resolveDir, args.path)}.js`,
        namespace: "css-module",
      }));

      build.onLoad({ filter: /.*/, namespace: "css-module" }, async (args) => {
        // Strip the .js suffix we added to get the real .module.css path
        const cssPath = args.path.replace(/\.js$/, "");
        const source = await fs.promises.readFile(cssPath, "utf8");
        let classNames: Record<string, string> = {};

        const result = await postcss([
          postcssModules({
            generateScopedName: CSS_MODULE_SCOPED_NAME,
            getJSON(_: string, json: Record<string, string>) {
              classNames = json;
            },
          }),
        ]).process(source, { from: cssPath });

        const cssText = result.css
          .replace(/\\/g, "\\\\")
          .replace(/`/g, "\\`")
          .replace(/\$/g, "\\$");

        // Derive a stable style ID from the file name for deduplication
        const hash = createHash("md5").update(cssPath).digest("hex").slice(0, 8);
        const styleId = `ac-style-${hash}`;

        return {
          contents: [
            `if (typeof document !== "undefined" && !document.getElementById("${styleId}")) {`,
            `  const s = document.createElement("style");`,
            `  s.id = "${styleId}";`,
            `  s.textContent = \`${cssText}\`;`,
            `  document.head.appendChild(s);`,
            `}`,
            `export default ${JSON.stringify(classNames)};`,
          ].join("\n"),
          loader: "js",
        };
      });
    },
  };
}

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm", "cjs"],
  dts: true,
  sourcemap: true,
  clean: true,
  external: ["react", "react-dom", "@magicx-eng/ai-autocomplete-vanilla"],
  minify: true,
  esbuildPlugins: [cssModulesPlugin(), plainCssPlugin()],
  define: {
    __SDK_VERSION__: JSON.stringify(require("./package.json").version),
    __MAGICX_AC_STYLES__: JSON.stringify(""),
  },
});
