import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  Input,
  type OnChanges,
  type OnDestroy,
  type OnInit,
  type SimpleChanges,
  ViewEncapsulation,
} from "@angular/core";
import {
  AIAutocompleteController,
  AIAutocompleteDropdownComponent,
  AIAutocompleteInputDirective,
  type APIConfig,
  type AutocompleteResult,
} from "@magicx-eng/ai-autocomplete-angular";
import type { DropdownTrigger, OptionsPosition, PillPlacement } from "./code-gen";

/**
 * Tier 2 (headless) playground demo. Where Tier 1 drops in `<ai-autocomplete>`
 * and owns everything, this wires the pieces by hand — the consumer owns a
 * `<textarea>` bound via `[aiaInput]`, creates and disposes an
 * `AIAutocompleteController`, and renders `<ai-autocomplete-dropdown>`.
 *
 * The `.magicx-aia magicx-aia-container` wrapper carries the same data
 * attributes Tier 1 sets internally, so the AppComponent's CSS-var styling
 * (mode colors, dropdown bg, font sizes) applies to this tree identically.
 * `position: relative` anchors the absolutely-positioned dropdown.
 */
@Component({
  selector: "pg-tier2-demo",
  standalone: true,
  imports: [CommonModule, AIAutocompleteDropdownComponent, AIAutocompleteInputDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  styles: [
    `
      .pg-tier2-surface {
        border-radius: 16px;
        background: rgba(255, 255, 255, 0.06);
        border: 1px solid rgba(255, 255, 255, 0.12);
      }
      .magicx-aia[data-mode="light"] .pg-tier2-surface {
        background: rgba(15, 23, 42, 0.04);
        border-color: rgba(15, 23, 42, 0.1);
      }
      .pg-tier2-input {
        width: 100%;
        box-sizing: border-box;
        resize: none;
        border: none;
        outline: none;
        background: transparent;
        font-family: inherit;
        font-size: var(--aia-written-text-font-size, 19px);
        color: var(--aia-written-text-color, inherit);
        padding: 18px 22px;
        line-height: 1.5;
      }
    `,
  ],
  template: `
    <div
      class="magicx-aia magicx-aia-container"
      [attr.data-mode]="mode"
      [attr.data-options-position]="optionsPosition"
      [attr.data-animations]="animations ? 'on' : 'off'"
      [attr.data-pill-placement]="pillPlacement"
      style="position: relative;"
    >
      <div class="pg-tier2-surface">
        <textarea
          [aiaInput]="controller"
          class="pg-tier2-input"
          rows="2"
          placeholder="Ask anything..."
        ></textarea>
      </div>
      <ai-autocomplete-dropdown
        [controller]="controller"
        [showPills]="showDropdownPills"
      ></ai-autocomplete-dropdown>
    </div>
  `,
})
export class Tier2DemoComponent implements OnInit, OnChanges, OnDestroy {
  @Input() apiConfig!: APIConfig;
  @Input() mode: "light" | "dark" = "dark";
  @Input() optionsPosition: OptionsPosition = "below";
  @Input() animations = true;
  @Input() dropdownTrigger: DropdownTrigger = "auto";
  @Input() pillPlacement: PillPlacement = "dropdown";

  controller!: AIAutocompleteController;

  // A textarea can't host inline pills, so Tier 2 always shows them in the
  // dropdown unless the user has chosen to hide pills entirely.
  get showDropdownPills(): boolean {
    return this.pillPlacement !== "hidden";
  }

  ngOnInit(): void {
    this.controller = new AIAutocompleteController({
      apiConfig: this.apiConfig,
      optionsPosition: this.optionsPosition,
      dropdownTrigger: this.dropdownTrigger,
      closeDropdownOnBlur: false,
      showNonTappableOptions: false,
      source: "headless-sdk",
      onSubmit: (result: AutocompleteResult) => {
        // biome-ignore lint/suspicious/noConsole: playground demo
        console.log("[Tier 2] submitted:", result);
        this.controller.reset();
      },
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.controller) return;
    if (changes["apiConfig"] || changes["optionsPosition"] || changes["dropdownTrigger"]) {
      this.controller.update({
        apiConfig: this.apiConfig,
        optionsPosition: this.optionsPosition,
        dropdownTrigger: this.dropdownTrigger,
        closeDropdownOnBlur: false,
        showNonTappableOptions: false,
      });
    }
  }

  ngOnDestroy(): void {
    this.controller?.destroy();
  }
}
