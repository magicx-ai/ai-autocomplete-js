import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  inject,
  type OnDestroy,
  Output,
  ViewEncapsulation,
} from "@angular/core";
import { FormsModule } from "@angular/forms";
import type { PanelTheme } from "./theme";

// ===== SectionTitle =====

@Component({
  selector: "pg-section-title",
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `
    <p
      [style.color]="theme.title"
      style="font-size: 16px; font-weight: 600; margin: 24px 0 12px;
             font-family: Inter, sans-serif; transition: color 0.3s;"
    >
      <ng-content></ng-content>
    </p>
  `,
})
export class SectionTitleComponent {
  @Input() theme!: PanelTheme;
}

// ===== SettingRow =====

@Component({
  selector: "pg-setting-row",
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `
    <div style="display: flex; align-items: center; gap: 16px; margin-bottom: 10px;">
      <span
        [style.color]="theme.label"
        style="flex: 1; font-size: 14px; font-family: Inter, sans-serif; transition: color 0.3s;"
        >{{ label }}</span
      >
      <div style="flex: 1;"><ng-content></ng-content></div>
    </div>
  `,
})
export class SettingRowComponent {
  @Input() theme!: PanelTheme;
  @Input() label = "";
}

// ===== PillInput (text) =====

@Component({
  selector: "pg-pill-input",
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `
    <input
      type="text"
      [ngModel]="value"
      (ngModelChange)="valueChange.emit($event)"
      spellcheck="false"
      [style.background]="theme.inputBg"
      [style.color]="theme.inputText"
      style="width: 100%; padding: 10px 16px; font-size: 14px; font-family: Inter, sans-serif;
             border: none; border-radius: 999px; outline: none;"
    />
  `,
})
export class PillInputComponent {
  @Input() theme!: PanelTheme;
  @Input() value = "";
  @Output() readonly valueChange = new EventEmitter<string>();
}

// ===== ColorPillInput (hex + color picker) =====

@Component({
  selector: "pg-color-pill-input",
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `
    <div style="position: relative;">
      <input
        type="text"
        [ngModel]="display"
        (ngModelChange)="onTextChange($event)"
        placeholder="000000"
        spellcheck="false"
        [style.background]="theme.inputBg"
        [style.color]="theme.inputText"
        style="width: 100%; padding: 10px 16px; font-size: 14px; font-family: Inter, sans-serif;
               border: none; border-radius: 999px; outline: none;"
      />
      <input
        type="color"
        [ngModel]="value || '#000000'"
        (ngModelChange)="valueChange.emit($event)"
        style="position: absolute; right: 10px; top: 50%; transform: translateY(-50%);
               width: 20px; height: 20px; padding: 0; border: none; background: transparent;
               cursor: pointer; opacity: 0;"
      />
      <div
        [style.background]="value || '#000'"
        [style.border]="'1px solid ' + theme.swatchBorder"
        style="position: absolute; right: 10px; top: 50%; transform: translateY(-50%);
               width: 16px; height: 16px; border-radius: 4px; pointer-events: none;"
      ></div>
    </div>
  `,
})
export class ColorPillInputComponent {
  @Input() theme!: PanelTheme;
  @Input() value = "";
  @Output() readonly valueChange = new EventEmitter<string>();

  get display(): string {
    return this.value.replace(/^#/, "").toUpperCase();
  }

  onTextChange(raw: string): void {
    const cleaned = raw.replace(/^#/, "");
    this.valueChange.emit(cleaned.length > 0 ? `#${cleaned}` : "");
  }
}

// ===== ModeToggle =====

@Component({
  selector: "pg-mode-toggle",
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `
    <div
      [style.border]="'2px solid ' + theme.panelBorder"
      style="display: flex; border-radius: 999px; overflow: hidden; margin-bottom: 10px;
             transition: border-color 0.3s;"
    >
      <button
        type="button"
        (click)="valueChange.emit('dark')"
        [style.background]="value === 'dark' ? theme.toggleActiveBg : 'transparent'"
        [style.color]="value === 'dark' ? '#fff' : theme.label"
        style="flex: 1; padding: 10px 0; font-size: 14px; font-family: Inter, sans-serif;
               border: none; border-radius: 999px; cursor: pointer; transition: background 0.2s, color 0.2s;"
      >
        Dark
      </button>
      <button
        type="button"
        (click)="valueChange.emit('light')"
        [style.background]="value === 'light' ? theme.toggleActiveBg : 'transparent'"
        [style.color]="value === 'light' ? '#fff' : theme.label"
        style="flex: 1; padding: 10px 0; font-size: 14px; font-family: Inter, sans-serif;
               border: none; border-radius: 999px; cursor: pointer; transition: background 0.2s, color 0.2s;"
      >
        Light
      </button>
    </div>
  `,
})
export class ModeToggleComponent {
  @Input() theme!: PanelTheme;
  @Input() value: "light" | "dark" = "dark";
  @Output() readonly valueChange = new EventEmitter<"light" | "dark">();
}

// ===== Dropdown =====

@Component({
  selector: "pg-dropdown",
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `
    <div style="position: relative;">
      <select
        [ngModel]="value"
        (ngModelChange)="valueChange.emit($event)"
        [style.background]="theme.inputBg"
        [style.color]="theme.inputText"
        style="width: 100%; padding: 10px 36px 10px 16px; font-size: 14px;
               font-family: Inter, sans-serif; border: none; border-radius: 999px;
               outline: none; cursor: pointer; appearance: none; -webkit-appearance: none;"
      >
        <option *ngFor="let opt of options" [value]="opt">{{ opt }}</option>
      </select>
      <svg
        style="position: absolute; right: 14px; top: 50%; transform: translateY(-50%); pointer-events: none;"
        width="12"
        height="12"
        viewBox="0 0 12 12"
        fill="none"
        role="img"
        aria-label="chevron"
      >
        <path
          d="M3 4.5L6 7.5L9 4.5"
          stroke="#b0b0b0"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </div>
  `,
})
export class DropdownComponent {
  @Input() theme!: PanelTheme;
  @Input() value = "";
  @Input() options: string[] = [];
  @Output() readonly valueChange = new EventEmitter<string>();
}

// ===== CopyButton =====

@Component({
  selector: "pg-copy-button",
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  template: `
    <button
      type="button"
      (click)="handleClick()"
      [style.background]="copied ? theme.toggleActiveBg : 'transparent'"
      [style.color]="copied ? '#fff' : theme.label"
      [style.border]="'1px solid ' + theme.panelBorder"
      style="flex: 1; padding: 10px 0; font-size: 13px; font-family: Inter, sans-serif;
             font-weight: 500; border-radius: 999px; cursor: pointer; transition: all 0.2s;"
    >
      {{ copied ? "Copied!" : label }}
    </button>
  `,
})
export class CopyButtonComponent implements OnDestroy {
  @Input() theme!: PanelTheme;
  @Input() label = "";
  @Input() getText!: () => string;

  copied = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly cdr = inject(ChangeDetectorRef);

  ngOnDestroy(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
  }

  handleClick(): void {
    void navigator.clipboard.writeText(this.getText());
    this.copied = true;
    this.cdr.markForCheck();
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.copied = false;
      this.cdr.markForCheck();
    }, 2000);
  }
}
