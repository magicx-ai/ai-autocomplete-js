import { Component, type TemplateRef, ViewChild } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { FormControl, ReactiveFormsModule } from "@angular/forms";
import { type AutocompleteResult, getCursorOffset } from "@magicx-eng/ai-autocomplete-vanilla";
import { AIAutocompleteComponent } from "../../src/lib/ai-autocomplete/ai-autocomplete.component";
import { installFetchStub } from "../mocks/fetch";
import { MOCK_INITIAL_RESPONSE } from "../mocks/responses";

async function settle(): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  }
}

@Component({
  standalone: true,
  imports: [AIAutocompleteComponent],
  template: `<ai-autocomplete
    [apiConfig]="apiConfig"
    [autoFocus]="autoFocus"
    [pillPlacement]="pillPlacement"
    [mode]="mode"
    [optionsPosition]="optionsPosition"
    [animations]="animations"
    [submitButton]="submitButton"
    [resetOnSubmit]="resetOnSubmit"
    [class]="className"
    (submitted)="onSubmit($event)"
    (resultChange)="onResult($event)"
    (errored)="onError($event)"
  ></ai-autocomplete>`,
})
class HostComponent {
  apiConfig = {
    apiKey: "test_key",
    endpoint: "https://api.ai-autocomplete.com/api/suggest",
  };
  autoFocus = false;
  pillPlacement: "inline" | "dropdown" | "hidden" = "inline";
  mode: "light" | "dark" | "auto" = "light";
  optionsPosition: "above" | "below" = "below";
  animations = true;
  submitButton: TemplateRef<unknown> | null | undefined = undefined;
  resetOnSubmit = true;
  className = "";

  submittedResults: AutocompleteResult[] = [];
  results: AutocompleteResult[] = [];
  errors: Error[] = [];

  @ViewChild(AIAutocompleteComponent) ac!: AIAutocompleteComponent;

  onSubmit(result: AutocompleteResult): void {
    this.submittedResults.push(result);
  }

  onResult(result: AutocompleteResult): void {
    this.results.push(result);
  }

  onError(err: Error): void {
    this.errors.push(err);
  }
}

@Component({
  standalone: true,
  imports: [AIAutocompleteComponent, ReactiveFormsModule],
  template: `
    <ai-autocomplete
      [apiConfig]="apiConfig"
      [autoFocus]="false"
      [formControl]="formControl"
    ></ai-autocomplete>
  `,
})
class HostWithFormComponent {
  apiConfig = {
    apiKey: "test_key",
    endpoint: "https://api.ai-autocomplete.com/api/suggest",
  };
  formControl = new FormControl("");
}

@Component({
  standalone: true,
  imports: [AIAutocompleteComponent],
  template: `
    <ng-template #btn><button class="my-button">Go</button></ng-template>
    <ai-autocomplete
      [apiConfig]="apiConfig"
      [autoFocus]="false"
      [submitButton]="btn"
    ></ai-autocomplete>
  `,
})
class HostWithCustomSubmitComponent {
  apiConfig = {
    apiKey: "test_key",
    endpoint: "https://api.ai-autocomplete.com/api/suggest",
  };
}

