import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";
import { optionPreview } from "./optionPreview";

/**
 * Dev-only `/__slow-image?delay=<ms>&src=<picsum url>`: waits, then redirects
 * to the picture, so the mock backend's `?imageDelay=` can hold option images
 * back and show their loading placeholder. `delay=fail` answers 404 instead.
 * Only picsum URLs are redirected to.
 */
function slowImage(): Plugin {
  return {
    name: "playground-slow-image",
    configureServer(server) {
      server.middlewares.use("/__slow-image", (req, res) => {
        // No @types/node in the playground, so connect's request type is opaque.
        const url = (req as { url?: string }).url ?? "";
        const params = new URL(url, "http://localhost").searchParams;
        const src = params.get("src") ?? "";
        const delay = params.get("delay");
        res.setHeader("Cache-Control", "no-store");
        if (delay === "fail" || !src.startsWith("https://picsum.photos/")) {
          res.statusCode = 404;
          res.end();
          return;
        }
        const ms = Math.min(Math.max(Number(delay) || 0, 0), 60_000);
        setTimeout(() => {
          res.statusCode = 302;
          res.setHeader("Location", src);
          res.end();
        }, ms);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, "");
  return {
    base: mode === "production" ? "./" : "/",
    plugins: [react(), slowImage(), optionPreview(env)],
    // No source aliases for the SDK packages: the playground resolves
    // `@magicx-eng/ai-autocomplete-*` through the workspace link to each
    // package's built `dist/`, exactly like a consumer installing from npm.
    // `pnpm dev` pre-builds them (see the root `predev` script).
    define: {
      __SDK_VERSION__: JSON.stringify(require("../../packages/react/package.json").version),
      __MAGICX_AC_STYLES__: JSON.stringify(""),
      // Expose env values to the app via import.meta.env.VITE_* (Vite convention).
      // Production builds don't send auth — the reverse proxy handles it.
      "import.meta.env.VITE_API_KEY": JSON.stringify(
        mode === "production" ? "" : (env.MAGICX_AI_AUTOCOMPLETE_API_KEY ?? ""),
      ),
      // Dev-only option previews (see optionPreview.ts) draw bigger option pictures.
      "import.meta.env.VITE_OPTION_PREVIEW": JSON.stringify(
        mode !== "production" && !!env.PREVIEW_DEMO_ID && !!env.GOOGLE_API_KEY,
      ),
      "import.meta.env.VITE_APP_IDENTIFIER": JSON.stringify("playground-react"),
      // Production builds go through the /ac/ reverse proxy prefix. In dev,
      // /api/suggest is proxied to the local backend on localhost:8080 (see
      // server.proxy below); set MAGICX_API_ENDPOINT to override.
      "import.meta.env.VITE_API_ENDPOINT": JSON.stringify(
        mode === "production" ? "/ac/api/suggest" : (env.MAGICX_API_ENDPOINT ?? "/api/suggest"),
      ),
    },
    server: {
      allowedHosts: true,
      proxy: {
        "/api": "http://localhost:8080",
      },
    },
  };
});
