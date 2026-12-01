import { beforeEach, describe, expect, it, vi } from "vitest";
import { extractPlainText, getCursorOffset } from "../../src/dom/cursorUtils";
import { renderEditableContent } from "../../src/render/renderEditable";
import type { CompletedParamState, Segment } from "../../src/shared-types";

function completedParam(id: string, text: string): CompletedParamState {
  return {
    id,
    placeholder: text.toUpperCase(),
    parameter: "value",
    text,
    kind: null,
    suggestionParameter: "value",
    suggestionPlaceholder: text.toUpperCase(),
    options: [],
  };
}

describe("renderEditableContent — completed pills", () => {
  let input: HTMLElement;

  beforeEach(() => {
    input = document.createElement("div");
    input.className = "magicx-aia-input";
    document.body.appendChild(input);
  });

  it("renders a completed param as an editable <strong> pill hook", () => {
    const segments: Segment[] = [
      { type: "text", value: "Send " },
      { type: "completed", value: "email", param: completedParam("p1", "email") },
    ];

    renderEditableContent({
      input,
      segments,
      newParamId: null,
      editingParamId: null,
      placeholderText: "",
      isFocused: false,
    });

    const strong = input.querySelector("strong");
    expect(strong).not.toBeNull();
    // Tag + data attributes must stay intact — the caret system depends on them.
    expect(strong?.tagName).toBe("STRONG");
    expect(strong?.dataset.seg).toBe("completed");
    expect(strong?.dataset.paramId).toBe("p1");
    // The pill styling hook the stylesheets target.
    expect(strong?.classList.contains("magicx-aia-segment--completed")).toBe(true);
    expect(strong?.textContent).toBe("email");
    // The <strong> must remain part of the editable plain text (not opted out
    // of contentEditable), so its text still contributes to caret offsets.
    expect(strong?.getAttribute("contenteditable")).toBeNull();
  });

  describe("chip icons", () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1"><path d="M12 6.528V3a1 1 0 0 1 1-1h0" /> <path d="M2 12h20" /></svg>';
    const withIcon = (id: string, text: string, icon = "apple", icon_svg = svg) => ({
      ...completedParam(id, text),
      icon,
      icon_svg,
    });
    const render = (segments: Segment[]) =>
      renderEditableContent({
        input,
        segments,
        newParamId: null,
        editingParamId: null,
        placeholderText: "",
        isFocused: false,
      });

    it("draws the picked option's icon before the chip text, outside the editable text", () => {
      render([
        { type: "text", value: "Send " },
        { type: "completed", value: "email", param: withIcon("p1", "email") },
      ]);
      const strong = input.querySelector("strong");
      const icon = strong?.firstElementChild;
      expect(icon?.classList.contains("magicx-aia-segment-icon")).toBe(true);
      expect(icon?.getAttribute("contenteditable")).toBe("false");
      expect(icon?.getAttribute("aria-hidden")).toBe("true");
      expect(icon?.querySelector("svg")?.getAttribute("viewBox")).toBe("0 0 24 24");
      expect(icon?.nextSibling?.nodeType).toBe(Node.TEXT_NODE);
      expect(icon?.nextSibling?.textContent).toBe("email");
      expect(strong?.dataset.aiaIcon).toBe("apple");
      // The glyph adds no characters: the chip's text is still exactly its value.
      expect(strong?.textContent).toBe("email");
      expect(extractPlainText(input)).toBe("Send email");
      expect(input.dataset.aiaTextLength).toBe("10");
    });

    it("keeps caret offsets counted in plain text with the icon in place", () => {
      render([
        { type: "text", value: "Send " },
        { type: "completed", value: "email", param: withIcon("p1", "email") },
        { type: "text", value: " now" },
      ]);
      const textNode = input.querySelector("strong")?.lastChild;
      const range = document.createRange();
      range.setStart(textNode as Node, 3);
      range.collapse(true);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
      expect(getCursorOffset(input)).toBe(8);
    });

    it("renders no icon when the markup fails sanitizing, and none for a plain chip", () => {
      render([
        {
          type: "completed",
          value: "email",
          param: withIcon("p1", "email", "apple", "<div>x</div>"),
        },
        { type: "text", value: " " },
        { type: "completed", value: "call", param: completedParam("p2", "call") },
      ]);
      const strongs = input.querySelectorAll("strong");
      expect(strongs[0]?.querySelector(".magicx-aia-segment-icon")).toBeNull();
      expect(strongs[0]?.dataset.aiaIcon).toBeUndefined();
      expect(strongs[0]?.textContent).toBe("email");
      expect(strongs[1]?.querySelector(".magicx-aia-segment-icon")).toBeNull();
    });

    it("draws no icon when chip icons are off, and rebuilds the chip on toggle", () => {
      const seg: Segment[] = [
        { type: "completed", value: "email", param: withIcon("p1", "email") },
      ];
      const renderWith = (showChipIcons: boolean) =>
        renderEditableContent({
          input,
          segments: seg,
          newParamId: null,
          editingParamId: null,
          placeholderText: "",
          isFocused: false,
          showChipIcons,
        });
      renderWith(false);
      const off = input.querySelector("strong");
      expect(off?.querySelector(".magicx-aia-segment-icon")).toBeNull();
      expect(off?.dataset.aiaIcon).toBeUndefined();
      expect(off?.textContent).toBe("email");

      renderWith(true);
      const on = input.querySelector("strong");
      expect(on).not.toBe(off);
      expect(on?.querySelector(".magicx-aia-segment-icon svg")).not.toBeNull();
    });

    it("rebuilds a chip whose nameless icon markup changed under the same text", () => {
      const other = svg.replace('d="M12 6.528V3a1 1 0 0 1 1-1h0"', 'd="M2 12h20"');
      const nameless = (icon_svg: string) => ({ ...completedParam("p1", "email"), icon_svg });
      render([{ type: "completed", value: "email", param: nameless(svg) }]);
      const before = input.querySelector("strong");
      render([{ type: "completed", value: "email", param: nameless(other) }]);
      const after = input.querySelector("strong");
      expect(after).not.toBe(before);
      expect(after?.querySelector("path")?.getAttribute("d")).toBe("M2 12h20");
    });

    it("rebuilds a chip whose icon changed under the same text", () => {
      render([{ type: "completed", value: "email", param: withIcon("p1", "email", "apple") }]);
      const before = input.querySelector("strong");
      render([{ type: "completed", value: "email", param: withIcon("p1", "email", "mail") }]);
      const after = input.querySelector("strong");
      expect(after).not.toBe(before);
      expect(after?.dataset.aiaIcon).toBe("mail");
    });
  });

  describe("chip pictures", () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1"><path d="M2 12h20" /></svg>';
    const withImage = (id: string, text: string, image_url = "https://cdn.example/dress.jpg") => ({
      ...completedParam(id, text),
      image_url,
    });
    const render = (segments: Segment[], flags: { showChipImages?: boolean } = {}) =>
      renderEditableContent({
        input,
        segments,
        newParamId: null,
        editingParamId: null,
        placeholderText: "",
        isFocused: false,
        ...flags,
      });

    it("draws the picked option's picture before the chip text, outside the editable text", () => {
      render([
        { type: "text", value: "Find " },
        { type: "completed", value: "dresses", param: withImage("p1", "dresses") },
      ]);
      const strong = input.querySelector("strong");
      const tile = strong?.firstElementChild as HTMLElement | null;
      expect(tile?.classList.contains("magicx-aia-segment-image")).toBe(true);
      expect(tile?.getAttribute("contenteditable")).toBe("false");
      expect(tile?.getAttribute("aria-hidden")).toBe("true");
      // The picture is the tile's background, not an <img> (an atomic inline
      // would let the line break between the tile and the chip's text).
      expect(tile?.style.getPropertyValue("--aia-chip-image")).toBe(
        'url("https://cdn.example/dress.jpg")',
      );
      expect(tile?.querySelector("img")).toBeNull();
      expect(tile?.childNodes.length).toBe(0);
      expect(tile?.nextSibling?.nodeType).toBe(Node.TEXT_NODE);
      expect(tile?.nextSibling?.textContent).toBe("dresses");
      expect(strong?.dataset.aiaImage).toBe("");
      // The tile adds no characters: the chip's text is still exactly its value.
      expect(strong?.textContent).toBe("dresses");
      expect(extractPlainText(input)).toBe("Find dresses");
      expect(input.dataset.aiaTextLength).toBe("12");
    });

    // The fill is the placeholder until the picture loads. Chips are rebuilt on
    // every edit around them, so a rebuilt chip must know at once that its
    // picture already loaded, or the fill flashes back on each keystroke. A
    // tall picture narrows the tile to its own width so the radius rounds it.
    it("marks the tile loaded and fits a tall picture, including on a rebuilt chip", () => {
      const probes: HTMLImageElement[] = [];
      const create = document.createElement.bind(document);
      const spy = vi.spyOn(document, "createElement").mockImplementation(((tag: string) => {
        const el = create(tag);
        if (tag === "img") probes.push(el as HTMLImageElement);
        return el;
      }) as typeof document.createElement);
      const src = "https://cdn.example/tall-chip.jpg";
      const param = withImage("p1", "dresses", src);
      render([{ type: "completed", value: "dresses", param }]);
      spy.mockRestore();
      const tile = input.querySelector<HTMLElement>(".magicx-aia-segment-image");
      expect(tile?.hasAttribute("data-aia-image-loaded")).toBe(false);

      const probe = probes.find((img) => img.getAttribute("src") === src);
      if (!probe || !tile) throw new Error("no probe");
      // jsdom lays nothing out: stand in a 2:3 picture on a 20px-tall tile at 16px.
      Object.defineProperty(probe, "naturalWidth", { value: 360 });
      Object.defineProperty(probe, "naturalHeight", { value: 540 });
      vi.spyOn(tile, "getBoundingClientRect").mockReturnValue({ height: 20 } as DOMRect);
      tile.style.fontSize = "16px";
      probe.dispatchEvent(new Event("load"));
      expect(tile.hasAttribute("data-aia-image-loaded")).toBe(true);
      expect(tile.style.getPropertyValue("--aia-chip-image-fit")).toBe("0.833em");

      render([
        { type: "completed", value: "dresses", param },
        { type: "text", value: " red" },
      ]);
      const rebuilt = input.querySelector<HTMLElement>(".magicx-aia-segment-image");
      expect(rebuilt).not.toBe(tile);
      expect(rebuilt?.hasAttribute("data-aia-image-loaded")).toBe(true);
      expect(rebuilt?.style.getPropertyValue("--aia-chip-image-fit")).toBe("0.833em");
    });

    it("draws no picture for a URL that is not http(s)", () => {
      render([
        { type: "completed", value: "dresses", param: withImage("p1", "dresses", "javascript:1") },
      ]);
      const strong = input.querySelector("strong");
      expect(strong?.querySelector(".magicx-aia-segment-image")).toBeNull();
      expect(strong?.dataset.aiaImage).toBeUndefined();
      expect(strong?.textContent).toBe("dresses");
    });

    it("lets the picture stand in for the icon, and falls back to the icon when pictures are off", () => {
      const both = { ...withImage("p1", "dresses"), icon: "shirt", icon_svg: svg };
      render([{ type: "completed", value: "dresses", param: both }]);
      const withPicture = input.querySelector("strong");
      expect(withPicture?.querySelector(".magicx-aia-segment-image")).not.toBeNull();
      expect(withPicture?.querySelector(".magicx-aia-segment-icon")).toBeNull();
      expect(withPicture?.dataset.aiaIcon).toBeUndefined();

      render([{ type: "completed", value: "dresses", param: both }], { showChipImages: false });
      const withIcon = input.querySelector("strong");
      expect(withIcon).not.toBe(withPicture);
      expect(withIcon?.querySelector(".magicx-aia-segment-image")).toBeNull();
      expect(withIcon?.querySelector(".magicx-aia-segment-icon svg")).not.toBeNull();
      expect(withIcon?.dataset.aiaIcon).toBe("shirt");
    });

    it("rebuilds a chip whose picture changed under the same text", () => {
      render([{ type: "completed", value: "dresses", param: withImage("p1", "dresses") }]);
      const before = input.querySelector("strong");
      render([
        {
          type: "completed",
          value: "dresses",
          param: withImage("p1", "dresses", "https://cdn.example/other.jpg"),
        },
      ]);
      const after = input.querySelector("strong");
      expect(after).not.toBe(before);
      expect(
        after
          ?.querySelector<HTMLElement>(".magicx-aia-segment-image")
          ?.style.getPropertyValue("--aia-chip-image"),
      ).toBe('url("https://cdn.example/other.jpg")');
    });
  });

  it("renders an identified param as a pill with the completed styling class", () => {
    const segments: Segment[] = [
      { type: "text", value: "Pizza with cheese " },
      {
        type: "identified",
        value: "none",
        param: { id: "i1", parameter: "special_instructions", text: "none" },
      },
    ];

    renderEditableContent({
      input,
      segments,
      newParamId: null,
      editingParamId: null,
      placeholderText: "",
      isFocused: false,
    });

    const strong = input.querySelector("strong");
    expect(strong).not.toBeNull();
    expect(strong?.tagName).toBe("STRONG");
    // Distinct data-seg so re-edit click handling (which targets
    // data-seg="completed") never fires for identified pills…
    expect(strong?.dataset.seg).toBe("identified");
    // …but the SAME styling class as completed for now (by design:
    // no distinct styling for identified pills).
    expect(strong?.classList.contains("magicx-aia-segment--completed")).toBe(true);
    expect(strong?.textContent).toBe("none");
    expect(strong?.getAttribute("contenteditable")).toBeNull();
  });

  it("keeps plain text segments as bare text nodes (no wrapping element)", () => {
    const segments: Segment[] = [
      { type: "text", value: "Send " },
      { type: "completed", value: "email", param: completedParam("p1", "email") },
      { type: "text", value: " now" },
    ];

    renderEditableContent({
      input,
      segments,
      newParamId: null,
      editingParamId: null,
      placeholderText: "",
      isFocused: false,
    });

    const first = input.childNodes[0];
    const last = input.childNodes[input.childNodes.length - 1];
    expect(first.nodeType).toBe(Node.TEXT_NODE);
    expect(first.textContent).toBe("Send ");
    expect(last.nodeType).toBe(Node.TEXT_NODE);
    expect(last.textContent).toBe(" now");
    // Exactly one completed pill in the middle.
    expect(input.querySelectorAll("strong").length).toBe(1);
    // Full editable plain text is preserved for the caret math.
    expect(input.textContent).toBe("Send email now");
  });

  it("adds the editing class only to the param being re-edited", () => {
    const segments: Segment[] = [
      { type: "completed", value: "email", param: completedParam("p1", "email") },
      { type: "text", value: " and " },
      { type: "completed", value: "slack", param: completedParam("p2", "slack") },
    ];

    renderEditableContent({
      input,
      segments,
      newParamId: null,
      editingParamId: "p2",
      placeholderText: "",
      isFocused: false,
    });

    const [first, second] = Array.from(input.querySelectorAll("strong"));
    expect(first.classList.contains("magicx-aia-segment--editing")).toBe(false);
    expect(second.classList.contains("magicx-aia-segment--editing")).toBe(true);
    // Both remain completed pills.
    expect(first.classList.contains("magicx-aia-segment--completed")).toBe(true);
    expect(second.classList.contains("magicx-aia-segment--completed")).toBe(true);
  });
});

