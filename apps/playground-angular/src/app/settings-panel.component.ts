import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
  ViewEncapsulation,
} from "@angular/core";
import type {
  BgType,
  DropdownTrigger,
  OptionsPosition,
  PillPlacement,
  ProductSource,
} from "./code-gen";
import { generateCSS, generateProps } from "./code-gen";
import {
  ColorPillInputComponent,
  CopyButtonComponent,
  DropdownComponent,
  ModeToggleComponent,
  PillInputComponent,
  SectionTitleComponent,
  SettingRowComponent,
} from "./controls";
import type { ColorVarName, ModeColors, PanelTheme } from "./theme";

@Component({
  selector: "pg-settings-panel",
  standalone: true,
  imports: [
    CommonModule,
    SectionTitleComponent,
    SettingRowComponent,
    PillInputComponent,
    ColorPillInputComponent,
    ModeToggleComponent,
    DropdownComponent,
    CopyButtonComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `
    <div
      [style.background]="theme.panelBg"
      [style.borderColor]="theme.panelBorder"
      style="width: 100%; max-width: 340px; max-height: 95vh; overflow-y: auto;
             border-radius: 16px; padding: 20px 24px 24px; border: 1px solid;
             transition: background 0.3s, border-color 0.3s;"
    >
      <!-- Mode -->
      <pg-section-title [theme]="theme">Mode</pg-section-title>
      <pg-mode-toggle
        [theme]="theme"
        [value]="mode"
        (valueChange)="onModeChange($event)"
      ></pg-mode-toggle>

      <!-- Written text -->
      <pg-section-title [theme]="theme">Written text</pg-section-title>
      <pg-setting-row [theme]="theme" label="Font size">
        <pg-pill-input
          [theme]="theme"
          [value]="writtenTextFontSize"
          (valueChange)="onWrittenTextFontSize($event)"
        ></pg-pill-input>
      </pg-setting-row>
      <pg-setting-row [theme]="theme" label="Font color">
        <pg-color-pill-input
          [theme]="theme"
          [value]="modeColors['--aia-written-text-color'][mode]"
          (valueChange)="onColor('--aia-written-text-color', $event)"
        ></pg-color-pill-input>
      </pg-setting-row>

      <!-- Parameter pills -->
      <pg-section-title [theme]="theme">Parameter pills</pg-section-title>
      <pg-setting-row [theme]="theme" label="Show">
        <pg-dropdown
          [theme]="theme"
          [value]="pillPlacementLabel"
          [options]="pillPlacementOptions"
          (valueChange)="onPillPlacementChange($event)"
        ></pg-dropdown>
      </pg-setting-row>
      <pg-setting-row [theme]="theme" label="Font size">
        <pg-pill-input
          [theme]="theme"
          [value]="pillFontSize"
          (valueChange)="onPillFontSize($event)"
        ></pg-pill-input>
      </pg-setting-row>
      <pg-setting-row [theme]="theme" label="Font color">
        <pg-color-pill-input
          [theme]="theme"
          [value]="modeColors['--aia-pill-color'][mode]"
          (valueChange)="onColor('--aia-pill-color', $event)"
        ></pg-color-pill-input>
      </pg-setting-row>
      <pg-setting-row [theme]="theme" label="Bg color">
        <pg-color-pill-input
          [theme]="theme"
          [value]="modeColors['--aia-pill-bg'][mode]"
          (valueChange)="onColor('--aia-pill-bg', $event)"
        ></pg-color-pill-input>
      </pg-setting-row>

      <!-- Dropdown options -->
      <pg-section-title [theme]="theme">Dropdown options</pg-section-title>
      <pg-setting-row [theme]="theme" label="Show">
        <pg-dropdown
          [theme]="theme"
          [value]="dropdownTriggerLabel"
          [options]="dropdownTriggerOptions"
          (valueChange)="onDropdownTriggerChange($event)"
        ></pg-dropdown>
      </pg-setting-row>
      <pg-setting-row [theme]="theme" label="Position">
        <pg-dropdown
          [theme]="theme"
          [value]="optionsPosition === 'below' ? 'Below' : 'Above'"
          [options]="optionsPositionOptions"
          (valueChange)="onOptionsPositionChange($event)"
        ></pg-dropdown>
      </pg-setting-row>
      <pg-setting-row [theme]="theme" label="Bg type">
        <pg-dropdown
          [theme]="theme"
          [value]="bgType === 'glass' ? 'Glass' : 'Solid'"
          [options]="bgTypeOptions"
          (valueChange)="onBgTypeChange($event)"
        ></pg-dropdown>
      </pg-setting-row>
      <pg-setting-row [theme]="theme" label="Bg color">
        <pg-color-pill-input
          [theme]="theme"
          [value]="dropdownBgColor[mode]"
          (valueChange)="onDropdownBgColor($event)"
        ></pg-color-pill-input>
      </pg-setting-row>
      <pg-setting-row [theme]="theme" label="Font size">
        <pg-pill-input
          [theme]="theme"
          [value]="optionFontSize"
          (valueChange)="onOptionFontSize($event)"
        ></pg-pill-input>
      </pg-setting-row>
      <pg-setting-row [theme]="theme" label="Font color">
        <pg-color-pill-input
          [theme]="theme"
          [value]="modeColors['--aia-option-color'][mode]"
          (valueChange)="onColor('--aia-option-color', $event)"
        ></pg-color-pill-input>
      </pg-setting-row>
      <pg-setting-row [theme]="theme" label="Font color (selected)">
        <pg-color-pill-input
          [theme]="theme"
          [value]="modeColors['--aia-option-color-selected'][mode]"
          (valueChange)="onColor('--aia-option-color-selected', $event)"
        ></pg-color-pill-input>
      </pg-setting-row>
      <pg-setting-row [theme]="theme" label="Animation">
        <pg-dropdown
          [theme]="theme"
          [value]="animations ? 'On' : 'Off'"
          [options]="animationOptions"
          (valueChange)="onAnimationsChange($event)"
        ></pg-dropdown>
      </pg-setting-row>
      <pg-setting-row [theme]="theme" label="Product strip">
        <pg-dropdown
          [theme]="theme"
          [value]="productSourceLabel"
          [options]="productSourceOptions"
          (valueChange)="onProductSourceChange($event)"
        ></pg-dropdown>
      </pg-setting-row>

      <div style="display: flex; gap: 8px; margin-top: 24px;">
        <pg-copy-button
          [theme]="theme"
          label="Copy CSS"
          [getText]="getCssText"
        ></pg-copy-button>
        <pg-copy-button
          [theme]="theme"
          label="Copy Props"
          [getText]="getPropsText"
        ></pg-copy-button>
      </div>
    </div>
  `,
})
export class SettingsPanelComponent {
  @Input() theme!: PanelTheme;
  @Input() modeColors!: ModeColors;
  @Input() mode: "light" | "dark" = "dark";

  readonly pillPlacementOptions = ["In-line", "In-dropdown", "Don't show"];
  readonly dropdownTriggerOptions = ["Auto", "On pill tap", "Don't show"];
  readonly optionsPositionOptions = ["Below", "Above"];
  readonly bgTypeOptions = ["Glass", "Solid"];
  readonly animationOptions = ["On", "Off"];
  readonly productSourceOptions = ["Server items", "Demo catalogue", "Off"];

  @Input() pillPlacement: PillPlacement = "inline";
  @Input() optionsPosition: OptionsPosition = "below";
  @Input() animations = true;
  @Input() dropdownTrigger: DropdownTrigger = "auto";
  @Input() productSource: ProductSource = "server";
  @Input() bgType: BgType = "glass";
  @Input() writtenTextFontSize = "14px";
  @Input() pillFontSize = "14px";
  @Input() optionFontSize = "14px";
  @Input() dropdownBgColor!: { light: string; dark: string };

  @Output() readonly modeChange = new EventEmitter<"light" | "dark">();
  @Output() readonly pillPlacementChange = new EventEmitter<PillPlacement>();
  @Output() readonly optionsPositionChange = new EventEmitter<OptionsPosition>();
  @Output() readonly animationsChange = new EventEmitter<boolean>();
  @Output() readonly dropdownTriggerChange = new EventEmitter<DropdownTrigger>();
  @Output() readonly productSourceChange = new EventEmitter<ProductSource>();
  @Output() readonly bgTypeChange = new EventEmitter<BgType>();
  @Output() readonly writtenTextFontSizeChange = new EventEmitter<string>();
  @Output() readonly pillFontSizeChange = new EventEmitter<string>();
  @Output() readonly optionFontSizeChange = new EventEmitter<string>();
  @Output() readonly dropdownBgColorChange = new EventEmitter<{ light: string; dark: string }>();
  @Output() readonly modeColorChange = new EventEmitter<{
    name: ColorVarName;
    mode: "light" | "dark";
    value: string;
  }>();

  get pillPlacementLabel(): string {
    return this.pillPlacement === "inline"
      ? "In-line"
      : this.pillPlacement === "dropdown"
        ? "In-dropdown"
        : "Don't show";
  }

  get dropdownTriggerLabel(): string {
    return this.dropdownTrigger === "auto"
      ? "Auto"
      : this.dropdownTrigger === "manual"
        ? "On pill tap"
        : "Don't show";
  }

  onModeChange(v: "light" | "dark"): void {
    this.modeChange.emit(v);
  }

  onPillPlacementChange(v: string): void {
    this.pillPlacementChange.emit(
      v === "In-line" ? "inline" : v === "In-dropdown" ? "dropdown" : "hidden",
    );
  }

  onDropdownTriggerChange(v: string): void {
    this.dropdownTriggerChange.emit(
      v === "Auto" ? "auto" : v === "On pill tap" ? "manual" : "hidden",
    );
  }

  onOptionsPositionChange(v: string): void {
    this.optionsPositionChange.emit(v === "Below" ? "below" : "above");
  }

  onBgTypeChange(v: string): void {
    this.bgTypeChange.emit(v === "Glass" ? "glass" : "solid");
  }

  onAnimationsChange(v: string): void {
    this.animationsChange.emit(v === "On");
  }

  get productSourceLabel(): string {
    return this.productSource === "server"
      ? "Server items"
      : this.productSource === "demo"
        ? "Demo catalogue"
        : "Off";
  }

  onProductSourceChange(v: string): void {
    this.productSourceChange.emit(
      v === "Server items" ? "server" : v === "Demo catalogue" ? "demo" : "off",
    );
  }

  onWrittenTextFontSize(v: string): void {
    this.writtenTextFontSizeChange.emit(v);
  }

  onPillFontSize(v: string): void {
    this.pillFontSizeChange.emit(v);
  }

  onOptionFontSize(v: string): void {
    this.optionFontSizeChange.emit(v);
  }

  onDropdownBgColor(v: string): void {
    this.dropdownBgColorChange.emit({ ...this.dropdownBgColor, [this.mode]: v });
  }

  onColor(name: ColorVarName, value: string): void {
    this.modeColorChange.emit({ name, mode: this.mode, value });
  }

  getCssText = (): string =>
    generateCSS(
      this.modeColors,
      this.writtenTextFontSize,
      this.pillFontSize,
      this.optionFontSize,
      this.bgType,
      this.dropdownBgColor,
    );

  getPropsText = (): string =>
    generateProps(
      this.pillPlacement,
      this.mode,
      this.optionsPosition,
      this.animations,
      this.dropdownTrigger,
    );
}
