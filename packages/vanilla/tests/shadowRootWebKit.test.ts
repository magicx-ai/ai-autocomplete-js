import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import { extractPlainText, getCursorOffset } from "../src/dom/cursorUtils";
import { renderEditableContent } from "../src/render/renderEditable";
import type { AutocompleteResponse } from "../src/shared-types";
import { server } from "./mocks/server";
import { mountPointWebKit, type WebKitShadowMount } from "./mocks/shadowSelection";

/**
 * Typing into a widget mounted inside a shadow root, in an engine whose shadow
 * roots have no `Selection` of their own (WebKit).
 *
 * Regression: in Safari (and every iOS browser) typing "Tube" into the
 * shadow-mounted Tier 1 editor produced "ebuT". `getSelectionFor` fell back to
 * the document selection, whose anchor WebKit retargets to the shadow host; the
 * caret read as "not in the editor", so `renderEditable` rebuilt the content
 * without restoring it, the live selection collapsed to the front of the
 * editor, and the next character landed at index 0. Chrome was unaffected: its
 * shadow roots own a `Selection`.
 *
 * jsdom has neither `ShadowRoot.getSelection()` nor `getComposedRanges()`, so
 * the engine's shape is a stand-in (`WebKitDocumentSelection`) transcribed
 * from WebKit 26.0 / 26.6, and the keystroke driver inserts each character
 * where that selection's live range sits — which is what makes the reversal
 * reproducible on the old code. The real thing was verified in Playwright
 * WebKit against the built bundle.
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
  meta: { request_id: "shadow-webkit-1", request_at: "2026-03-03T12:00:00Z" },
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
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Type `text` the way WebKit does it: each character goes in at the live
 * selection's start — a text node's data, or a new text node at an element
 * child index — and the caret is collapsed after it. Then the SDK's render
 * microtask runs and the document's `selectionchange` follows.
 */
async function typeInto(editable: HTMLElement, mount: WebKitShadowMount, text: string) {
  for (const char of text) {
    const beforeinput = new InputEvent("beforeinput", {
      inputType: "insertText",
      data: char,
      bubbles: true,
      cancelable: true,
    });
    if (editable.dispatchEvent(beforeinput)) {
      const live = mount.selection.liveRange();
      if (!live) throw new Error("no caret to type at");
      const { startContainer, startOffset } = live;
      if (startContainer.nodeType === Node.TEXT_NODE) {
        const node = startContainer as Text;
        node.insertData(startOffset, char);
        mount.selection.collapse(node, startOffset + 1);
      } else {
        const node = document.createTextNode(char);
        startContainer.insertBefore(node, startContainer.childNodes[startOffset] ?? null);
        mount.selection.collapse(node, 1);
      }
      editable.dispatchEvent(new Event("input", { bubbles: true }));
    }
    await flush();
    document.dispatchEvent(new Event("selectionchange"));
    await flush();
  }
}

async function mountWidget(options: { composedRanges?: boolean } = {}) {
  const mount = mountPointWebKit(options);
  const instance = new AIAutocomplete(mount.container, {
    apiConfig: { apiKey: "test" },
    onSubmit: () => true,
  });
  await vi.waitFor(() => {
    expect(instance.getState().filteredOptions).toHaveLength(2);
  });
  const editable = mount.root.querySelector<HTMLElement>("[data-aia-input]");
  if (!editable) throw new Error("Tier 1 editor did not render in the shadow root");
  editable.focus();
  instance.setFocused(true);
  // The click that focuses a real editor also places its caret.
  mount.selection.collapse(editable, 0);
  return {
    instance,
    editable,
    mount,
    cleanup() {
      instance.destroy();
      mount.cleanup();
    },
  };
}

