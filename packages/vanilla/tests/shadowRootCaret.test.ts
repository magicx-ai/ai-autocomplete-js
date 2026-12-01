import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import { extractPlainText, getCursorOffset, plainTextLength } from "../src/dom/cursorUtils";
import type { AutocompleteResponse, AutocompleteResult } from "../src/shared-types";
import { server } from "./mocks/server";
import { mountPoint, type ShadowSelection } from "./mocks/shadowSelection";

/**
 * Caret placement after an exact-match promotion, in a shadow root and in the
 * light DOM.
 *
 * Regression: typing an option's text in full promoted it to a completed param
 * correctly, and then the widget immediately started re-editing the param it
 * had just completed — but only inside a shadow root. Everything typed after
 * that replaced the fresh chip (re-edit's atomic replace), so "Summarize sales"
 * submitted as "sales" with the promoted word gone.
 *
 * The cause is a platform difference in how the caret reads back, not in the
 * promotion: Chromium answers a shadow root's own `Selection` from the
 * canonicalized position, whose form for "immediately after a chip" is "at the
 * end of the chip's own text node". `setCursorOffset` deliberately hops the
 * caret OUT of the `<strong>` at that boundary so the `selectionchange` reader
 * doesn't take it for a tap on the chip — and inside a shadow root that hop is
 * unreadable. See `ShadowSelection` in `./mocks/shadowSelection`, whose
 * canonicalization is transcribed from Chromium 149.
 *
 * Every case here runs in both roots. The light-DOM half is not padding: the
 * fix has to leave it alone, and it is the half that would drift.
 */

const TASK_RESPONSE: AutocompleteResponse = {
  data: {
    raw_query: "",
    input: [],
    suggestions: [
      {
        parameter: "task",
        text: "type",
        required: true,
        options: [
          { text: "email", is_tappable: true, kind: "email" },
          { text: "automation", is_tappable: true, kind: "automation" },
        ],
      },
    ],
  },
  meta: { request_id: "shadow-caret-1", request_at: "2026-03-03T12:00:00Z" },
};

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", () =>
      HttpResponse.json(TASK_RESPONSE),
    ),
  );
});
afterEach(() => {
  document.getSelection()?.removeAllRanges();
});
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

/** A mounted Tier 1 widget, plus the keystroke driver for whichever root it is in. */
interface Harness {
  instance: AIAutocomplete;
  editable: HTMLElement;
  submitted: AutocompleteResult[];
  /** The chip the caret's DOM anchor reports it inside, as the SDK's reader sees it. */
  anchorChipText(): string | null;
  type(text: string): Promise<void>;
  cleanup(): void;
}

/** Drain the microtask queue the SDK batches its renders and caret parks on. */
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Type `text` one character at a time, the way the browser does it.
 *
 * Per character: fire a cancelable `beforeinput` and honour it — the SDK
 * cancels one while re-editing a param and swaps the whole `<strong>` itself,
 * and a browser then neither mutates the DOM nor fires `input`. Otherwise
 * append into the last text node (Chrome inserts a character typed at a
 * trailing chip's edge INSIDE the `<strong>` — verified in both roots), move
 * the caret after it and fire `input`. Then let the SDK render and re-place the
 * caret, and fire the `selectionchange` that follows.
 */
async function typeInto(editable: HTMLElement, selection: Selection, text: string): Promise<void> {
  for (const char of text) {
    const beforeinput = new InputEvent("beforeinput", {
      inputType: "insertText",
      data: char,
      bubbles: true,
      cancelable: true,
    });
    if (editable.dispatchEvent(beforeinput)) {
      const walker = document.createTreeWalker(editable, NodeFilter.SHOW_TEXT);
      let last: Text | null = null;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) last = node as Text;
      if (last) {
        last.data += char;
      } else {
        last = document.createTextNode(char);
        editable.appendChild(last);
      }
      const range = document.createRange();
      range.setStart(last, last.data.length);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
      editable.dispatchEvent(new Event("input", { bubbles: true }));
    }
    // The SDK renders (and re-places the caret) in a microtask, and the browser
    // delivers `selectionchange` as a task afterwards — so the reader under test
    // sees the caret the SDK parked, not the one this fixture wrote. Draining in
    // the wrong order is what made an earlier version of this test pass on the
    // broken build.
    await flush();
    // selectionchange is dispatched at the document even for a caret inside a
    // shadow root (Chromium: not composed, never dispatched at the shadow root).
    document.dispatchEvent(new Event("selectionchange"));
    await flush();
  }
}

