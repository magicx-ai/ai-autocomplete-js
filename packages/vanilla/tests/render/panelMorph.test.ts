import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearPanelMorphPressLook,
  destroyPanelMorph,
  notePanelMorphHeight,
  notePanelMorphResize,
  PANEL_GLIDE_MS,
  panelMorphGlide,
  panelMorphTargetHeight,
  settlePanelMorph,
} from "../../src/render/panelMorph";

/**
 * The open panel's glide and crossfade against a stubbed Web Animations API:
 * jsdom has no Element.animate and lays nothing out, so each animation is a
 * fake that records what it was asked and settles when told, and the panel's
 * height is set by hand.
 */

class FakeAnimation {
  playState: "running" | "finished" | "idle" = "running";
  readonly finished: Promise<FakeAnimation>;
  private settle!: (a: FakeAnimation) => void;
  private abort!: (e: Error) => void;
  constructor(
    readonly target: Element,
    readonly keyframes: Keyframe[],
    readonly options: KeyframeAnimationOptions,
  ) {
    this.finished = new Promise((resolve, reject) => {
      this.settle = resolve;
      this.abort = reject;
    });
    this.finished.catch(() => {});
  }
  cancel() {
    if (this.playState !== "running") return;
    this.playState = "idle";
    this.abort(new Error("AbortError"));
  }
  finish() {
    this.playState = "finished";
    this.settle(this);
  }
}

let animations: FakeAnimation[];
let dropdown: HTMLElement;
let height: number;
/** The panel's laid-out width; undefined leaves it out, as jsdom does. */
let width: number | undefined;
/** The width on screen while a glide runs; the content's width otherwise. */
let midGlideWidth: number | null;
/** The height on screen while a glide runs; the content's height otherwise. */
let midGlide: number | null;
const originalAnimate = (HTMLElement.prototype as { animate?: unknown }).animate;

const glides = () => animations.filter((a) => a.target === dropdown);
const ghost = () => dropdown.querySelector<HTMLElement>(".magicx-aia-panel-ghost");
const flush = () => new Promise<void>((r) => setTimeout(r, 0));

/** Replace the panel's content with one row per label. */
function show(...labels: string[]) {
  for (const child of Array.from(dropdown.children)) {
    if (!child.classList.contains("magicx-aia-panel-ghost")) child.remove();
  }
  for (const label of labels) {
    const row = document.createElement("div");
    row.id = `opt-${label}`;
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", "false");
    row.textContent = label;
    dropdown.appendChild(row);
  }
}

beforeEach(() => {
  animations = [];
  (HTMLElement.prototype as { animate: unknown }).animate = function (
    this: Element,
    keyframes: Keyframe[],
    options: KeyframeAnimationOptions,
  ) {
    const animation = new FakeAnimation(this, keyframes, options);
    animations.push(animation);
    return animation;
  };
  dropdown = document.createElement("div");
  dropdown.className = "magicx-aia-dropdown";
  document.body.appendChild(dropdown);
  height = 200;
  width = undefined;
  midGlideWidth = null;
  midGlide = null;
  dropdown.getBoundingClientRect = () => {
    const gliding = glides().some((a) => a.playState === "running");
    return {
      height: gliding && midGlide !== null ? midGlide : height,
      width: gliding && midGlideWidth !== null ? midGlideWidth : width,
    } as DOMRect;
  };
});

afterEach(() => {
  destroyPanelMorph(dropdown);
  dropdown.remove();
  (HTMLElement.prototype as { animate?: unknown }).animate = originalAnimate;
  Reflect.deleteProperty(window, "matchMedia");
});