describe("AIAutocompleteComponent (Tier 1)", () => {
  let fixture: ComponentFixture<HostComponent>;
  let hostInstance: HostComponent;
  let hostEl: HTMLElement;
  let fetchStub: ReturnType<typeof installFetchStub>;

  beforeEach(async () => {
    fetchStub = installFetchStub();
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    hostInstance = fixture.componentInstance;
    fixture.detectChanges();
    hostEl = fixture.nativeElement as HTMLElement;
    await settle();
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    jest.clearAllMocks();
  });

  it("marks the Tier 1 editor on compositionstart", () => {
    const editor = hostEl.querySelector<HTMLElement>("[data-aia-input]");
    if (!editor) throw new Error("The Tier 1 editor must exist");
    expect(editor.hasAttribute("data-aia-composing")).toBe(false);
    editor.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    expect(editor.getAttribute("data-aia-composing")).toBe("true");
    hostInstance.className = "composition-render";
    fixture.detectChanges();
    expect(hostEl.querySelector("[data-aia-input]")).toBe(editor);
    expect(editor.getAttribute("data-aia-composing")).toBe("true");
  });

  it("removes the Tier 1 composition marker on compositionend", () => {
    const editor = hostEl.querySelector<HTMLElement>("[data-aia-input]");
    if (!editor) throw new Error("The Tier 1 editor must exist");
    editor.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    // Set the start state so this test checks removal independently.
    editor.setAttribute("data-aia-composing", "true");
    editor.textContent = "検索";
    editor.dispatchEvent(new CompositionEvent("compositionend", { data: "検索", bubbles: true }));
    fixture.detectChanges();
    expect(editor.hasAttribute("data-aia-composing")).toBe(false);
  });

  describe("mount and lifecycle", () => {
    it("emits resultChange once the mount request lands, before any submit", () => {
      expect(hostInstance.results).toHaveLength(1);
      expect(hostInstance.results[0]).toEqual({
        query: "",
        raw_query: "",
        completed_params: [],
        identified_params: [],
        is_ready: false,
      });
      expect(hostInstance.submittedResults).toHaveLength(0);
    });

    it("renders the container with magicx-aia data attributes", () => {
      const container = hostEl.querySelector<HTMLDivElement>(".magicx-aia-container");
      expect(container).not.toBeNull();
      expect(container?.getAttribute("data-pill-placement")).toBe("inline");
      expect(container?.getAttribute("data-options-position")).toBe("below");
      expect(container?.getAttribute("data-animations")).toBe("on");
      expect(container?.getAttribute("data-mode")).toBe("light");
    });

    it("renders the contentEditable editor", () => {
      const editor = hostEl.querySelector<HTMLDivElement>("[data-aia-input]");
      expect(editor).not.toBeNull();
      expect(editor?.getAttribute("contenteditable")).toMatch(/plaintext-only|true/);
      expect(editor?.getAttribute("role")).toBe("combobox");
    });

    it("renders the dropdown component", () => {
      expect(hostEl.querySelector("[data-aia-dropdown]")).not.toBeNull();
    });

    it("destroys the controller on teardown", () => {
      const controller = hostInstance.ac.controller;
      expect(controller.destroyed).toBe(false);
      fixture.destroy();
      expect(controller.destroyed).toBe(true);
    });
  });

  describe("imperative API", () => {
    it("exposes focus / blur / reset / setMode on the component instance", () => {
      expect(typeof hostInstance.ac.focus).toBe("function");
      expect(typeof hostInstance.ac.blur).toBe("function");
      expect(typeof hostInstance.ac.reset).toBe("function");
      expect(typeof hostInstance.ac.setMode).toBe("function");
    });

    it("setMode switches the resolved color mode", () => {
      hostInstance.ac.setMode("dark");
      fixture.detectChanges();
      const container = hostEl.querySelector<HTMLDivElement>(".magicx-aia-container");
      expect(container?.getAttribute("data-mode")).toBe("dark");
    });

    it("reset clears the editor text", async () => {
      hostInstance.ac.controller.setValue("Some text");
      await settle();
      hostInstance.ac.reset();
      await settle();
      expect(hostInstance.ac.controller.getState().text).toBe("");
    });
  });

  describe("submit button slots", () => {
    it("renders the default arrow button when submitButton is undefined", () => {
      const btn = hostEl.querySelector<HTMLButtonElement>("button.magicx-aia-submit-button");
      expect(btn).not.toBeNull();
      expect(btn?.getAttribute("aria-label")).toBe("Submit");
    });

    it("hides the button entirely when submitButton is null", () => {
      hostInstance.submitButton = null;
      fixture.detectChanges();
      const btn = hostEl.querySelector("button.magicx-aia-submit-button");
      const slot = hostEl.querySelector(".magicx-aia-submit-slot");
      expect(btn).toBeNull();
      expect(slot).toBeNull();
    });

    it("projects a TemplateRef into the submit slot", async () => {
      TestBed.resetTestingModule();
      installFetchStub();
      TestBed.configureTestingModule({ imports: [HostWithCustomSubmitComponent] });
      const fix = TestBed.createComponent(HostWithCustomSubmitComponent);
      fix.detectChanges();
      await settle();
      fix.detectChanges();
      const slot = fix.nativeElement.querySelector(".magicx-aia-submit-slot");
      expect(slot).not.toBeNull();
      expect(slot?.querySelector(".my-button")).not.toBeNull();
      fix.destroy();
    });
  });

  describe("submit flow", () => {
    it("emits submitted and resets after a default-button click on non-empty state", async () => {
      // Seed some text on the controller so canSubmit() passes.
      hostInstance.ac.controller.setValue("Create a");
      await settle();
      fixture.detectChanges();
      const btn = hostEl.querySelector<HTMLButtonElement>("button.magicx-aia-submit-button");
      btn?.click();
      await settle();
      expect(hostInstance.submittedResults.length).toBe(1);
      expect(hostInstance.submittedResults[0]?.query.length).toBeGreaterThan(0);
      // Reset clears the editor text.
      expect(hostInstance.ac.controller.getState().text).toBe("");
    });

    it("keeps the editor text after submit when resetOnSubmit is false", async () => {
      hostInstance.resetOnSubmit = false;
      fixture.detectChanges();
      hostInstance.ac.controller.setValue("Create a");
      await settle();
      fixture.detectChanges();
      const btn = hostEl.querySelector<HTMLButtonElement>("button.magicx-aia-submit-button");
      btn?.click();
      await settle();
      expect(hostInstance.submittedResults.length).toBe(1);
      expect(hostInstance.ac.controller.getState().text).toBe("Create a");
    });

    // The button path builds its own result and never passes through the
    // core's submit, so the component records it; Enter is the core's to record.
    it("records a button submit in telemetry exactly once", async () => {
      // The server switches funnel telemetry on through the response meta.
      fetchStub.setFetchResponse({
        ...MOCK_INITIAL_RESPONSE,
        meta: { ...MOCK_INITIAL_RESPONSE.meta, funnel_telemetry: true },
      });
      // The mount's response said nothing; reset() fetches one that does.
      hostInstance.ac.controller.reset();
      await settle();
      hostInstance.ac.controller.setValue("Create a");
      await settle();
      fixture.detectChanges();
      const btn = hostEl.querySelector<HTMLButtonElement>("button.magicx-aia-submit-button");
      btn?.click();
      await settle();
      const submits = fetchStub.fetchSpy.mock.calls.filter(
        ([url, init]: [string, RequestInit | undefined]) =>
          url.includes("/api/telemetry/events") && JSON.parse(String(init?.body)).type === "submit",
      );
      expect(submits).toHaveLength(1);
    });

    it("does not emit on click when canSubmit is false", async () => {
      const btn = hostEl.querySelector<HTMLButtonElement>("button.magicx-aia-submit-button");
      btn?.click();
      await settle();
      expect(hostInstance.submittedResults.length).toBe(0);
    });
  });

  describe("pill placement", () => {
    it("renders inline pills when pillPlacement is 'inline'", async () => {
      // Initial mock has at least one actionable pill.
      const inline = hostEl.querySelector("[data-aia-pill-list-container]");
      expect(inline).not.toBeNull();
    });

    it("does not render inline pills when pillPlacement is 'dropdown'", async () => {
      hostInstance.pillPlacement = "dropdown";
      fixture.detectChanges();
      await settle();
      fixture.detectChanges();
      const inline = hostEl.querySelector("[data-aia-pill-list-container]");
      expect(inline).toBeNull();
    });

    it("does not render inline pills when pillPlacement is 'hidden'", async () => {
      hostInstance.pillPlacement = "hidden";
      fixture.detectChanges();
      await settle();
      fixture.detectChanges();
      const inline = hostEl.querySelector("[data-aia-pill-list-container]");
      expect(inline).toBeNull();
    });
  });

  describe("React parity — mount + content", () => {
    it("renders an input with combobox role", () => {
      expect(hostEl.querySelector('[role="combobox"]')).not.toBeNull();
    });

    it("shows dropdown options after mount", () => {
      // MOCK_INITIAL_RESPONSE has email/automation/insight under the task pill.
      const optionText = Array.from(
        hostEl.querySelectorAll<HTMLDivElement>("[data-aia-option]"),
      ).map((el) => el.textContent?.trim());
      expect(optionText).toEqual(expect.arrayContaining(["email", "automation", "insight"]));
    });

    it("shows pill for suggestion placeholder", () => {
      const pillTexts = Array.from(
        hostEl.querySelectorAll<HTMLButtonElement>("[data-aia-pill]"),
      ).map((el) => el.textContent?.trim());
      // Task pill text is "type" in MOCK_INITIAL_RESPONSE.
      expect(pillTexts).toEqual(expect.arrayContaining(["type"]));
    });

    it("selects option on click and adds it as a completed param", async () => {
      const onParamsChange = jest.spyOn(hostInstance.ac.controller, "selectOption");
      const options = Array.from(hostEl.querySelectorAll<HTMLDivElement>("[data-aia-option]"));
      const email = options.find((el) => el.textContent?.trim() === "email");
      email?.click();
      await settle();
      expect(onParamsChange).toHaveBeenCalled();
      expect(hostInstance.ac.controller.getState().completedParams.length).toBeGreaterThan(0);
    });

    it("parks the caret after the trailing space when an option is selected", async () => {
      // Regression test for the caret-stuck bug. After selectOption fires,
      // the editor's plain-text content is "<placeholder> <selected> " and
      // the caret should sit at the END of that text so the next keystroke
      // extends the query — not at the position the user was at before the
      // click.
      const editor = hostEl.querySelector<HTMLDivElement>("[data-aia-input]");
      if (!editor) throw new Error("editor element not found");

      const options = Array.from(hostEl.querySelectorAll<HTMLDivElement>("[data-aia-option]"));
      const email = options.find((el) => el.textContent?.trim() === "email");
      email?.click();
      await settle();

      const text = editor.textContent ?? "";
      expect(text.length).toBeGreaterThan(0);
      expect(text.endsWith(" ")).toBe(true);
      expect(getCursorOffset(editor)).toBe(text.length);
    });

    it("state$ emits a coherent snapshot when an option is selected (no torn fields)", async () => {
      // Direct regression for the underlying cause of the caret-stuck bug:
      // when `state$` was built with combineLatest over the per-field
      // observables, a single store tick produced N intermediate emissions
      // where some fields had already updated and others hadn't — the
      // editor-host directive's first-newParamId refocus would then fire
      // against `caretOffset = 0` (still old) even though `newParamId` was
      // already the new value. With `state$` projected directly off the raw
      // store, every emission carries fully-coherent fields.
      const controller = hostInstance.ac.controller;
      type Snapshot = {
        newParamId: string | null;
        caretOffset: number | null;
        completedParamCount: number;
      };
      const emissions: Snapshot[] = [];
      const sub = controller.state$.subscribe((s) => {
        emissions.push({
          newParamId: s.newParamId,
          caretOffset: s.caretOffset,
          completedParamCount: s.completedParams.length,
        });
      });
      emissions.length = 0;

      const options = Array.from(hostEl.querySelectorAll<HTMLDivElement>("[data-aia-option]"));
      const email = options.find((el) => el.textContent?.trim() === "email");
      email?.click();
      await settle();

      // The first emission where `newParamId` became non-null is the
      // post-selectOption store tick. In a coherent emission, the matching
      // `caretOffset` is the post-selection cursor target (> 0) and the
      // completed-param count has already grown to at least 1.
      const firstWithNewParam = emissions.find((e) => e.newParamId !== null);
      expect(firstWithNewParam).toBeDefined();
      if (!firstWithNewParam) return;
      expect(firstWithNewParam.caretOffset ?? 0).toBeGreaterThan(0);
      expect(firstWithNewParam.completedParamCount).toBeGreaterThanOrEqual(1);

      sub.unsubscribe();
    });

    it("applies custom className on the host", () => {
      hostInstance.className = "my-custom";
      fixture.detectChanges();
      const host = hostEl.querySelector("ai-autocomplete");
      expect(host?.classList.contains("my-custom")).toBe(true);
    });

    it("renders pills inline by default", () => {
      // The mock provides at least one actionable pill; with pillPlacement
      // defaulting to "inline" it lives in [data-aia-pill-list-container].
      const inline = hostEl.querySelector("[data-aia-pill-list-container]");
      expect(inline).not.toBeNull();
      expect(inline?.textContent).toContain("type");
    });
  });

  describe("React parity — appearance settings", () => {
    function container(): HTMLDivElement | null {
      return hostEl.querySelector<HTMLDivElement>(".magicx-aia-container");
    }

    it("has magicx-aia class on the container", () => {
      expect(container()?.classList.contains("magicx-aia")).toBe(true);
    });

    it("sets data-pill-placement=inline by default", () => {
      expect(container()?.getAttribute("data-pill-placement")).toBe("inline");
    });

    it("sets data-pill-placement=dropdown when pillPlacement is dropdown", () => {
      hostInstance.pillPlacement = "dropdown";
      fixture.detectChanges();
      expect(container()?.getAttribute("data-pill-placement")).toBe("dropdown");
    });

    it("sets data-options-position=below by default", () => {
      expect(container()?.getAttribute("data-options-position")).toBe("below");
    });

    it("sets data-options-position=above when optionsPosition is above", () => {
      hostInstance.optionsPosition = "above";
      fixture.detectChanges();
      expect(container()?.getAttribute("data-options-position")).toBe("above");
    });

    it("sets data-animations=on by default", () => {
      expect(container()?.getAttribute("data-animations")).toBe("on");
    });

    it("sets data-animations=off when animations is false", () => {
      hostInstance.animations = false;
      fixture.detectChanges();
      expect(container()?.getAttribute("data-animations")).toBe("off");
    });

    it("sets data-mode=light when mode is light", () => {
      // beforeEach already sets mode="light"; assert the result.
      expect(container()?.getAttribute("data-mode")).toBe("light");
    });

    it("sets data-mode=dark when mode is dark", async () => {
      // Need a fresh fixture so resolveInitialMode runs at mount with mode=dark.
      TestBed.resetTestingModule();
      installFetchStub();
      TestBed.configureTestingModule({ imports: [HostComponent] });
      const fix = TestBed.createComponent(HostComponent);
      fix.componentInstance.mode = "dark";
      fix.detectChanges();
      await settle();
      fix.detectChanges();
      const c = (fix.nativeElement as HTMLElement).querySelector<HTMLDivElement>(
        ".magicx-aia-container",
      );
      expect(c?.getAttribute("data-mode")).toBe("dark");
      fix.destroy();
    });

    it("setMode on the imperative handle switches data-mode", () => {
      hostInstance.ac.setMode("dark");
      fixture.detectChanges();
      expect(container()?.getAttribute("data-mode")).toBe("dark");
    });

    // `data-mode` is bound to `resolvedMode`, the single source of truth that
    // ModeController keeps in sync via its resolve callback. An unrelated CD
    // pass must keep the attribute correct (re-writing the same synced value),
    // not reset it — this is what makes the attribute survive into SSR output
    // and stay consistent with ModeController's runtime updates.
    it("keeps data-mode bound to resolvedMode across change detection", () => {
      hostInstance.ac.setMode("dark");
      fixture.detectChanges();
      expect(container()?.getAttribute("data-mode")).toBe("dark");
      // A second, unrelated CD pass re-writes the same value — no reset.
      fixture.detectChanges();
      expect(container()?.getAttribute("data-mode")).toBe("dark");
    });
  });

  describe("ControlValueAccessor", () => {
    it("integrates with Reactive Forms via formControl", async () => {
      TestBed.resetTestingModule();
      installFetchStub();
      TestBed.configureTestingModule({
        imports: [HostWithFormComponent, ReactiveFormsModule],
      });
      const fix = TestBed.createComponent(HostWithFormComponent);
      fix.detectChanges();
      await settle();
      fix.detectChanges();
      fix.componentInstance.formControl.setValue("From form");
      await settle();
      // Controller should have picked up the form value via writeValue.
      const ac = fix.debugElement.children[0]?.componentInstance as AIAutocompleteComponent;
      expect(ac.controller.getState().text).toBe("From form");
      fix.destroy();
    });

    // Reactive Forms calls writeValue() during dynamic form construction, which
    // can fire BEFORE ngOnInit creates the controller. The pre-init value must
    // be buffered and flushed when the controller exists — otherwise the
    // editor renders empty even though the FormControl had a value set.
    it("preserves form value written before ngOnInit (no clobber by empty controller init)", async () => {
      TestBed.resetTestingModule();
      installFetchStub();
      TestBed.configureTestingModule({
        imports: [HostWithFormComponent, ReactiveFormsModule],
      });
      const fix = TestBed.createComponent(HostWithFormComponent);
      // Seed the form value BEFORE the first detectChanges() — Reactive Forms
      // will call writeValue("preloaded") during the change-detection pass
      // that constructs the component, *before* ngOnInit runs.
      fix.componentInstance.formControl.setValue("preloaded");
      fix.detectChanges();
      await settle();

      const ac = fix.debugElement.children[0]?.componentInstance as AIAutocompleteComponent;
      expect(ac.controller.getState().text).toBe("preloaded");
      fix.destroy();
    });
  });
});
