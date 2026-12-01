import { CommonModule } from "@angular/common";
import {
  type AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  type OnDestroy,
  ViewChild,
  ViewEncapsulation,
} from "@angular/core";
import {
  AIAutocompleteComponent,
  type AppearanceMode,
  type AutocompleteResult,
  type CustomFieldsReport,
  type Product,
} from "@magicx-eng/ai-autocomplete-angular";
import { ENV } from "../env.generated";
import type {
  BgType,
  DropdownTrigger,
  OptionsPosition,
  PillPlacement,
  ProductSource,
} from "./code-gen";
import { demoProducts } from "./demo-products";
import { buildGlassScrollbarThumb } from "./glass-background";
import { SettingsPanelComponent } from "./settings-panel.component";
import {
  COLOR_VAR_NAMES,
  type ColorVarName,
  DARK_THEME,
  defaultModeColors,
  LIGHT_THEME,
  type ModeColors,
  type PanelTheme,
} from "./theme";
import { Tier2DemoComponent } from "./tier2-demo.component";

function getSystemMode(): "light" | "dark" {
  if (typeof window === "undefined") return "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

@Component({
  selector: "app-root",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  imports: [CommonModule, AIAutocompleteComponent, SettingsPanelComponent, Tier2DemoComponent],
  styles: [
    `
      .pg-root {
        min-height: 100vh;
        display: flex;
        font-family: "Inter", sans-serif;
        transition: background 0.3s;
      }
      .pg-preview-area {
        width: 70%;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .pg-preview-inner {
        width: 1028px;
        max-width: 80%;
        display: flex;
        flex-direction: column;
        justify-content: center;
        padding-bottom: 140px;
      }
      .pg-preview-heading {
        color: #fff;
        font-size: 19px;
        line-height: 30px;
        margin: 0 0 12px 3px;
        transition: color 0.3s;
      }
      .pg-preview-heading--light {
        color: #64748b;
      }
      .pg-preview-heading-thin {
        font-weight: 200;
      }
      .pg-tiers {
        position: relative;
        display: flex;
        flex-direction: column;
        gap: 300px;
      }
      .pg-tier-label {
        margin: 0 0 14px 3px;
        font-size: 13px;
        font-weight: 500;
        letter-spacing: 0.02em;
        color: rgba(255, 255, 255, 0.55);
        font-family: Inter, sans-serif;
        transition: color 0.3s;
      }
      .pg-tier-label--light {
        color: #94a3b8;
      }
      .pg-settings-area {
        width: 30%;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 0;
        flex-shrink: 0;
      }
    `,
  ],
  template: `
    <div
      class="pg-root"
      [style.background]="mode === 'light' ? '#f1f5f9' : '#0B0247'"
    >
      <div class="pg-preview-area">
        <div class="pg-preview-inner">
          <div style="margin-bottom: 36px;">
            <p
              class="pg-preview-heading"
              [class.pg-preview-heading--light]="mode === 'light'"
            >
              <span>Intent-1 · Angular Playground </span>
              <span class="pg-preview-heading-thin">in</span>
            </p>
          </div>
          <!-- Both tiers render together, driven by the same settings panel. -->
          <div #previewHost class="pg-tiers">
            <div class="pg-tier-block">
              <p class="pg-tier-label" [class.pg-tier-label--light]="mode === 'light'">
                Tier 1 — Full component &lt;ai-autocomplete&gt;
              </p>
              <ai-autocomplete
                [apiConfig]="apiConfig"
                [pillPlacement]="pillPlacement"
                [mode]="mode"
                [optionsPosition]="optionsPosition"
                [animations]="animations"
                [dropdownTrigger]="dropdownTrigger"
                [closeDropdownOnBlur]="false"
                [showNonTappableOptions]="false"
                [showProducts]="productSource !== 'off'"
                [products]="productSource === 'demo' ? demoProducts : undefined"
                (submitted)="onSubmit($event)"
                (resultChange)="catalogReport = $event.custom_fields ?? null"
                (productSelect)="onProductSelect($event)"
              ></ai-autocomplete>
              <p class="pg-tier-label" [class.pg-tier-label--light]="mode === 'light'">
                Catalog report:
                <ng-container *ngIf="catalogReport; else noReport">
                  {{ catalogReport.items.total }} matching, {{ catalogReport.items.matched.length }}
                  listed · applied {{ catalogReport.applied_filters.length }}, dropped
                  {{ catalogReport.dropped_filters.length }}
                </ng-container>
                <ng-template #noReport>none on the latest response</ng-template>
              </p>
            </div>

            <div class="pg-tier-block">
              <p class="pg-tier-label" [class.pg-tier-label--light]="mode === 'light'">
                Tier 2 — Headless controller + [aiaInput] + dropdown
              </p>
              <pg-tier2-demo
                [apiConfig]="apiConfig"
                [mode]="mode"
                [optionsPosition]="optionsPosition"
                [animations]="animations"
                [dropdownTrigger]="dropdownTrigger"
                [pillPlacement]="pillPlacement"
              ></pg-tier2-demo>
            </div>
          </div>
        </div>
      </div>

      <div class="pg-settings-area">
        <pg-settings-panel
          [theme]="theme"
          [modeColors]="modeColors"
          [mode]="mode"
          [pillPlacement]="pillPlacement"
          [optionsPosition]="optionsPosition"
          [animations]="animations"
          [dropdownTrigger]="dropdownTrigger"
          [productSource]="productSource"
          [bgType]="bgType"
          [writtenTextFontSize]="writtenTextFontSize"
          [pillFontSize]="pillFontSize"
          [optionFontSize]="optionFontSize"
          [dropdownBgColor]="dropdownBgColor"
          (modeChange)="onModeChange($event)"
          (pillPlacementChange)="pillPlacement = $event"
          (optionsPositionChange)="optionsPosition = $event"
          (animationsChange)="animations = $event"
          (dropdownTriggerChange)="dropdownTrigger = $event"
          (productSourceChange)="productSource = $event"
          (bgTypeChange)="onBgTypeChange($event)"
          (writtenTextFontSizeChange)="onFontSize('--aia-written-text-font-size', $event)"
          (pillFontSizeChange)="onFontSize('--aia-pill-font-size', $event)"
          (optionFontSizeChange)="onFontSize('--aia-option-font-size', $event)"
          (dropdownBgColorChange)="onDropdownBgColor($event)"
          (modeColorChange)="onModeColorChange($event)"
        ></pg-settings-panel>
      </div>
    </div>
  `,
})
export class AppComponent implements AfterViewInit, OnDestroy {
  apiConfig = {
    apiKey: ENV.apiKey,
    authScheme: ENV.authScheme,
    appIdentifier: ENV.appIdentifier,
    endpoint: ENV.endpoint,
  };

  /**
   * Custom product source for the strip: an in-memory catalogue standing in
   * for a platform search. A component field (not an inline object literal)
   * so the reference stays stable across change detection. Only bound while
   * `productSource` is "demo" — by default the strip shows the items the
   * `/suggest` response reports.
   */
  demoProducts = demoProducts;
  productSource: ProductSource = "server";
  /** The catalog report the latest response carried, read off `(resultChange)`. */
  catalogReport: CustomFieldsReport | null = null;

  // ===== Behavior state =====
  pillPlacement: PillPlacement = "dropdown";
  mode: "light" | "dark" = getSystemMode();
  optionsPosition: OptionsPosition = "below";
  animations = true;
  dropdownTrigger: DropdownTrigger = "auto";
  bgType: BgType = "solid";

  writtenTextFontSize = "14px";
  pillFontSize = "14px";
  optionFontSize = "14px";

  dropdownBgColor: { light: string; dark: string } = {
    light: "#ffffff",
    dark: "#000000",
  };

  modeColors: ModeColors = defaultModeColors();

  @ViewChild("previewHost") previewHostRef?: ElementRef<HTMLDivElement>;

  private modeStyleEl: HTMLStyleElement | null = null;
  private dropdownBgStyleEl: HTMLStyleElement | null = null;
  // Counter so each AppComponent instance writes to a uniquely-scoped class —
  // matters if multiple playgrounds ever coexist (and keeps the CSS rules
  // testable by selector).
  private static instanceCounter = 0;
  private readonly bgScopeClass = `pg-dropdown-bg-${++AppComponent.instanceCounter}`;

  get theme(): PanelTheme {
    return this.mode === "light" ? LIGHT_THEME : DARK_THEME;
  }

  ngAfterViewInit(): void {
    // Initial pushes — apply current font-size CSS vars, dropdown bg, mode colors.
    this.applyFontSizeVars();
    this.applyDropdownBg();
    this.applyModeColors();
  }

  ngOnDestroy(): void {
    this.modeStyleEl?.remove();
    this.modeStyleEl = null;
    this.dropdownBgStyleEl?.remove();
    this.dropdownBgStyleEl = null;
  }

  onProductSelect(product: Product): void {
    // The SDK deliberately does not navigate — the integration decides.
    // biome-ignore lint/suspicious/noConsole: playground only
    console.log("Product selected:", product);
  }

  onSubmit(_result: AutocompleteResult): void {
    // Visual confirmation is via the SDK; the playground just logs in dev.
    // biome-ignore lint/suspicious/noConsole: playground demo
    console.log("Submitted:", _result);
  }

  onModeChange(next: "light" | "dark"): void {
    this.mode = next;
    // applyDropdownBg reads `this.mode`, so re-run on mode flip.
    queueMicrotask(() => this.applyDropdownBg());
  }

  onBgTypeChange(v: BgType): void {
    this.bgType = v;
    queueMicrotask(() => this.applyDropdownBg());
  }

  onDropdownBgColor(next: { light: string; dark: string }): void {
    this.dropdownBgColor = next;
    queueMicrotask(() => this.applyDropdownBg());
  }

  onFontSize(varName: string, value: string): void {
    if (varName === "--aia-written-text-font-size") this.writtenTextFontSize = value;
    else if (varName === "--aia-pill-font-size") this.pillFontSize = value;
    else if (varName === "--aia-option-font-size") this.optionFontSize = value;
    queueMicrotask(() => this.applyFontSizeVars());
  }

  onModeColorChange(event: { name: ColorVarName; mode: "light" | "dark"; value: string }): void {
    this.modeColors = {
      ...this.modeColors,
      [event.name]: { ...this.modeColors[event.name], [event.mode]: event.value },
    };
    queueMicrotask(() => this.applyModeColors());
  }

  // ===== Side effects =====

  // Both tiers render their own `.magicx-aia` host, so every styling pass
  // targets all of them (querySelectorAll, not querySelector).
  private getAiContainers(): HTMLElement[] {
    const host = this.previewHostRef?.nativeElement;
    if (!host) return [];
    return Array.from(host.querySelectorAll<HTMLElement>(".magicx-aia"));
  }

  private applyFontSizeVars(): void {
    const vars: Record<string, string> = {
      "--aia-written-text-font-size": this.writtenTextFontSize,
      "--aia-pill-font-size": this.pillFontSize,
      "--aia-option-font-size": this.optionFontSize,
    };
    for (const el of this.getAiContainers()) {
      for (const [key, value] of Object.entries(vars)) {
        if (value) el.style.setProperty(key, value);
        else el.style.removeProperty(key);
      }
    }
  }

  // The dropdown's `[data-aia-dropdown]` element is rendered lazily — it
  // doesn't exist at ngAfterViewInit time. Querying it then returns null and
  // the settings panel's initial bg silently never lands. To avoid that, we
  // attach a scope class to the always-present `.magicx-aia` host container
  // and emit a `<style>` tag whose selectors target the dropdown by data
  // attribute. CSS variables (`--aia-dropdown-bg`, `--aia-scrollbar-thumb`)
  // cascade down from the host; solid-mode overrides are emitted as explicit
  // selector rules. Result: the bg settings apply as soon as the SDK
  // dropdown element mounts, not just after the user opens it.
  private applyDropdownBg(): void {
    const hosts = this.getAiContainers();
    if (hosts.length === 0) return;
    const active = this.dropdownBgColor[this.mode];

    for (const host of hosts) {
      host.classList.add(this.bgScopeClass);
      if (active) {
        host.style.setProperty("--aia-dropdown-bg", active);
        host.style.setProperty("--aia-scrollbar-thumb", buildGlassScrollbarThumb(active));
      } else {
        host.style.removeProperty("--aia-dropdown-bg");
        host.style.removeProperty("--aia-scrollbar-thumb");
      }
    }

    if (!this.dropdownBgStyleEl) {
      this.dropdownBgStyleEl = document.createElement("style");
      document.head.appendChild(this.dropdownBgStyleEl);
    }
    if (this.bgType === "solid") {
      const bg = active || "var(--aia-color-background-default, #0b0247)";
      // Selector matches whether the dropdown mounts now or later.
      this.dropdownBgStyleEl.textContent = `
        .${this.bgScopeClass} [data-aia-dropdown] {
          background: ${bg};
          box-shadow: none;
          backdrop-filter: none;
        }
      `;
    } else {
      // Glass mode: clear the solid-mode overrides; the SDK's own CSS handles
      // the glass effect, picking up --aia-dropdown-bg from the host above.
      this.dropdownBgStyleEl.textContent = "";
    }
  }

  private applyModeColors(): void {
    if (!this.modeStyleEl) {
      this.modeStyleEl = document.createElement("style");
      document.head.appendChild(this.modeStyleEl);
    }
    let lightRules = "";
    let darkRules = "";
    for (const name of COLOR_VAR_NAMES) {
      const { light, dark } = this.modeColors[name];
      if (light) lightRules += `  ${name}: ${light};\n`;
      if (dark) darkRules += `  ${name}: ${dark};\n`;
    }
    let css = "";
    if (lightRules) css += `.magicx-aia[data-mode="light"] {\n${lightRules}}\n`;
    if (darkRules) css += `.magicx-aia[data-mode="dark"] {\n${darkRules}}\n`;
    this.modeStyleEl.textContent = css;
  }

  // Silences "AppearanceMode is unused" if the type ever drifts away from
  // "light" | "dark" — Angular templates type-check this binding too.
  protected _ensureAppearance: AppearanceMode = "auto";
}
