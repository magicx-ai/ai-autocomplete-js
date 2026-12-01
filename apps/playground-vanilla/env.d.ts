/// <reference types="vite/client" />

// Every one of these is `define`d unconditionally in vite.config.ts, so each is
// replaced by a string literal at build time and is never actually absent —
// hence non-optional, matching the React playground. Marking them optional
// invited `?? fallback` guards that can never run.
interface ImportMetaEnv {
  readonly VITE_DEMO: "default" | "payments";
  readonly VITE_API_KEY: string;
  readonly VITE_API_ENDPOINT: string;
  readonly VITE_AUTH_SCHEME: "Bearer" | "Basic";
  readonly VITE_APP_IDENTIFIER: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