describe("renderEditableContent — chip letter-spacing (padding compensation)", () => {
  let input: HTMLElement;

  beforeEach(() => {
    input = document.createElement("div");
    input.className = "magicx-aia-input";
    document.body.appendChild(input);
  });

  // Returns the chip's letter-spacing in px (jsdom may drop trailing zeros, so
  // compare numerically rather than against an exact string).
  function trackingPx(text: string): number {
    renderEditableContent({
      input,
      segments: [{ type: "completed", value: text, param: completedParam("p1", text) }],
      newParamId: null,
      editingParamId: null,
      placeholderText: "",
      isFocused: false,
    });
    return Number.parseFloat(input.querySelector("strong")?.style.letterSpacing ?? "");
  }

  it("clamps a short chip's negative tracking so it isn't crushed", () => {
    // 12 / 5 chars = 2.4px, clamped to the 0.3px max.
    expect(trackingPx("email")).toBeCloseTo(-0.3, 5);
  });

  it("spreads the compensation thinner across a long chip", () => {
    // 12 / 48 chars = 0.25px (under the clamp).
    expect(trackingPx("x".repeat(48))).toBeCloseTo(-0.25, 5);
    // 12 / 60 chars = 0.20px.
    expect(trackingPx("x".repeat(60))).toBeCloseTo(-0.2, 5);
  });

  it("never widens the text (tracking is zero or negative)", () => {
    for (const text of ["a", "email", "x".repeat(100)]) {
      expect(trackingPx(text)).toBeLessThanOrEqual(0);
    }
  });
});

