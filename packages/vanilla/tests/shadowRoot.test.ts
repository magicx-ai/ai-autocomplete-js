import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import { cursorIsAtEnd, getCursorOffset, plainTextLength } from "../src/dom/cursorUtils";
import type { AutocompleteResponse } from "../src/shared-types";
import { server } from "./mocks/server";
import { mountPoint } from "./mocks/shadowSelection";

/**
 * Mounting inside a shadow root.
 *
 * Consumers embed the widget in the light DOM of arbitrary customer sites,
 * where every page rule reaches it. The consumer-isolation reset in
 * appearance.css keeps a site's element and universal rules out (a bare
 * `footer { padding: 3rem }` no longer repaints the dropdown footer), but a
 * rule that names a class or id still reaches in. A shadow root is the
 * complete fix; these are the assertions that the SDK survives one.
 *
 * jsdom caveat, and why the style assertions are structural: jsdom implements
 * the shadow DOM *tree* faithfully (selectors, `getRootNode`, adopted
 * stylesheets) but not shadow style *scoping* — `getComputedStyle` there
 * resolves document rules against shadow content and ignores a shadow root's
 * own stylesheet entirely. So a computed-style assertion would report the
 * opposite of the browser in both directions. What jsdom can prove is the
 * mechanism that produces the isolation: the SDK's stylesheet is attached to
 * the root the widget was mounted in, and the widget's elements are not
 * reachable from the document tree — which is exactly what a page selector
 * can and cannot match.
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
          { text: "insight", is_tappable: true, kind: "insight" },
          { text: "report", is_tappable: true, kind: "report" },
        ],
      },
    ],
  },
  meta: { request_id: "shadow-1", request_at: "2026-03-03T12:00:00Z" },
};

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => server.resetHandlers());
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

function respondWithTask() {
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", () =>
      HttpResponse.json(TASK_RESPONSE),
    ),
  );
}

/** How many SDK stylesheets a root carries, by either route. */
function sheetCount(root: Document | ShadowRoot): number {
  const adopted = (root as { adoptedStyleSheets?: CSSStyleSheet[] }).adoptedStyleSheets;
  const scope: ParentNode = root.nodeType === Node.DOCUMENT_NODE ? (root as Document).head : root;
  return (
    (Array.isArray(adopted) ? adopted.length : 0) +
    scope.querySelectorAll("style[data-magicx-aia]").length
  );
}

/** Where the SDK's stylesheet lands: an adopted sheet, or the `<style>` fallback. */
function hasSdkStyles(root: Document | ShadowRoot): boolean {
  const adopted = (root as { adoptedStyleSheets?: CSSStyleSheet[] }).adoptedStyleSheets;
  if (Array.isArray(adopted) && adopted.length > 0) return true;
  const scope: ParentNode = root.nodeType === Node.DOCUMENT_NODE ? (root as Document).head : root;
  return scope.querySelector("style[data-magicx-aia]") !== null;
}

