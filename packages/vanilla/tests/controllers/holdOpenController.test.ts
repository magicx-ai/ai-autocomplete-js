import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HoldOpenController } from "../../src/controllers/holdOpenController";
import { createDerivedStore, createStore, type DerivedStore } from "../../src/state";
import type { CoreDerivedState, CoreInputState } from "../../src/types";

/**
 * The controller against a store whose only derived field is the panel's
 * visibility, gated the way derive/dropdown.ts gates it: content to show, and
 * focus or a hold. The real derivation is covered end to end in
 * AIAutocomplete.holdOpen.test.ts; the touch behaviour was checked in
 * Chromium's mobile emulation against the built bundle.
 */
interface Inputs {
  isFocused: boolean;
  dropdownHeld: boolean;
  hasContent: boolean;
}

let touchPrimary = true;
const realMatchMedia = window.matchMedia;

function setup(initial: Partial<Inputs> = {}) {
  const base = createStore<Inputs>({
    isFocused: false,
    dropdownHeld: false,
    hasContent: true,
    ...initial,
  });
  const store = createDerivedStore(base, (s) => ({
    isDropdownOpen: s.hasContent && (s.isFocused || s.dropdownHeld),
  }));
  const container = document.createElement("div");
  const wrapper = document.createElement("div");
  wrapper.setAttribute("data-aia-input-wrapper", "");
  const dropdown = document.createElement("div");
  dropdown.setAttribute("data-aia-dropdown", "");
  container.append(wrapper, dropdown);
  const page = document.createElement("p");
  const button = document.createElement("button");
  document.body.append(container, page, button);
  const controller = new HoldOpenController(
    store as unknown as DerivedStore<CoreInputState, CoreDerivedState>,
    container,
  );
  return { store, controller, container, wrapper, dropdown, page, button };
}

