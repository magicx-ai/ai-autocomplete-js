import {
  Directive,
  ElementRef,
  forwardRef,
  Input,
  inject,
  type OnDestroy,
  type OnInit,
  Renderer2,
} from "@angular/core";
import { type ControlValueAccessor, NG_VALUE_ACCESSOR } from "@angular/forms";
import { Subject, takeUntil } from "rxjs";
import type { AIAutocompleteController } from "../controller/ai-autocomplete.controller";

/**
 * Tier 2 input binder. Attach to a `<textarea>` or `<input>` and pass an
 * {@link AIAutocompleteController}:
 *
 * ```html
 * <textarea [aiaInput]="ac"></textarea>
 * ```
 *
 * The directive wires the input's events (input/keydown/focus/blur) to the
 * controller, mirrors controller state into ARIA attributes
 * (`role="combobox"`, `aria-expanded`, `aria-activedescendant`,
 * `aria-autocomplete`, `aria-controls`), and implements
 * {@link ControlValueAccessor} so the host element participates in Reactive
 * Forms out of the box:
 *
 * ```html
 * <textarea [aiaInput]="ac" [formControl]="myControl"></textarea>
 * ```
 *
 * Per the React hook's behavior, the first typed character is auto-capitalized
 * — typing "h" becomes "H" before being forwarded to the controller. The
 * cursor position is preserved across that rewrite.
 *
 * @public
 */
@Directive({
  selector: "[aiaInput]",
  standalone: true,
  host: {
    role: "combobox",
    "aria-autocomplete": "list",
    "(input)": "onInput($event)",
    "(keydown)": "onKeyDown($event)",
    "(keyup)": "onCaretMove()",
    "(mouseup)": "onCaretMove()",
    "(focus)": "onFocus()",
    "(blur)": "onBlur()",
  },
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      // eslint-disable-next-line @typescript-eslint/no-use-before-define
      useExisting: forwardRef(() => AIAutocompleteInputDirective),
      multi: true,
    },
  ],
})
export class AIAutocompleteInputDirective implements OnInit, OnDestroy, ControlValueAccessor {
  /**
   * The {@link AIAutocompleteController} that owns the autocomplete state.
   * Required. The directive throws on init if this is missing.
   */
  @Input("aiaInput") controller!: AIAutocompleteController;

  private readonly el = inject<ElementRef<HTMLInputElement | HTMLTextAreaElement>>(ElementRef);
  private readonly renderer = inject(Renderer2);
  private readonly destroy$ = new Subject<void>();

  private onChangeFn: (value: string) => void = noop;
  private onTouchedFn: () => void = noop;
  // Timestamp of the last `input` event. A `keyup`/`select` that fires within
  // this window is the tail of a keystroke, not a deliberate caret move, so we
  // skip the caret-move handler there (mirrors the editor host's selectionchange
  // guard). performance.now() is monotonic; 0 means "no input yet".
  private lastInputAt = 0;
  // Tracks the most-recently-promoted param so we only reposition the caret
  // once per option selection (mirrors the editor host's post-promote refocus).
  private lastSeenParamId = "";
  // Holds a value written by Reactive Forms before ngOnInit ran. Reactive
  // Forms can call writeValue() during dynamic form construction (e.g. when
  // a control is patched at the moment the directive is created), and our
  // controller binding may not be initialized yet. We stash the value here
  // and flush it into the controller in ngOnInit *before* subscribing to
  // text$, otherwise text$'s initial "" emission would clobber the form
  // value the textarea already shows. `undefined` means "no pending write".
  private pendingWriteValue: string | undefined;