describe("renderEditableContent — per-chip state changes restyle in place", () => {
  // iOS cancels a tap in flight when clickable content appears under it, and a
  // rebuilt chip inside the editable field is exactly that. The reveal ends
  // 650ms after every pick, so a wholesale rebuild there killed whatever the
  // user was tapping at that instant (iOS 18.2 Simulator, 2026-09-25).
  let input: HTMLElement;
  const segments: Segment[] = [
    { type: "text", value: "Send " },
    { type: "completed", value: "email", param: completedParam("p1", "email") },
    { type: "text", value: " to " },
    { type: "completed", value: "leads", param: completedParam("p2", "leads") },
  ];
  const render = (newParamId: string | null, editingParamId: string | null) =>
    renderEditableContent({
      input,
      segments,
      newParamId,
      editingParamId,
      placeholderText: "",
      isFocused: false,
    });

  beforeEach(() => {
    input = document.createElement("div");
    input.className = "magicx-aia-input";
    document.body.appendChild(input);
  });

  it("ends the reveal by dropping the classes on the same chip element", () => {
    render("p2", null);
    const before = input.querySelectorAll("strong");
    expect(before[1]?.classList.contains("magicx-aia-shimmer-sweep")).toBe(true);
    render(null, null);
    const after = input.querySelectorAll("strong");
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toBe(before[1]);
    expect(after[1]?.classList.contains("magicx-aia-shimmer-sweep")).toBe(false);
    expect(after[1]?.classList.contains("magicx-aia-shimmer-revealed")).toBe(false);
    expect(input.textContent).toBe("Send email to leads");
  });

  it("starts and stops a re-edit on the existing chip", () => {
    render(null, null);
    const chip = input.querySelectorAll("strong")[0];
    render(null, "p1");
    expect(input.querySelectorAll("strong")[0]).toBe(chip);
    expect(chip?.classList.contains("magicx-aia-segment--editing")).toBe(true);
    render(null, null);
    expect(input.querySelectorAll("strong")[0]).toBe(chip);
    expect(chip?.classList.contains("magicx-aia-segment--editing")).toBe(false);
  });

  it("still rebuilds when the content itself changes", () => {
    render(null, null);
    const chip = input.querySelectorAll("strong")[0];
    renderEditableContent({
      input,
      segments: [segments[0] as Segment, segments[1] as Segment],
      newParamId: null,
      editingParamId: null,
      placeholderText: "",
      isFocused: false,
    });
    expect(input.querySelectorAll("strong").length).toBe(1);
    expect(input.querySelectorAll("strong")[0]).not.toBe(chip);
  });
});