describe("mounted inside an open shadow root", () => {
  it("injects its stylesheet into the shadow root, not the document", () => {
    respondWithTask();
    const { host, root, container } = mountPoint();
    // The document may already carry the stylesheet from another mount in this
    // file; what matters is that a shadow mount doesn't style the document
    // *instead* of its own root.
    const documentStyledBefore = hasSdkStyles(document);

    const instance = new AIAutocomplete(container, { apiConfig: { apiKey: "test" } });

    expect(hasSdkStyles(root)).toBe(true);
    expect(hasSdkStyles(document)).toBe(documentStyledBefore);

    instance.destroy();
    host.remove();
  });

  it("styles both roots when a light-DOM and a shadow-root widget share a page", () => {
    respondWithTask();
    // Regression: style injection was guarded by a module-level boolean, so
    // whichever root mounted first got the stylesheet and the other rendered
    // bare. The guard is per-root now.
    const light = document.createElement("div");
    document.body.appendChild(light);
    const lightInstance = new AIAutocomplete(light, { apiConfig: { apiKey: "test" } });

    const { host, root, container } = mountPoint();
    const shadowInstance = new AIAutocomplete(container, { apiConfig: { apiKey: "test" } });

    expect(hasSdkStyles(document)).toBe(true);
    expect(hasSdkStyles(root)).toBe(true);
    // Each root by the route that suits it: the document keeps the `<style>`
    // element it has always had (adopted sheets would sort above consumer CSS
    // injected after mount), the shadow root adopts the shared constructable
    // sheet — one parse however many roots take it.
    expect(document.head.querySelector("style[data-magicx-aia]")).not.toBeNull();
    expect(sheetCount(root)).toBe(1);

    // ...in either order: a second shadow root mounted after both still gets it.
    const second = mountPoint();
    const secondInstance = new AIAutocomplete(second.container, { apiConfig: { apiKey: "test" } });
    expect(hasSdkStyles(second.root)).toBe(true);
    expect(sheetCount(second.root)).toBe(1);
    // Where the engine has constructable stylesheets it's the same sheet
    // object adopted again, not a second parse of the CSS. (jsdom leaves
    // `adoptedStyleSheets` unset until assigned, so it exercises the `<style>`
    // fallback instead — the browser path is covered by the shape of the
    // check, not by jsdom.)
    const adopted = second.root.adoptedStyleSheets;
    if (Array.isArray(adopted) && adopted.length > 0) {
      expect(adopted[0]).toBe(root.adoptedStyleSheets[0]);
    }

    secondInstance.destroy();
    second.host.remove();
    shadowInstance.destroy();
    host.remove();
    lightInstance.destroy();
    light.remove();
  });

  it("honours an explicit styleRoot override", () => {
    respondWithTask();
    const { host, root, container } = mountPoint();
    const elsewhere = document.createElement("div").attachShadow({ mode: "open" });

    const instance = new AIAutocomplete(container, {
      apiConfig: { apiKey: "test" },
      styleRoot: elsewhere,
    });

    expect(hasSdkStyles(elsewhere)).toBe(true);
    expect(hasSdkStyles(root)).toBe(false);

    instance.destroy();
    host.remove();
  });

  it("types, filters and keeps the caret at the end after selecting a suggestion", async () => {
    respondWithTask();
    // Cleared so the assertion at the end — that nothing was written to the
    // document's selection — reads this test's own interactions, not a caret
    // an earlier test left in the (document-global) selection.
    document.getSelection()?.removeAllRanges();
    const { host, root, container, selection } = mountPoint();
    const instance = new AIAutocomplete(container, { apiConfig: { apiKey: "test" } });

    await vi.waitFor(() => {
      expect(instance.getState().filteredOptions).toHaveLength(4);
    });
    instance.setFocused(true);

    const editable = root.querySelector<HTMLElement>("[data-aia-input]");
    if (!editable) throw new Error("Tier 1 editor did not render inside the shadow root");
    editable.focus();

    // Typing: the browser mutates the contentEditable and moves the caret, the
    // SDK reads both back. Reading the caret is the shadow-sensitive half — it
    // comes from the selection, which belongs to the shadow root.
    editable.textContent = "em";
    const range = document.createRange();
    // biome-ignore lint/style/noNonNullAssertion: just assigned above
    range.setStart(editable.firstChild!, 2);
    range.collapse(true);
    selection.addRange(range);
    editable.dispatchEvent(new Event("input", { bubbles: true }));

    expect(instance.getState().text).toBe("Em");
    expect(instance.getState().caretOffset).toBe(2);
    await vi.waitFor(() => {
      expect(instance.getState().filteredOptions.map((o) => o.text)).toEqual(["email"]);
    });

    // Selecting the suggestion rewrites the query and parks the caret at its
    // end. That write goes through the shadow root's own selection; against
    // the document's it would land on the host (WebKit) or nowhere, leaving
    // the next keystroke at offset 0.
    const option = root.querySelector<HTMLElement>("[data-aia-option]");
    expect(option?.textContent).toContain("email");
    option?.click();

    await vi.waitFor(() => {
      expect(instance.getState().text).not.toBe("Em");
    });
    expect(instance.getState().text.length).toBeGreaterThan(0);
    expect(getCursorOffset(editable)).toBe(plainTextLength(editable));
    expect(cursorIsAtEnd(editable)).toBe(true);
    // The document's selection was never touched: every read and write went to
    // the root that owns the editor.
    expect(document.getSelection()?.rangeCount ?? 0).toBe(0);

    instance.destroy();
    host.remove();
  });

  it("keeps the widget out of reach of page selectors", async () => {
    respondWithTask();
    const pageStyle = document.createElement("style");
    // The rule this exists for: a site's own footer styling repainting the
    // dropdown footer when the widget sits in the light DOM.
    pageStyle.textContent = "footer { padding: 3rem 0; background: #111; color: #999 }";
    document.head.appendChild(pageStyle);

    const { host, root, container } = mountPoint();
    const instance = new AIAutocomplete(container, { apiConfig: { apiKey: "test" } });

    await vi.waitFor(() => {
      expect(instance.getState().filteredOptions).toHaveLength(4);
    });
    instance.setFocused(true);
    const footer = await vi.waitFor(() => {
      const el = root.querySelector<HTMLElement>(".magicx-aia-footer");
      expect(el).toBeTruthy();
      return el;
    });

    // A page rule can only paint what its selector matches, and a selector
    // evaluated against the document never crosses into a shadow tree. Both
    // halves of that: the page's `footer` selector doesn't reach ours, and the
    // element isn't in the document tree at all.
    expect(Array.from(document.querySelectorAll("footer"))).not.toContain(footer);
    expect(document.contains(footer)).toBe(false);
    // ...while inside the shadow root it is exactly where the SDK's own
    // stylesheet — the only one that reaches it — can select it.
    expect(root.querySelector("footer")).toBe(footer);
    expect(hasSdkStyles(root)).toBe(true);

    instance.destroy();
    host.remove();
    pageStyle.remove();
  });
});