describe("settlePanelMorph", () => {
  it("glides to a new height while the panel stays open", () => {
    show("Red", "Blue");
    settlePanelMorph(dropdown, "Colour", { visible: true });
    expect(animations).toHaveLength(0);

    show("Red", "Blue", "Green");
    height = 260;
    settlePanelMorph(dropdown, "Colour", { visible: true });
    expect(glides()).toHaveLength(1);
    expect(glides()[0].keyframes).toEqual([{ height: "200px" }, { height: "260px" }]);
    expect(glides()[0].options.duration).toBe(PANEL_GLIDE_MS);
    expect(panelMorphGlide(dropdown)).toBe(glides()[0]);
  });

  it("leaves a running glide alone when a render changes nothing on show", () => {
    show("Red");
    settlePanelMorph(dropdown, "Colour", { visible: true });
    show("Red", "Blue");
    height = 260;
    settlePanelMorph(dropdown, "Colour", { visible: true });
    const first = glides()[0];

    // A highlight or caret render: same rows, same text.
    dropdown.children[0].setAttribute("aria-selected", "true");
    settlePanelMorph(dropdown, "Colour", { visible: true });
    settlePanelMorph(dropdown, "Colour", { visible: true });
    expect(glides()).toHaveLength(1);
    expect(first.playState).toBe("running");
  });

  it("restarts from mid-flight when the content changes during a glide", () => {
    show("Red");
    settlePanelMorph(dropdown, "Colour", { visible: true });
    show("Red", "Blue");
    height = 260;
    settlePanelMorph(dropdown, "Colour", { visible: true });
    show("Red", "Blue", "Green");
    height = 320;
    midGlide = 230;
    settlePanelMorph(dropdown, "Colour", { visible: true });
    expect(glides()).toHaveLength(2);
    expect(glides()[0].playState).toBe("idle");
    // From the height on screen mid-glide, not from where the last one began.
    expect(glides()[1].keyframes).toEqual([{ height: "230px" }, { height: "320px" }]);
  });

  it("crossfades a new question: one inert ghost, gone once it has faded", async () => {
    show("Red", "Blue");
    settlePanelMorph(dropdown, "Colour", { visible: true });
    show("S", "M", "L");
    settlePanelMorph(dropdown, "Size", { visible: true });

    const ghosts = dropdown.querySelectorAll(".magicx-aia-panel-ghost");
    expect(ghosts).toHaveLength(1);
    const copy = ghosts[0] as HTMLElement;
    expect(copy.getAttribute("aria-hidden")).toBe("true");
    expect(copy.textContent).toBe("RedBlue");
    expect(copy.querySelector("[id]")).toBeNull();
    expect(copy.querySelector("[role]")).toBeNull();
    expect(copy.querySelector("[aria-selected]")).toBeNull();
    // The rows' freeze is the stylesheets' job now, not inline styles.
    expect(copy.querySelector("[style]")).toBeNull();

    const fade = animations.find((a) => a.target === copy);
    expect(fade).toBeDefined();
    // The fresh rows dissolve in.
    expect(
      animations.filter((a) => a.target.parentElement === dropdown && a.target !== copy),
    ).toHaveLength(3);
    fade?.finish();
    await flush();
    expect(ghost()).toBeNull();
  });

  it("cancels the new label's own entrance fade, so it does not run inside the dissolve", () => {
    // Regression: a label still running its own opacity animation when the
    // dissolve around it ended vanished from the screen for about 270ms.
    const pillWith = (loading: boolean) => {
      const bar = document.createElement("div");
      const pill = document.createElement("button");
      pill.setAttribute("data-aia-pill", "");
      if (loading) pill.setAttribute("data-aia-loading", "");
      const cancelled: string[] = [];
      (pill as unknown as { getAnimations: () => unknown[] }).getAnimations = () => [
        { cancel: () => cancelled.push("entrance") },
      ];
      bar.appendChild(pill);
      return { bar, cancelled };
    };

    show("Red", "Blue");
    settlePanelMorph(dropdown, "Colour", { visible: true });
    show("S", "M", "L");
    const live = pillWith(false);
    const loading = pillWith(true);
    dropdown.append(live.bar, loading.bar);
    settlePanelMorph(dropdown, "Size", { visible: true });

    expect(live.cancelled).toEqual(["entrance"]);
    // A loading pill's fade-out is the loading look and is left to run.
    expect(loading.cancelled).toEqual([]);
  });

  it("leaves the label's entrance fade alone when the question stays the same", () => {
    const bar = document.createElement("div");
    const pill = document.createElement("button");
    pill.setAttribute("data-aia-pill", "");
    let cancelled = 0;
    (pill as unknown as { getAnimations: () => unknown[] }).getAnimations = () => [
      { cancel: () => cancelled++ },
    ];
    bar.appendChild(pill);

    show("Red", "Blue");
    settlePanelMorph(dropdown, "Colour", { visible: true });
    show("Red", "Blue", "Green");
    dropdown.appendChild(bar);
    settlePanelMorph(dropdown, "Colour", { visible: true });

    expect(cancelled).toBe(0);
  });

  it("keeps the leaving copy at its own width and glides the panel's width when a new question is narrower", () => {
    // Given a wide two-column question
    width = 544;
    show("Shoes", "Shoes Like Pottery");
    settlePanelMorph(dropdown, "Smart Suggestion", { visible: true });

    // When a narrow one replaces it
    width = 160;
    show("Women", "Men");
    settlePanelMorph(dropdown, "Category", { visible: true });

    // Then the copy keeps the width it was drawn at, rather than being squeezed into the new one
    expect(ghost()?.style.width).toBe("544px");
    // And the panel narrows over the glide instead of jumping
    expect(glides()).toHaveLength(1);
    expect(glides()[0].keyframes).toEqual([
      { height: "200px", width: "544px" },
      { height: "200px", width: "160px" },
    ]);
  });

  it("takes the panel's borders off the leaving copy's width, since it sits inside them", () => {
    // Given a bordered panel (React's and Angular's have one)
    dropdown.style.border = "1px solid black";
    width = 544;
    show("Shoes", "Shoes Like Pottery");
    settlePanelMorph(dropdown, "Smart Suggestion", { visible: true });

    // When a new question replaces it
    width = 160;
    show("Women", "Men");
    settlePanelMorph(dropdown, "Category", { visible: true });

    // Then the copy fills the padding box it is placed in
    expect(ghost()?.style.width).toBe("542px");
  });

  it("glides on to the width the panel's fit settles at mid-glide, without a render", () => {
    // Given a narrow question gliding in, measured before its fit narrowed it
    width = 544;
    show("Shoes", "Shoes Like Pottery");
    settlePanelMorph(dropdown, "Smart Suggestion", { visible: true });
    width = 300;
    show("Women", "Men");
    settlePanelMorph(dropdown, "Category", { visible: true });

    // When the fit sets the width the options take
    width = 160;
    midGlideWidth = 420;
    notePanelMorphResize(dropdown, { widthChanged: true });

    // Then the panel glides on from where it is to that width, rather than snapping at the end
    expect(glides()).toHaveLength(2);
    expect(glides()[0].playState).toBe("idle");
    expect(glides()[1].keyframes).toEqual([
      { height: "200px", width: "420px" },
      { height: "200px", width: "160px" },
    ]);
  });

  it("leaves the width the next glide starts from alone when no glide runs", () => {
    width = 544;
    show("Shoes");
    settlePanelMorph(dropdown, "Smart Suggestion", { visible: true });

    // The fit runs before the settle in the same render
    width = 160;
    notePanelMorphResize(dropdown, { widthChanged: true });
    expect(glides()).toHaveLength(0);
    show("Women");
    settlePanelMorph(dropdown, "Category", { visible: true });

    // So the glide still starts from the width the panel had
    expect(glides()[0].keyframes).toEqual([
      { height: "200px", width: "544px" },
      { height: "200px", width: "160px" },
    ]);
  });

  /** Give each row a laid-out height (jsdom lays nothing out). */
  function rowsTall(px: number) {
    for (const row of Array.from(dropdown.children)) {
      Object.defineProperty(row, "offsetHeight", { configurable: true, value: px });
    }
  }

  it("glides on to the height the content takes when the grid lays it out again mid-glide", () => {
    // Given a question gliding in, measured while its rows were one column
    show("Women");
    settlePanelMorph(dropdown, "Category", { visible: true });
    show("Tops", "Shoes");
    rowsTall(190);
    height = 407;
    settlePanelMorph(dropdown, "Women's Category", { visible: true });

    // When the grid takes its second column without a render of the dropdown
    rowsTall(168);
    height = 358;
    midGlide = 300;
    notePanelMorphResize(dropdown, { widthChanged: false });

    // Then the panel glides on from where it is to the new height, rather than snapping when it lands
    expect(glides()).toHaveLength(2);
    expect(glides()[0].playState).toBe("idle");
    expect(glides()[1].keyframes).toEqual([{ height: "300px" }, { height: "358px" }]);
  });

  it("leaves a running glide alone when neither the width nor the content's height changed", () => {
    show("Women");
    settlePanelMorph(dropdown, "Category", { visible: true });
    show("Tops", "Shoes");
    rowsTall(168);
    height = 358;
    settlePanelMorph(dropdown, "Women's Category", { visible: true });

    notePanelMorphResize(dropdown, { widthChanged: false });

    expect(glides()).toHaveLength(1);
    expect(glides()[0].playState).toBe("running");
  });

  it("leaves a running glide alone in a panel the viewport fit caps, whose content height follows the glide", () => {
    // Given a capped panel gliding, its stack stretched to the animated height
    show("Women");
    settlePanelMorph(dropdown, "Category", { visible: true });
    dropdown.setAttribute("data-aia-fit", "");
    show("Tops", "Shoes");
    rowsTall(150);
    height = 300;
    settlePanelMorph(dropdown, "Women's Category", { visible: true });

    // When a later render finds the stack at another height mid-glide
    rowsTall(120);
    notePanelMorphResize(dropdown, { widthChanged: false });

    // Then the glide runs on
    expect(glides()).toHaveLength(1);
    expect(glides()[0].playState).toBe("running");
  });

  it("starts the next glide from the height the panel landed at, not the one it aimed for", async () => {
    // Given a glide that lands short of its target (the viewport fit capped it)
    show("Women");
    settlePanelMorph(dropdown, "Category", { visible: true });
    show("Tops", "Shoes");
    height = 407;
    settlePanelMorph(dropdown, "Women's Category", { visible: true });
    height = 358;
    glides()[0].finish();
    await flush();

    // When the next render changes the content
    show("Tops", "Shoes", "Bags");
    height = 380;
    settlePanelMorph(dropdown, "Women's Category", { visible: true });

    // Then it glides from where the panel is, without jumping back up first
    expect(glides()[1].keyframes).toEqual([{ height: "358px" }, { height: "380px" }]);
  });

  it("records nothing when a glide lands after the panel closed, so a reopen does not glide", async () => {
    // Given a glide still running when the panel closes
    show("Women");
    settlePanelMorph(dropdown, "Category", { visible: true });
    show("Tops", "Shoes");
    height = 407;
    settlePanelMorph(dropdown, "Women's Category", { visible: true });
    settlePanelMorph(dropdown, null, { visible: false });

    // When it lands during the close fade, the panel still laid out
    glides()[0].finish();
    await flush();
    expect(panelMorphTargetHeight(dropdown)).toBeNull();

    // Then a reopen starts fresh rather than gliding from the closed panel's size
    show("Women", "Men");
    height = 250;
    settlePanelMorph(dropdown, "Category", { visible: true });
    expect(glides()).toHaveLength(1);
  });

  it("marks the width a glide is heading for until it lands or is cancelled", async () => {
    width = 160;
    show("Women", "Men");
    settlePanelMorph(dropdown, "Category", { visible: true });
    width = 544;
    show("Tops", "Jewelry");
    settlePanelMorph(dropdown, "Women's Category", { visible: true });
    expect(dropdown.getAttribute("data-aia-glide-width")).toBe("544");

    glides()[0].finish();
    await flush();
    expect(dropdown.hasAttribute("data-aia-glide-width")).toBe(false);

    width = 160;
    show("Women");
    settlePanelMorph(dropdown, "Category", { visible: true });
    expect(dropdown.getAttribute("data-aia-glide-width")).toBe("160");
    destroyPanelMorph(dropdown);
    await flush();
    expect(dropdown.hasAttribute("data-aia-glide-width")).toBe(false);
  });

  it("lays a widening panel's content out at the width it lands at, until the glide ends", async () => {
    // Given a narrow question, the panel's 16px of horizontal padding
    dropdown.style.padding = "0 8px";
    width = 160;
    show("Women", "Men");
    settlePanelMorph(dropdown, "Category", { visible: true });

    // When a wide question replaces it
    width = 544;
    show("Tops", "Jewelry");
    settlePanelMorph(dropdown, "Women's Category", { visible: true });

    // Then its content takes the landing width, and the panel reveals it as it opens
    expect(dropdown.style.getPropertyValue("--aia-glide-content-width")).toBe("528px");
    glides()[0].finish();
    await flush();
    expect(dropdown.style.getPropertyValue("--aia-glide-content-width")).toBe("");
  });

  it("lays a narrowing panel's content out at the width it lands at", () => {
    width = 544;
    show("Tops", "Jewelry");
    settlePanelMorph(dropdown, "Women's Category", { visible: true });
    width = 160;
    show("Women", "Men");
    settlePanelMorph(dropdown, "Category", { visible: true });

    expect(dropdown.style.getPropertyValue("--aia-glide-content-width")).toBe("160px");
  });

  /** Mark the live rows as loading: the stylesheets fade them out in place. */
  function markLoading() {
    for (const child of Array.from(dropdown.children)) {
      if (!child.classList.contains("magicx-aia-panel-ghost"))
        child.setAttribute("data-aia-loading", "");
    }
  }

  it("shows no ghost when the old question had already faded out while loading", () => {
    const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
    show("Red", "Blue");
    settlePanelMorph(dropdown, "Colour", { visible: true });
    markLoading();
    settlePanelMorph(dropdown, "Colour", { visible: true });
    clock.mockReturnValue(1200);
    show("S", "M", "L");
    settlePanelMorph(dropdown, "Size", { visible: true });

    expect(ghost()).toBeNull();
    // The fresh rows still dissolve in.
    expect(animations.filter((a) => a.target.parentElement === dropdown)).toHaveLength(3);
    clock.mockRestore();
  });

  it("starts the ghost from where the loading fade had got to, not back at full", () => {
    const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
    show("Red", "Blue");
    settlePanelMorph(dropdown, "Colour", { visible: true });
    markLoading();
    settlePanelMorph(dropdown, "Colour", { visible: true });
    // A render mid-fade does not restart the clock.
    clock.mockReturnValue(1040);
    settlePanelMorph(dropdown, "Colour", { visible: true });
    clock.mockReturnValue(1080);
    show("S", "M", "L");
    settlePanelMorph(dropdown, "Size", { visible: true });

    const copy = ghost();
    expect(copy).not.toBeNull();
    const fade = animations.find((a) => a.target === copy);
    const from = fade?.keyframes[0].opacity as number;
    expect(from).toBeGreaterThan(0.05);
    expect(from).toBeLessThan(1);
    expect(fade?.options.duration as number).toBeLessThan(280);
    clock.mockRestore();
  });

  it("crossfades from full again once loading has ended without a new question", () => {
    const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
    show("Red", "Blue");
    settlePanelMorph(dropdown, "Colour", { visible: true });
    markLoading();
    settlePanelMorph(dropdown, "Colour", { visible: true });
    clock.mockReturnValue(1500);
    show("Red", "Blue");
    settlePanelMorph(dropdown, "Colour", { visible: true });
    show("S", "M", "L");
    settlePanelMorph(dropdown, "Size", { visible: true });

    const fade = animations.find((a) => a.target === ghost());
    expect(fade?.keyframes[0].opacity).toBe(1);
    clock.mockRestore();
  });

  it("leaves the always-mounted scroll arrow out of the crossfade", () => {
    const arrow = () => {
      const button = document.createElement("button");
      button.setAttribute("data-aia-scroll-arrow", "");
      return button;
    };
    show("Red", "Blue");
    dropdown.appendChild(arrow());
    settlePanelMorph(dropdown, "Colour", { visible: true });
    show("S", "M", "L");
    const live = arrow();
    dropdown.appendChild(live);
    settlePanelMorph(dropdown, "Size", { visible: true });

    const copy = ghost();
    expect(copy).not.toBeNull();
    // No chevron in the ghost, and no animation on the live one.
    expect(copy?.querySelector("[data-aia-scroll-arrow]")).toBeNull();
    expect(animations.some((a) => a.target === live)).toBe(false);
    expect(animations.some((a) => a.target.hasAttribute("data-aia-scroll-arrow"))).toBe(false);
    // The three fresh rows still dissolve in.
    expect(
      animations.filter((a) => a.target.parentElement === dropdown && a.target !== copy),
    ).toHaveLength(3);
  });

  it("does not crossfade when the question stays the same", () => {
    show("Red", "Blue");
    settlePanelMorph(dropdown, "Colour", { visible: true });
    show("Red");
    height = 150;
    settlePanelMorph(dropdown, "Colour", { visible: true });
    expect(ghost()).toBeNull();
    expect(glides()).toHaveLength(1);
  });

  it("keeps no copy of a panel without a leading pill, so nothing crossfades out of it", () => {
    show("loading");
    settlePanelMorph(dropdown, null, { visible: true });
    show("Red", "Blue");
    settlePanelMorph(dropdown, "Colour", { visible: true });
    expect(ghost()).toBeNull();
  });

  it("does not animate with animations off", () => {
    const host = document.createElement("div");
    host.setAttribute("data-animations", "off");
    document.body.appendChild(host);
    host.appendChild(dropdown);
    show("Red");
    settlePanelMorph(dropdown, "Colour", { visible: true });
    show("S", "M");
    height = 300;
    settlePanelMorph(dropdown, "Size", { visible: true });
    expect(animations).toHaveLength(0);
    expect(ghost()).toBeNull();
    host.remove();
  });

  it("does not animate in the classic options box", () => {
    const host = document.createElement("div");
    host.setAttribute("data-aia-options-style", "classic");
    document.body.appendChild(host);
    host.appendChild(dropdown);
    show("Red");
    settlePanelMorph(dropdown, "Colour", { visible: true });
    show("S", "M");
    height = 300;
    settlePanelMorph(dropdown, "Size", { visible: true });
    expect(animations).toHaveLength(0);
    expect(ghost()).toBeNull();
    host.remove();
  });

  it("does not animate under reduced motion", () => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: (query: string) => ({ matches: query.includes("reduce") }),
    });
    show("Red");
    settlePanelMorph(dropdown, "Colour", { visible: true });
    show("S", "M");
    height = 300;
    settlePanelMorph(dropdown, "Size", { visible: true });
    expect(animations).toHaveLength(0);
  });

  it("does not animate when Web Animations are missing", () => {
    (HTMLElement.prototype as { animate?: unknown }).animate = undefined;
    show("Red");
    settlePanelMorph(dropdown, "Colour", { visible: true });
    show("S", "M");
    height = 300;
    expect(() => settlePanelMorph(dropdown, "Size", { visible: true })).not.toThrow();
    expect(ghost()).toBeNull();
  });

  it("leaves a glide to land when the panel closes", () => {
    show("Red");
    settlePanelMorph(dropdown, "Colour", { visible: true });
    show("Red", "Blue");
    height = 260;
    settlePanelMorph(dropdown, "Colour", { visible: true });
    settlePanelMorph(dropdown, "Colour", { visible: false });
    expect(glides()[0].playState).not.toBe("idle");
    expect(panelMorphGlide(dropdown)).toBe(glides()[0]);
    expect(panelMorphTargetHeight(dropdown)).toBeNull();
  });

  it("glides on from the height on screen when the panel reopens before a landing glide lands", () => {
    show("Red");
    settlePanelMorph(dropdown, "Colour", { visible: true });
    show("Red", "Blue");
    height = 260;
    settlePanelMorph(dropdown, "Colour", { visible: true });
    settlePanelMorph(dropdown, "Colour", { visible: false });
    // Reopened mid-landing with other content: start where the panel is.
    midGlide = 230;
    show("Red", "Blue", "Green");
    height = 320;
    settlePanelMorph(dropdown, "Colour", { visible: true });
    expect(glides()[0].playState).toBe("idle");
    const glide = glides().find((a) => a.keyframes.length === 2 && a !== glides()[0]);
    expect(glide?.keyframes).toEqual([{ height: "230px" }, { height: "320px" }]);
    expect(panelMorphGlide(dropdown)).toBe(glide);
    // The close dropped the copy, so the reopen does not crossfade.
    expect(ghost()).toBeNull();
  });

  it("opens without a glide once a landing glide has landed", () => {
    show("Red");
    settlePanelMorph(dropdown, "Colour", { visible: true });
    show("Red", "Blue");
    height = 260;
    settlePanelMorph(dropdown, "Colour", { visible: true });
    settlePanelMorph(dropdown, "Colour", { visible: false });
    glides()[0].finish();
    show("Red");
    height = 150;
    settlePanelMorph(dropdown, "Colour", { visible: true });
    expect(glides()).toHaveLength(1);
    expect(panelMorphGlide(dropdown)).toBeNull();
  });

  it("stops a glide when motion is turned off, and on destroy", () => {
    show("Red");
    settlePanelMorph(dropdown, "Colour", { visible: true });
    show("Red", "Blue");
    height = 260;
    settlePanelMorph(dropdown, "Colour", { visible: true });
    settlePanelMorph(dropdown, "Colour", { visible: true, enabled: false });
    expect(glides()[0].playState).toBe("idle");
    expect(panelMorphGlide(dropdown)).toBeNull();

    settlePanelMorph(dropdown, "Colour", { visible: true });
    show("Red");
    height = 150;
    settlePanelMorph(dropdown, "Colour", { visible: true });
    expect(glides()).toHaveLength(2);
    destroyPanelMorph(dropdown);
    expect(glides()[1].playState).toBe("idle");
  });

  it("reports no glide once it has landed", async () => {
    show("Red");
    settlePanelMorph(dropdown, "Colour", { visible: true });
    show("Red", "Blue");
    height = 260;
    settlePanelMorph(dropdown, "Colour", { visible: true });
    glides()[0].finish();
    await flush();
    expect(panelMorphGlide(dropdown)).toBeNull();
  });
  it("reports a running glide's target height, and none once it has landed", async () => {
    show("Red");
    settlePanelMorph(dropdown, "Colour", { visible: true });
    expect(panelMorphTargetHeight(dropdown)).toBeNull();
    show("Red", "Blue");
    height = 260;
    midGlide = 220;
    settlePanelMorph(dropdown, "Colour", { visible: true });
    expect(panelMorphTargetHeight(dropdown)).toBe(260);
    glides()[0].finish();
    await flush();
    expect(panelMorphTargetHeight(dropdown)).toBeNull();
  });

  it("does not count a cancelled glide left in its state as running", () => {
    show("Red");
    settlePanelMorph(dropdown, "Colour", { visible: true });
    show("Red", "Blue");
    height = 260;
    settlePanelMorph(dropdown, "Colour", { visible: true });
    // Cancelled behind the morph's back: idle, not running, so nothing waits on it.
    glides()[0].cancel();
    expect(panelMorphGlide(dropdown)).toBeNull();
    expect(panelMorphTargetHeight(dropdown)).toBeNull();
  });

  it("glides from a height the viewport fit set after the last settle", () => {
    show("Red", "Blue");
    height = 300;
    settlePanelMorph(dropdown, "Colour", { visible: true });

    // The keyboard opens: the fit caps the panel at 200px with no new render.
    height = 200;
    notePanelMorphHeight(dropdown, 200);

    show("Red", "Blue", "Green");
    height = 240;
    settlePanelMorph(dropdown, "Colour", { visible: true });
    expect(glides()).toHaveLength(1);
    expect(glides()[0].keyframes).toEqual([{ height: "200px" }, { height: "240px" }]);
  });

  it("ignores a fitted height while a glide runs, or before the first settle", () => {
    notePanelMorphHeight(dropdown, 120);
    show("Red");
    settlePanelMorph(dropdown, "Colour", { visible: true });
    show("Red", "Blue");
    height = 260;
    settlePanelMorph(dropdown, "Colour", { visible: true });
    expect(glides()[0].keyframes).toEqual([{ height: "200px" }, { height: "260px" }]);

    // Mid-glide the panel's own height is the animated one; the glide owns it.
    notePanelMorphHeight(dropdown, 150);
    show("Red", "Blue", "Green");
    height = 320;
    midGlide = 230;
    settlePanelMorph(dropdown, "Colour", { visible: true });
    expect(glides()[1].keyframes).toEqual([{ height: "230px" }, { height: "320px" }]);
  });

  it("keeps links and buttons in the ghost from navigating or submitting", () => {
    show("Red");
    const link = document.createElement("a");
    link.href = "https://shop.test/p1";
    link.textContent = "Runner";
    const button = document.createElement("button");
    button.textContent = "skip";
    dropdown.append(link, button);
    settlePanelMorph(dropdown, "Colour", { visible: true });
    show("S");
    settlePanelMorph(dropdown, "Size", { visible: true });

    const copy = ghost() as HTMLElement;
    expect(copy.querySelector("a")?.hasAttribute("href")).toBe(false);
    expect(copy.querySelector("button")?.disabled).toBe(true);
  });

  it("leaves the press look out of the ghost, so it cannot dim the new options", () => {
    show("Red", "Blue");
    const [red, blue] = Array.from(dropdown.children) as HTMLElement[];
    red.className = "magicx-aia-option magicx-aia-option--pressed";
    blue.className = "magicx-aia-option _pressed_1x2y3 aia-suggestion-item-pressed";
    settlePanelMorph(dropdown, "Colour", { visible: true });
    show("S");
    settlePanelMorph(dropdown, "Size", { visible: true });

    const copy = ghost() as HTMLElement;
    expect(copy.querySelector('[class*="pressed"]')).toBeNull();
    expect(copy.children[0].className).toBe("magicx-aia-option");
    expect(copy.children[1].className).toBe("magicx-aia-option");
  });

  it("bakes the press look into the ghost: the pick keeps its shade, the rest dim", () => {
    show("Red", "Blue");
    const [red] = Array.from(dropdown.children) as HTMLElement[];
    red.className = "magicx-aia-option magicx-aia-option--pressed";
    red.style.backgroundColor = "rgb(1, 2, 3)";
    settlePanelMorph(dropdown, "Colour", { visible: true });
    show("S");
    settlePanelMorph(dropdown, "Size", { visible: true });

    const copy = ghost() as HTMLElement;
    const [pick, sibling] = Array.from(copy.children) as HTMLElement[];
    expect(pick.style.backgroundColor).toBe("rgb(1, 2, 3)");
    expect(pick.style.opacity).toBe("");
    expect(sibling.style.opacity).toBe("0.35");
  });

  it("refreshes a reused copy when a press lands on a render that changed nothing", () => {
    show("Red", "Blue");
    settlePanelMorph(dropdown, "Colour", { visible: true });
    // Same question, same rows: the copy taken here would be reused, but the
    // press only arrives now, so the leaving ghost must still show it.
    const [red] = Array.from(dropdown.children) as HTMLElement[];
    red.className = "magicx-aia-option magicx-aia-option--pressed";
    red.style.backgroundColor = "rgb(1, 2, 3)";
    settlePanelMorph(dropdown, "Colour", { visible: true });
    show("S");
    settlePanelMorph(dropdown, "Size", { visible: true });

    const copy = ghost() as HTMLElement;
    expect((copy.children[0] as HTMLElement).style.backgroundColor).toBe("rgb(1, 2, 3)");
    expect((copy.children[1] as HTMLElement).style.opacity).toBe("0.35");
  });

  it("drops the pressed look from the stored copy when the press is released", () => {
    show("Red", "Blue");
    const [red] = Array.from(dropdown.children) as HTMLElement[];
    red.className = "magicx-aia-option magicx-aia-option--pressed";
    red.style.backgroundColor = "rgb(1, 2, 3)";
    settlePanelMorph(dropdown, "Colour", { visible: true });
    // The hold timer releases the press: nothing replaced the row in time.
    red.className = "magicx-aia-option";
    red.style.backgroundColor = "";
    clearPanelMorphPressLook(dropdown);
    show("S");
    settlePanelMorph(dropdown, "Size", { visible: true });

    const copy = ghost() as HTMLElement;
    const [pick, sibling] = Array.from(copy.children) as HTMLElement[];
    expect(pick.style.backgroundColor).toBe("");
    expect(sibling.style.opacity).toBe("");
    expect(copy.querySelector("[data-aia-press-baked]")).toBeNull();
  });
});
