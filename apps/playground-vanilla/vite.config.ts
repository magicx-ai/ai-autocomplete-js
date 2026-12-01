import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, "");

  // Resolved once, because the auth scheme below has to inspect it.
  // Production builds send no auth at all — the reverse proxy handles it.
  const apiKey = mode === "production" ? "" : (env.MAGICX_AI_AUTOCOMPLETE_API_KEY ?? "");

  // A `pk_` key is a public key, and a public key is only ever valid as a
  // Bearer token — base64-encoding one as Basic credentials fails with a 401
  // that reads like a bad key rather than a bad scheme. So the key's own shape
  // wins over MAGICX_AUTH_SCHEME here, which is what lets a public key be
  // dropped into .env and just work (the React playground's setup) without
  // also having to remember to flip the scheme away from the `Basic` that
  // local `user:pass` dev credentials need. Every other key keeps honouring
  // the variable exactly as before.
  const authScheme = apiKey.startsWith("pk_") ? "Bearer" : (env.MAGICX_AUTH_SCHEME ?? "Bearer");

  return {
    base: mode === "production" ? "./" : "/",
    define: {
      // Expose env values to the app via import.meta.env.VITE_* (Vite convention).
      // Production builds don't send auth — the reverse proxy handles it.
      "import.meta.env.VITE_DEMO": JSON.stringify(
        env.VITE_DEMO === "payments" ? "payments" : "default",
      ),
      "import.meta.env.VITE_API_KEY": JSON.stringify(apiKey),
      "import.meta.env.VITE_APP_IDENTIFIER": JSON.stringify(
        env.VITE_DEMO === "payments" ? "playground-payments" : "playground-vanilla",
      ),
      "import.meta.env.VITE_AUTH_SCHEME": JSON.stringify(authScheme),
      // In local dev, the Vite proxy rewrites /api → localhost:8080. Set
      // MAGICX_API_ENDPOINT to point somewhere else — a hosted backend, which
      // is usually where a public key is meant to go. Production builds use
      // the /ac/ reverse proxy prefix.
      "import.meta.env.VITE_API_ENDPOINT": JSON.stringify(
        mode === "production" ? "/ac/api/suggest" : (env.MAGICX_API_ENDPOINT ?? "/api/suggest"),
      ),
    },
    server: {
      port: 5174,
      allowedHosts: true,
      proxy: {
        "/api": {
          target: "http://localhost:8080",
          configure: (proxy) => {
            // Strip WWW-Authenticate so the browser doesn't show a native auth dialog on 401
            proxy.on("proxyRes", (proxyRes) => {
              for (const key of Object.keys(proxyRes.headers)) {
                if (key.toLowerCase() === "www-authenticate") {
                  delete proxyRes.headers[key];
                }
              }
            });
          },
        },
      },
    },
  };
});
