import { AIAutocomplete } from "@magicx-eng/ai-autocomplete-vanilla";
import { installDateMock } from "./demos/dateMock";
import { defaultDemo } from "./demos/default";
import { installMultiMock } from "./demos/multiMock";
import { paymentsDemo } from "./demos/payments";
import { demoProducts } from "./demos/products";
import type { DemoConfig } from "./demos/types";

type Mode = "light" | "dark";

const demo = import.meta.env.VITE_DEMO;
const config: DemoConfig = demo === "payments" ? paymentsDemo : defaultDemo;

function getSystemMode(): Mode {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

// `?mock=date` swaps the suggest endpoint for a scripted local one that reaches
// a date parameter — a quick way to see the datepicker without a live date
// question. Resolved before the layout shell below, which reads the flag, and
// installed before the instance is constructed so the mount fetch is
// intercepted too.
const useDateMock = new URLSearchParams(window.location.search).get("mock") === "date";
// Always a string: vite.config.ts `define`s this token at build time.
const endpoint = import.meta.env.VITE_API_ENDPOINT;
if (useDateMock) installDateMock(endpoint);
if (new URLSearchParams(window.location.search).get("mock") === "multi") installMultiMock(endpoint);

const root = document.getElementById("root");
if (!root) throw new Error("#root not found");

let mode: Mode = getSystemMode();

// --- Layout shell ---
root.innerHTML = `
  <div class="layout">
    <div class="preview-pane">
      <div class="preview-inner">
        <div class="title">
          <p class="title-text">Intent-1</p>
          <p class="title-demo">${config.label}</p>
        </div>
        <div id="autocomplete" class="autocomplete-host"></div>
      </div>
    </div>
    <aside class="panel">
      <p class="panel-section-title">Mode</p>
      <div class="mode-toggle">
        <button type="button" data-mode="dark">Dark</button>
        <button type="button" data-mode="light">Light</button>
      </div>
      <p class="panel-section-title">Product strip</p>
      <label class="panel-check">
        Source
        <select id="products-source">
          <option value="server" selected>Server items (default)</option>
          <option value="demo">Demo catalogue (custom <code>products</code>)</option>
          <option value="off">Off (<code>showProducts: false</code>)</option>
        </select>
      </label>
      <p class="panel-hint">
        By default the strip shows the items the <code>/suggest</code> response
        reports as matching the query. The demo catalogue is an in-memory
        stand-in for a platform search wired through <code>products</code>.
        Cards emit <code>onProductSelect</code> instead of navigating — watch
        the console.
      </p>
      <p class="panel-hint" id="catalog-report">No catalog report yet.</p>
      <p class="panel-section-title">Datepicker</p>
      <p class="panel-hint">
        ${
          useDateMock
            ? `Mock backend <strong>on</strong>. Pick a task, and the next
               parameter is a <code>due date</code> — the dropdown shows a
               calendar instead of that suggestion's options. Arrow keys move by
               day (→) and week (↓); Enter commits the date as it would be
               written — <code>Tuesday</code> inside the next week,
               <code>March 23</code> this year, <code>March 23 2027</code>
               beyond.`
            : `Add <code>?mock=date</code> to the URL to script a
               <code>due date</code> parameter locally and see the calendar.`
        }
      </p>
      <p class="panel-section-title">Demo</p>
      <p class="panel-hint">
        Currently: <strong>${demo}</strong><br />
        Switch via the <code>VITE_DEMO</code> env var (<code>default</code> or
        <code>payments</code>) and restart the dev server.
      </p>
    </aside>
  </div>
`;

applyBackground();
applyModeToggleState();

// --- Mount the vanilla AIAutocomplete ---
const host = document.getElementById("autocomplete");
if (!host) throw new Error("#autocomplete not found");

const apiConfig = {
  endpoint,
  apiKey: import.meta.env.VITE_API_KEY,
  authScheme: import.meta.env.VITE_AUTH_SCHEME as "Bearer" | "Basic" | undefined,
  appIdentifier: import.meta.env.VITE_APP_IDENTIFIER,
};

const instance = new AIAutocomplete(host, {
  apiConfig,
  mode,
  optionOverrides: config.optionOverrides,
  maskCompletedText: config.maskCompletedText,
  pillPlacement: "dropdown",
  closeDropdownOnBlur: false,
  showNonTappableOptions: false,
  onSubmit: (result) => {
    // biome-ignore lint/suspicious/noConsole: playground only
    console.log("Submitted:", result);
  },
  onError: (err) => {
    // biome-ignore lint/suspicious/noConsole: playground only
    console.error("[AIAutocomplete] error:", err);
  },
  onProductSelect: (product) => {
    // The SDK deliberately does not navigate — the integration decides.
    // biome-ignore lint/suspicious/noConsole: playground only
    console.log("Product selected:", product);
  },
});

// --- Product strip source ---
const productsSource = document.getElementById("products-source") as HTMLSelectElement | null;
productsSource?.addEventListener("change", () => {
  const source = productsSource.value;
  instance.update({
    showProducts: source !== "off",
    products: source === "demo" ? demoProducts : undefined,
  });
});

// --- Catalog report readout (`customFields` on state) ---
const catalogReport = document.getElementById("catalog-report");
instance.subscribe((state) => {
  if (!catalogReport) return;
  const report = state.customFields;
  if (!report) {
    catalogReport.textContent = "No catalog report on the latest response.";
    return;
  }
  const filter = (f: { parameter: string; op: string; value: string }) =>
    `${f.parameter} ${f.op} ${f.value}`;
  catalogReport.textContent = [
    `${report.items.total} matching item(s), ${report.items.matched.length} listed.`,
    `Applied: ${report.applied_filters.map(filter).join(", ") || "none"}.`,
    `Dropped: ${report.dropped_filters.map(filter).join(", ") || "none"}.`,
  ].join(" ");
});

// --- Mode toggle wiring ---
for (const btn of root.querySelectorAll<HTMLButtonElement>(".mode-toggle button")) {
  btn.addEventListener("click", () => {
    const next = btn.dataset.mode as Mode;
    if (next === mode) return;
    mode = next;
    instance.setMode(mode);
    applyBackground();
    applyModeToggleState();
  });
}

function applyBackground() {
  document.body.style.background = mode === "light" ? "#f1f5f9" : "#0B0247";
  document.body.style.transition = "background 0.3s";
}

function applyModeToggleState() {
  for (const btn of root.querySelectorAll<HTMLButtonElement>(".mode-toggle button")) {
    btn.classList.toggle("is-active", btn.dataset.mode === mode);
  }
}

// --- Inline styles for the shell (kept here so the playground is a single-file demo) ---
const shellStyles = document.createElement("style");
shellStyles.textContent = `
  body { font-family: "Inter", sans-serif; color: #fff; }
  body[data-mode="light"] { color: #1a1a1a; }
  .layout { display: flex; min-height: 100vh; }
  .preview-pane {
    width: 70%;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .preview-inner {
    width: 1028px;
    max-width: 80%;
    display: flex;
    flex-direction: column;
    padding-bottom: 140px;
  }
  .title { margin-bottom: 36px; }
  .title-text {
    color: var(--title-color, #fff);
    font-size: 19px;
    line-height: 30px;
    margin: 0 0 12px 3px;
  }
  .title-demo {
    color: var(--title-color, #fff);
    font-size: 32px;
    font-weight: 200;
    margin: 0 0 0 3px;
  }
  .autocomplete-host { position: relative; }

  .panel {
    width: 30%;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    padding: 24px;
  }
  .panel-section-title {
    color: var(--panel-title-color, #fff);
    font-size: 16px;
    font-weight: 600;
    margin: 24px 0 12px;
    align-self: stretch;
  }
  .panel-hint {
    color: var(--panel-label-color, #b0b0b0);
    font-size: 13px;
    line-height: 1.5;
    align-self: stretch;
  }
  .panel-check {
    display: flex;
    align-items: center;
    gap: 8px;
    align-self: stretch;
    color: var(--panel-label-color, #b0b0b0);
    font-size: 14px;
    cursor: pointer;
  }
  .panel-hint code {
    background: rgba(255, 255, 255, 0.08);
    padding: 1px 6px;
    border-radius: 4px;
    font-size: 12px;
  }
  .mode-toggle {
    display: flex;
    align-self: stretch;
    border-radius: 999px;
    border: 2px solid var(--panel-border-color, #333539);
    overflow: hidden;
    max-width: 280px;
  }
  .mode-toggle button {
    flex: 1;
    padding: 10px 0;
    font-family: "Inter", sans-serif;
    font-size: 14px;
    border: none;
    border-radius: 999px;
    background: transparent;
    color: var(--panel-label-color, #b0b0b0);
    cursor: pointer;
    transition: background 0.2s, color 0.2s;
  }
  .mode-toggle button.is-active {
    background: var(--toggle-active-bg, #191a1b);
    color: #fff;
  }
`;
document.head.appendChild(shellStyles);