async function mount(where: "light" | "shadow"): Promise<Harness> {
  const submitted: AutocompleteResult[] = [];
  const shadow = where === "shadow" ? mountPoint() : null;
  const light = where === "light" ? document.body.appendChild(document.createElement("div")) : null;
  const container = shadow ? shadow.container : (light as HTMLElement);
  const scope: ParentNode = shadow ? shadow.root : (light as HTMLElement);
  const selection: Selection | ShadowSelection = shadow
    ? shadow.selection
    : (document.getSelection() as Selection);

  const instance = new AIAutocomplete(container, {
    apiConfig: { apiKey: "test" },
    onSubmit: (result) => {
      submitted.push(result);
      return true;
    },
  });
  await vi.waitFor(() => {
    expect(instance.getState().filteredOptions).toHaveLength(2);
  });
  instance.setFocused(true);

  const editable = scope.querySelector<HTMLElement>("[data-aia-input]");
  if (!editable) throw new Error(`Tier 1 editor did not render in the ${where} root`);
  editable.focus();

  return {
    instance,
    editable,
    submitted,
    anchorChipText() {
      const anchor = (selection as Selection).anchorNode;
      if (!anchor) return null;
      const el = anchor.nodeType === Node.ELEMENT_NODE ? (anchor as Element) : anchor.parentElement;
      return el?.closest<HTMLElement>("strong[data-param-id]")?.textContent ?? null;
    },
    type: (text) => typeInto(editable, selection as Selection, text),
    cleanup() {
      instance.destroy();
      shadow?.host.remove();
      light?.remove();
    },
  };
}

describe.each(["light", "shadow"] as const)("exact-match promotion in the %s DOM", (where) => {
  it("keeps the promoted text, and submits the whole query, when typing continues", async () => {
    const h = await mount(where);

    await h.type("email");
    // Promotion happened: the typed word is a completed param now, not text the
    // user still owns.
    expect(h.instance.getState().completedParams.map((p) => p.text)).toEqual(["Email"]);

    await h.type(" for Q3");

    expect(h.instance.getState().text).toBe("Email for Q3");
    expect(h.instance.getState().completedParams.map((p) => p.text)).toEqual(["Email"]);
    // The promoted word is still rendered as a chip, and the editable still
    // reads as the full query. When the caret was mistaken for a tap on the
    // chip, re-edit's atomic replace swallowed the chip on the next keystroke.
    expect(h.editable.querySelector("strong[data-param-id]")?.textContent).toBe("Email");
    expect(extractPlainText(h.editable)).toBe("Email for Q3");

    h.editable.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(h.submitted.at(-1)?.query).toBe("Email for Q3");

    h.cleanup();
  });

  it("does not start re-editing the param it just completed", async () => {
    const h = await mount(where);

    await h.type("email");

    expect(h.instance.getState().completedParams.map((p) => p.text)).toEqual(["Email"]);
    expect(h.instance.getState().editingParam).toBeNull();
    // The caret is past the chip: at the end of the editable's plain text, and
    // — where the platform lets that be read at all — anchored outside the
    // `<strong>`. Inside a shadow root Chromium reports the canonicalized
    // position, which is within the chip whatever the SDK set, so only the
    // offset is assertable there; the SDK's own answer (`editingParam`) is what
    // the fix restores.
    expect(getCursorOffset(h.editable)).toBe(plainTextLength(h.editable));
    if (where === "light") expect(h.anchorChipText()).toBeNull();

    // A further caret tick at the same place must not change its mind either —
    // this is the event that used to open re-edit.
    document.dispatchEvent(new Event("selectionchange"));
    expect(h.instance.getState().editingParam).toBeNull();

    h.cleanup();
  });

  it("still opens re-edit when the caret genuinely lands inside the chip", async () => {
    const h = await mount(where);
    await h.type("email");

    // Tapping a completed param is how re-edit is meant to start, and it has to
    // keep working in both roots: the fix suppresses one specific caret — the
    // one the SDK parked at the chip's edge — not chip taps in general.
    const chipText = h.editable.querySelector("strong[data-param-id]")?.firstChild;
    if (!chipText) throw new Error("promotion did not render a chip");
    const selection = (
      where === "shadow"
        ? (h.editable.getRootNode() as ShadowRoot).getSelection()
        : document.getSelection()
    ) as Selection;
    const range = document.createRange();
    range.setStart(chipText, 2);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new Event("selectionchange"));

    expect(h.instance.getState().editingParam?.text).toBe("Email");

    h.cleanup();
  });
});

describe("a light-DOM widget and a shadow-root widget on the same page", () => {
  it("promotes in both without either one's caret answering for the other", async () => {
    // Per-root regression cover: the caret boundary is recorded on the editable
    // that owns it, so two widgets in two roots must not read each other's.
    const light = await mount("light");
    const shadow = await mount("shadow");

    await light.type("email");
    await shadow.type("automation");

    expect(light.instance.getState().completedParams.map((p) => p.text)).toEqual(["Email"]);
    expect(shadow.instance.getState().completedParams.map((p) => p.text)).toEqual(["Automation"]);
    expect(light.instance.getState().editingParam).toBeNull();
    expect(shadow.instance.getState().editingParam).toBeNull();

    await light.type(" today");
    await shadow.type(" today");

    expect(light.instance.getState().text).toBe("Email today");
    expect(shadow.instance.getState().text).toBe("Automation today");

    shadow.cleanup();
    light.cleanup();
  });
});