describe("renderEditableContent — caret restore follows DOM focus", () => {
  let input: HTMLElement;

  beforeEach(() => {
    input = document.createElement("div");
    input.className = "magicx-aia-input";
    input.contentEditable = "true";
    // jsdom only focuses a div with a tabIndex (browsers focus contentEditable).
    input.tabIndex = 0;
    document.body.appendChild(input);
  });

  function render(value: string, isFocused: boolean) {
    renderEditableContent({
      input,
      segments: [{ type: "text", value }],
      newParamId: null,
      editingParamId: null,
      placeholderText: "",
      isFocused,
    });
  }

  it("keeps the caret where it was when the store says unfocused but the editor holds focus", () => {
    render("Hel", false);
    input.focus();
    const sel = window.getSelection();
    sel?.collapse(input.firstChild, 3);
    expect(getCursorOffset(input)).toBe(3);

    // A keystroke rebuilds the editor while the store's focus flag lags.
    render("Hell", false);

    // Not collapsed to the front: the next keystroke must not land at 0.
    expect(getCursorOffset(input)).toBe(3);
  });

  it("puts no caret in the editor when it does not hold focus", () => {
    const other = document.createElement("input");
    document.body.appendChild(other);
    other.focus();
    render("Hello", true);
    expect(document.activeElement).toBe(other);
  });
});