describe("getCursorOffset in a WebKit-shaped shadow root", () => {
  let mount: WebKitShadowMount;
  afterEach(() => mount.cleanup());

  it("reads the caret through getComposedRanges, not the retargeted anchor", () => {
    mount = mountPointWebKit();
    const editor = document.createElement("div");
    editor.textContent = "Tube";
    mount.container.appendChild(editor);
    mount.selection.collapse(editor.firstChild as Text, 3);

    // The document selection's own anchor is outside the editor…
    expect(editor.contains(mount.selection.anchorNode)).toBe(false);
    // …and the SDK still reads the caret from inside it.
    expect(getCursorOffset(editor)).toBe(3);
  });

  it("asks the way Safari 17–18 expect when the options object is refused", () => {
    mount = mountPointWebKit();
    mount.selection.signature = "legacy";
    const editor = document.createElement("div");
    editor.textContent = "Tube";
    mount.container.appendChild(editor);
    mount.selection.collapse(editor.firstChild as Text, 2);

    expect(getCursorOffset(editor)).toBe(2);
  });

  it("reads null, not a wrong offset, when the caret is elsewhere on the page", () => {
    mount = mountPointWebKit();
    const editor = document.createElement("div");
    editor.textContent = "Tube";
    mount.container.appendChild(editor);
    const other = document.createElement("p");
    other.textContent = "page";
    document.body.appendChild(other);
    mount.selection.collapse(other.firstChild as Text, 1);

    expect(getCursorOffset(editor)).toBeNull();
    other.remove();
  });
});

describe("renderEditableContent when the caret cannot be read", () => {
  it("restores the caret to the end of a focused editor instead of leaving it at zero", () => {
    // The light DOM here stands in for an engine with neither
    // `ShadowRoot.getSelection()` nor `getComposedRanges()` (iOS before 17):
    // the editor has focus, the SDK can't see where its caret is.
    const input = document.createElement("div");
    input.setAttribute("contenteditable", "true");
    input.tabIndex = 0;
    document.body.appendChild(input);
    input.focus();
    document.getSelection()?.removeAllRanges();
    expect(getCursorOffset(input)).toBeNull();

    renderEditableContent({
      input,
      segments: [{ type: "text", value: "Tube" }],
      newParamId: null,
      editingParamId: null,
      placeholderText: "",
      isFocused: true,
    });

    expect(getCursorOffset(input)).toBe(4);
    input.remove();
  });

  it("leaves the selection alone when the editor does not actually have focus", () => {
    // `isFocused` can be set through the API; a render must not pull the
    // page's selection into an editor the user isn't in.
    const input = document.createElement("div");
    input.setAttribute("contenteditable", "true");
    document.body.appendChild(input);
    document.getSelection()?.removeAllRanges();

    renderEditableContent({
      input,
      segments: [{ type: "text", value: "Tube" }],
      newParamId: null,
      editingParamId: null,
      placeholderText: "",
      isFocused: true,
    });

    expect(getCursorOffset(input)).toBeNull();
    input.remove();
  });
});

describe("typing into a shadow-mounted widget with a WebKit-shaped selection", () => {
  it("types 'Tube' and reads 'Tube' — every character lands after the last", async () => {
    const h = await mountWidget();

    await typeInto(h.editable, h.mount, "Tube");

    expect(extractPlainText(h.editable)).toBe("Tube");
    expect(h.instance.getState().text).toBe("Tube");
    expect(getCursorOffset(h.editable)).toBe(4);

    h.cleanup();
  });

  it("types 'Tube' in an engine with no getComposedRanges at all (iOS before 17)", async () => {
    // The caret can't be read here, only written: `renderEditable` restores it
    // to the end of the text, and that write has to go through `collapse()` —
    // an `addRange()` into the shadow tree would be dropped just the same.
    const h = await mountWidget({ composedRanges: false });
    expect(typeof (h.mount.selection as { getComposedRanges?: unknown }).getComposedRanges).toBe(
      "undefined",
    );

    await typeInto(h.editable, h.mount, "Tube");

    expect(extractPlainText(h.editable)).toBe("Tube");
    expect(h.instance.getState().text).toBe("Tube");
    // Still unreadable — the fallback is what kept the order, not a read.
    expect(getCursorOffset(h.editable)).toBeNull();
    const live = h.mount.selection.liveRange();
    expect(live?.startContainer.textContent).toBe("Tube");
    expect(live?.startOffset).toBe(4);

    h.cleanup();
  });

  it("keeps a promoted chip and the text typed after it", async () => {
    const h = await mountWidget();

    await typeInto(h.editable, h.mount, "email");
    expect(h.instance.getState().completedParams.map((p) => p.text)).toEqual(["Email"]);

    await typeInto(h.editable, h.mount, " for Q3");

    expect(h.instance.getState().text).toBe("Email for Q3");
    expect(h.instance.getState().completedParams.map((p) => p.text)).toEqual(["Email"]);
    expect(h.editable.querySelector("strong[data-param-id]")?.textContent).toBe("Email");
    expect(extractPlainText(h.editable)).toBe("Email for Q3");

    h.cleanup();
  });
});