  ngOnInit(): void {
    if (!this.controller) {
      throw new Error('[aiaInput] requires a controller — use `[aiaInput]="myController"`.');
    }

    if (this.pendingWriteValue !== undefined) {
      this.controller.setValue(this.pendingWriteValue);
      this.pendingWriteValue = undefined;
    }

    const el = this.el.nativeElement;
    this.renderer.setAttribute(el, "aria-controls", this.controller.listboxId);

    // Sync editor text → DOM. Skips the write when values already match, so
    // user keystrokes don't fight with our writeback. Preserves the caret
    // position when we do write (and the element still has focus).
    this.controller.text$.pipe(takeUntil(this.destroy$)).subscribe((text) => {
      if (el.value === text) return;
      const wasFocused = typeof document !== "undefined" && document.activeElement === el;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      this.renderer.setProperty(el, "value", text);
      if (wasFocused && start != null && end != null) {
        const clampedStart = Math.min(start, text.length);
        const clampedEnd = Math.min(end, text.length);
        try {
          el.setSelectionRange(clampedStart, clampedEnd);
        } catch {
          // `setSelectionRange` throws on some input types (e.g. "number");
          // safe to ignore — those inputs don't have a meaningful selection.
        }
      }
    });

    this.controller.isDropdownOpen$.pipe(takeUntil(this.destroy$)).subscribe((isOpen) => {
      this.renderer.setAttribute(el, "aria-expanded", String(isOpen));
    });

    this.controller.activeIndex$.pipe(takeUntil(this.destroy$)).subscribe((idx) => {
      if (idx >= 0) {
        this.renderer.setAttribute(
          el,
          "aria-activedescendant",
          `${this.controller.listboxId}-option-${idx}`,
        );
      } else {
        this.renderer.removeAttribute(el, "aria-activedescendant");
      }
    });

    // After an option selection promotes a param, the core appends its text and
    // stamps `caretOffset` at the end of the inserted text. The text$ subscriber
    // above writes the new value but *restores the pre-write caret* (correct for
    // typing echoes, wrong here), so we move the caret to the promoted position.
    // Keyed on newParamId so it fires once per selection, not on every tick.
    // Registered after text$ so the new value is in the DOM before we seek.
    this.controller.newParamId$.pipe(takeUntil(this.destroy$)).subscribe((id) => {
      const current = id ?? "";
      if (current && current !== this.lastSeenParamId) {
        this.lastSeenParamId = current;
        const offset = this.controller.getState().caretOffset ?? el.value.length;
        const clamped = Math.min(Math.max(offset, 0), el.value.length);
        const focused = typeof document !== "undefined" && document.activeElement === el;
        // Where a pick does not focus the field (a touch device by default,
        // `focusInputOnSelect`), the keyboard stays away: no focus, and no
        // caret either (`setSelectionRange` focuses the field in Safari). The
        // next tap on the field places the caret.
        if (!focused && !this.controller.focusesInputOnSelect()) return;
        // Only grab focus if we don't already have it — don't yank focus back
        // from wherever the user moved it after selecting (e.g. a host-app
        // button). setSelectionRange still positions the caret regardless.
        if (!focused && typeof document !== "undefined") el.focus();
        try {
          el.setSelectionRange(clamped, clamped);
        } catch {
          // Some input types (e.g. "number") don't support setSelectionRange.
        }
      } else if (!current) {
        this.lastSeenParamId = "";
      }
    });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  // === Event handlers (wired via host metadata above) ===

  /**
   * Auto-capitalizes the first character on the user's first keystroke so the
   * server receives "Create" instead of "create". Matches React's
   * `handleChange` in `useAIAutocomplete`. Skipped during IME composition so
   * we don't disrupt multi-keystroke input methods (Pinyin, Hangul, etc.).
   */
  onInput(event: Event): void {
    // Stamp the input time before anything else. The autocapitalize path below
    // calls setSelectionRange, which can synchronously fire a `select` event →
    // onCaretMove; stamping first ensures that event falls inside the guard
    // window and is treated as part of this keystroke, not a caret move.
    this.lastInputAt = performance.now();
    const target = event.target as HTMLInputElement | HTMLTextAreaElement;
    const raw = target.value;
    const isComposing = (event as InputEvent).isComposing === true;
    const shouldCapitalize = raw.length > 0 && !isComposing && raw[0] !== raw[0].toUpperCase();

    let next = raw;
    if (shouldCapitalize) {
      const start = target.selectionStart;
      const end = target.selectionEnd;
      next = raw[0].toUpperCase() + raw.slice(1);
      this.renderer.setProperty(target, "value", next);
      if (start != null && end != null) {
        try {
          target.setSelectionRange(start, end);
        } catch {
          // See note in ngOnInit's text$ subscriber.
        }
      }
    }

    this.controller.handleTextChange(next);
    // Sync the real caret into the core. The dropdown's auto-trigger gate only
    // opens when the caret is at the end of the text; without this, the core's
    // `caretOffset` stays pinned at whatever a prior promote/select set it to
    // and goes stale as the user keeps typing, wedging the dropdown closed.
    // selectionStart is null on some input types (number/email/color); treat
    // that as "caret at end" rather than feeding null into the core.
    this.controller.handleCaretAfterInput(target.selectionStart ?? target.value.length);
    this.onChangeFn(next);
  }

  onKeyDown(event: KeyboardEvent): void {
    this.controller.handleKeyDown(event);
  }

  /**
   * Caret moved by something other than typing — arrow keys, Home/End, or a
   * mouse click/drag (keyup + mouseup). Forward the new offset so the core can
   * re-evaluate the caret-at-end dropdown gate (and exit re-edit if the caret
   * left the region). We deliberately do NOT listen for the `select` event:
   * programmatic `setSelectionRange` calls (the text$ writeback, the post-select
   * caret reposition) fire it in jsdom/some browsers, which would re-enter here
   * and clobber `caretOffset`. `keyup`/`mouseup` only fire for real user input.
   * Skipped right after an `input` event, where the caret is already handled by
   * `handleCaretAfterInput` above.
   */
  onCaretMove(): void {
    if (performance.now() - this.lastInputAt < 50) return;
    const el = this.el.nativeElement;
    // selectionStart is null on some input types — treat as caret at end.
    this.controller.handleCaretMove(el.selectionStart ?? el.value.length);
  }

  onFocus(): void {
    this.controller.setFocused(true);
  }

  onBlur(): void {
    this.controller.setFocused(false);
    this.onTouchedFn();
  }

  // === ControlValueAccessor ===

  writeValue(value: string | null): void {
    const next = value ?? "";
    this.renderer.setProperty(this.el.nativeElement, "value", next);
    // If Angular calls writeValue() before ngOnInit (possible during dynamic
    // form construction), queue the value and let ngOnInit flush it. We
    // can't push it into the controller now because either the controller
    // binding hasn't resolved yet, or text$'s initial subscription would
    // overwrite it moments later.
    if (this.controller) {
      this.controller.setValue(next);
    } else {
      this.pendingWriteValue = next;
    }
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChangeFn = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouchedFn = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.renderer.setProperty(this.el.nativeElement, "disabled", disabled);
  }
}

function noop(): void {
  // Default no-op callback for CVA — overwritten by Angular's form bridge.
}