describe("renderEditableContent — while an IME composes", () => {
  let input: HTMLElement;

  beforeEach(() => {
    input = document.createElement("div");
    input.className = "magicx-aia-input";
    document.body.appendChild(input);
  });

  const render = (segments: Segment[]) =>
    renderEditableContent({
      input,
      segments,
      newParamId: null,
      editingParamId: null,
      placeholderText: "",
      isFocused: true,
    });

  it("draws a new chip and keeps the syllable the IME is still composing", () => {
    // Given "원목 식탁 " committed and 의 being composed in the same text node
    render([{ type: "text", value: "원목 식탁 " }]);
    const composingNode = input.firstChild as Text;
    composingNode.appendData("의");
    input.setAttribute("data-aia-composing", "true");

    // When an answer for the committed text turns 원목 into a chip
    render([
      { type: "completed", value: "원목", param: completedParam("p1", "원목") },
      { type: "text", value: " 식탁 " },
    ]);

    // Then the chip is drawn, the composing syllable stays, and it stays in the node the IME writes into
    expect(input.querySelector("strong")?.textContent).toBe("원목");
    expect(extractPlainText(input)).toBe("원목 식탁 의");
    expect(composingNode.isConnected).toBe(true);
    expect(composingNode.data).toBe("의");
    expect(input.lastChild).toBe(composingNode);
  });

  it("waits for the composition to end when the syllable is not at the end of the text", () => {
    // Given 의 composed in the middle of the text
    render([{ type: "text", value: "원목 식탁" }]);
    (input.firstChild as Text).insertData(3, "의");
    input.setAttribute("data-aia-composing", "true");
    const before = input.innerHTML;

    // When an answer turns 원목 into a chip
    const chipped: Segment[] = [
      { type: "completed", value: "원목", param: completedParam("p1", "원목") },
      { type: "text", value: " 식탁" },
    ];
    render(chipped);

    // Then nothing is redrawn, so the IME keeps its syllable
    expect(input.innerHTML).toBe(before);

    // And the chip is drawn once the composition ends
    input.removeAttribute("data-aia-composing");
    render(chipped);
    expect(input.querySelector("strong")?.textContent).toBe("원목");
  });

  it("redraws as usual when nothing is being composed", () => {
    render([{ type: "text", value: "원목 " }]);
    input.setAttribute("data-aia-composing", "true");

    render([
      { type: "completed", value: "원목", param: completedParam("p1", "원목") },
      { type: "text", value: " " },
    ]);

    expect(input.querySelector("strong")?.textContent).toBe("원목");
    expect(extractPlainText(input)).toBe("원목 ");
  });
});
