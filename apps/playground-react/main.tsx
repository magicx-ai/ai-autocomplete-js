import { StrictMode } from "react";
import ReactDOM from "react-dom";
import { App } from "./App";
import { installMockBackend } from "./mockBackend";

// Dev-only: `?mock=1` serves canned suggestions so the UI renders without the
// backend or an API key. No-op otherwise.
if (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("mock")) {
  installMockBackend();
}

ReactDOM.render(
  <StrictMode>
    <App />
  </StrictMode>,
  document.getElementById("root"),
);