function press(target: Element, { cancel = false } = {}) {
  target.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
  target.dispatchEvent(
    new Event(cancel ? "pointercancel" : "pointerup", { bubbles: true, composed: true }),
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  touchPrimary = true;
  window.matchMedia = ((query: string) => ({
    get matches() {
      return query === "(hover: none) and (pointer: coarse)" && touchPrimary;
    },
    media: query,
  })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  vi.useRealTimers();
  window.matchMedia = realMatchMedia;
  document.body.innerHTML = "";
});

describe("HoldOpenController", () => {
  it("keeps the panel up through a blur, and closes it on the next tap outside", () => {
    const { store, controller, page } = setup();
    store.set({ isFocused: true });
    expect(store.get().dropdownHeld).toBe(true);

    // Tapping the page dismisses the keyboard: the press lands while the
    // field is still focused, the blur follows.
    press(page);
    store.set({ isFocused: false });
    expect(store.get().isDropdownOpen).toBe(true);

    press(page);
    vi.advanceTimersByTime(200);
    expect(store.get().dropdownHeld).toBe(false);
    expect(store.get().isDropdownOpen).toBe(false);
    controller.dispose();
  });

  it("holds through a blur that no press caused (the keyboard's own done key)", () => {
    const { store, controller } = setup();
    store.set({ isFocused: true });
    store.set({ isFocused: false });
    expect(store.get().isDropdownOpen).toBe(true);
    controller.dispose();
  });

  it("leaves the panel up when the page is scrolled rather than tapped", () => {
    const { store, controller, page } = setup();
    store.set({ isFocused: true });
    store.set({ isFocused: false });
    press(page, { cancel: true });
    vi.advanceTimersByTime(200);
    expect(store.get().isDropdownOpen).toBe(true);
    controller.dispose();
  });

  it("ignores taps inside the widget", () => {
    const { store, controller, wrapper, dropdown } = setup();
    store.set({ isFocused: true });
    store.set({ isFocused: false });
    press(dropdown);
    press(wrapper);
    vi.advanceTimersByTime(200);
    expect(store.get().isDropdownOpen).toBe(true);
    controller.dispose();
  });

  it("closes with the blur when the press that caused it was aimed at a control", () => {
    // A theme's close button for its search drawer: holding the panel open
    // would leave it (and the page dimmed behind it) in a closing drawer.
    const { store, controller, button } = setup();
    store.set({ isFocused: true });
    press(button);
    store.set({ isFocused: false });
    expect(store.get().isDropdownOpen).toBe(false);

    // The next focus latches again.
    store.set({ isFocused: true });
    expect(store.get().dropdownHeld).toBe(true);
    controller.dispose();
  });

  it("re-latches when a press on a control does not blur the field", () => {
    // A Tier 2 consumer's own input tapped to move the caret, or a button iOS
    // doesn't move focus to: the latch is dropped at pointerdown, and must
    // come back once it is clear no blur followed.
    const { store, controller, button } = setup();
    store.set({ isFocused: true });
    press(button);
    expect(store.get().dropdownHeld).toBe(false);
    vi.advanceTimersByTime(200);
    expect(store.get().dropdownHeld).toBe(true);
    store.set({ isFocused: false });
    expect(store.get().isDropdownOpen).toBe(true);
    controller.dispose();
  });

  it("does not release on the very tap that dismisses the keyboard, whenever its blur lands", () => {
    // Blur between pointerdown and pointerup: the press began while focused,
    // so it is the dismissal, not the tap that closes the held panel.
    const { store, controller, page } = setup();
    store.set({ isFocused: true });
    page.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
    store.set({ isFocused: false });
    page.dispatchEvent(new Event("pointerup", { bubbles: true, composed: true }));
    vi.advanceTimersByTime(200);
    expect(store.get().isDropdownOpen).toBe(true);
    controller.dispose();
  });

  it("drops the release when the field is focused again before it lands", () => {
    // A Tier 2 consumer's own input isn't marked as inside: tapping it reads
    // as outside, and its focus arrives just after the pointer is released.
    const { store, controller, page } = setup();
    store.set({ isFocused: true });
    store.set({ isFocused: false });
    press(page);
    store.set({ isFocused: true });
    vi.advanceTimersByTime(200);
    expect(store.get().dropdownHeld).toBe(true);
    expect(store.get().isDropdownOpen).toBe(true);
    controller.dispose();
  });

  it("never re-opens a panel that closed for another reason", () => {
    const { store, controller } = setup();
    store.set({ isFocused: true });
    store.set({ hasContent: false });
    expect(store.get().dropdownHeld).toBe(false);
    store.set({ isFocused: false });
    store.set({ hasContent: true });
    expect(store.get().isDropdownOpen).toBe(false);
    controller.dispose();
  });

  it("keeps the latch across a pick that empties the panel until its request loads", () => {
    const { store, controller } = setup();
    store.set({ isFocused: true });
    store.set({ isFocused: false });
    expect(store.get().isDropdownOpen).toBe(true);

    // The pick takes the last question off screen, then its request starts
    // loading. The field is not focused, so nothing would re-latch.
    controller.through(() => {
      store.set({ hasContent: false });
      expect(store.get().dropdownHeld).toBe(true);
      store.set({ hasContent: true });
    });

    expect(store.get().dropdownHeld).toBe(true);
    expect(store.get().isDropdownOpen).toBe(true);
    controller.dispose();
  });

  it("drops the latch after a pick that leaves the panel closed", () => {
    const { store, controller } = setup();
    store.set({ isFocused: true });
    store.set({ isFocused: false });

    controller.through(() => {
      // Picks nest (an All row is a pick that skips).
      controller.through(() => store.set({ hasContent: false }));
      expect(store.get().dropdownHeld).toBe(true);
    });

    expect(store.get().dropdownHeld).toBe(false);
    store.set({ hasContent: true });
    expect(store.get().isDropdownOpen).toBe(false);
    controller.dispose();
  });

  it("drops the latch even when the pick throws", () => {
    const { store, controller } = setup();
    store.set({ isFocused: true });
    store.set({ isFocused: false });

    expect(() =>
      controller.through(() => {
        store.set({ hasContent: false });
        throw new Error("pick failed");
      }),
    ).toThrow("pick failed");

    expect(store.get().dropdownHeld).toBe(false);
    controller.dispose();
  });

  it("latches ahead of a deliberate blur, even after a press it had declined", () => {
    const { store, controller, button } = setup();
    store.set({ isFocused: true });
    // A press on a button outside dropped the latch, and no blur followed yet.
    button.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
    expect(store.get().dropdownHeld).toBe(false);
    const open: boolean[] = [];
    store.subscribe((s) => open.push(s.isDropdownOpen));

    controller.holdThroughBlur();
    expect(store.get().dropdownHeld).toBe(true);
    store.set({ isFocused: false });

    expect(open.every(Boolean)).toBe(true);
    expect(store.get().isDropdownOpen).toBe(true);
    controller.dispose();
  });

  it("does not latch ahead of a blur where the pointer hovers, or for a closed panel", () => {
    const closed = setup({ hasContent: false });
    closed.store.set({ isFocused: true });
    closed.controller.holdThroughBlur();
    expect(closed.store.get().dropdownHeld).toBe(false);
    closed.controller.dispose();

    touchPrimary = false;
    const desktop = setup();
    desktop.store.set({ isFocused: true });
    desktop.controller.holdThroughBlur();
    expect(desktop.store.get().dropdownHeld).toBe(false);
    desktop.controller.dispose();
  });

  it("does nothing on a device with a hovering pointer", () => {
    touchPrimary = false;
    const { store, controller } = setup();
    store.set({ isFocused: true });
    store.set({ isFocused: false });
    expect(store.get().dropdownHeld).toBe(false);
    expect(store.get().isDropdownOpen).toBe(false);
    controller.dispose();
  });

  it("reads the device at the moment it matters, the way a pick does", () => {
    // One source for "touch-primary" (dom/pickFocus.ts): a device that turns
    // into one after the controller was built is followed.
    touchPrimary = false;
    const { store, controller } = setup();
    touchPrimary = true;
    store.set({ isFocused: true });
    expect(store.get().dropdownHeld).toBe(true);
    store.set({ isFocused: false });
    expect(store.get().isDropdownOpen).toBe(true);
    controller.dispose();
  });

  it("stops listening once disposed", () => {
    const { store, controller, page } = setup();
    store.set({ isFocused: true });
    store.set({ isFocused: false });
    controller.dispose();
    press(page);
    vi.advanceTimersByTime(200);
    expect(store.get().isDropdownOpen).toBe(true);
  });
});
