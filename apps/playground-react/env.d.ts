/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_KEY: string;
  readonly VITE_APP_IDENTIFIER: string;
  readonly VITE_API_ENDPOINT: string;
  readonly VITE_OPTION_PREVIEW: boolean;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
