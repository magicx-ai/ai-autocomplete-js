import type { LocationView } from "@magicx-eng/ai-autocomplete-vanilla";
import { fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AIAutocompleteDropdown } from "../src/AIAutocompleteDropdown";

const PLACES = [
  { id: "p-seattle", name: "Seattle", secondary: "WA, USA" },
  { id: "p-seaside", name: "Seaside", secondary: "OR, USA" },
];

const idle: LocationView = { query: "", places: [], status: "idle", highlighted: -1 };

/**
 * As the hook hands it over: the location suggestion has no options, and the
 * field is drawn from `locationView`.
 */
function renderField(props: Record<string, unknown> = {}) {
  const handlers = {
    onLocationQuery: vi.fn(),
    onLocationMove: vi.fn(),
    onLocationCommit: vi.fn(),
    onLocationFocusChange: vi.fn(),
  };
  const ui = (extra: Record<string, unknown>) => (
    <AIAutocompleteDropdown
      suggestions={[{ parameter: "destination", text: "destination", required: true, options: [] }]}
      activeIndex={-1}
      onSelect={vi.fn()}
      onHighlight={vi.fn()}
      isOpen={true}
      id="dd"
      formatType="location"
      locationView={idle}
      {...handlers}
      {...props}
      {...extra}
    />
  );
  const utils = render(ui({}));
  const field = () =>
    utils.container.querySelector("[data-aia-location-input]") as HTMLInputElement;
  return {
    ...utils,
    ...handlers,
    field,
    rerenderWith: (extra: Record<string, unknown>) => utils.rerender(ui(extra)),
  };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("<AIAutocompleteDropdown> location field", () => {
  it("renders the search field instead of the options grid, and stays up with no options", () => {
    const { container, field } = renderField();
    expect(field()).not.toBeNull();
    expect(field().placeholder).toBe("Say a location");
    expect(container.querySelector("[data-aia-grid]")).toBeNull();
  });

  it("reports typing, and lists the places found", () => {
    const { container, field, onLocationQuery, rerenderWith } = renderField();
    fireEvent.change(field(), { target: { value: "sea" } });
    expect(onLocationQuery).toHaveBeenCalledWith("sea");

    rerenderWith({
      locationView: { query: "sea", places: PLACES, status: "done", highlighted: 0 },
    });
    const rows = container.querySelectorAll("[data-aia-location-row]");
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain("Seattle");
    expect(rows[0].textContent).toContain("WA, USA");
    expect(rows[0].getAttribute("aria-selected")).toBe("true");
    expect(field().getAttribute("aria-activedescendant")).toBe(rows[0].id);
  });

  it("moves the highlight with the arrows and answers with Enter or a tap", () => {
    const { container, field, onLocationMove, onLocationCommit } = renderField({
      locationView: { query: "sea", places: PLACES, status: "done", highlighted: 0 },
    });
    fireEvent.keyDown(field(), { key: "ArrowDown" });
    expect(onLocationMove).toHaveBeenCalledWith(1);
    fireEvent.keyDown(field(), { key: "ArrowUp" });
    expect(onLocationMove).toHaveBeenCalledWith(-1);

    fireEvent.keyDown(field(), { key: "Enter" });
    expect(onLocationCommit).toHaveBeenCalledWith();

    fireEvent.click(container.querySelectorAll("[data-aia-location-row]")[1]);
    expect(onLocationCommit).toHaveBeenCalledWith(1);
  });

  it("says Enter will use the typed text when nothing was found", () => {
    const { container } = renderField({
      locationView: { query: "zzz", places: [], status: "done", highlighted: -1 },
    });
    const note = container.querySelector("[data-aia-location-note]");
    expect(note?.textContent).toContain("No places found");
    expect(note?.textContent).toContain("Press Enter to use what you typed");
  });

  it("shows loading bars while a search with nothing to show yet is in flight", () => {
    const { container } = renderField({
      locationView: { query: "sea", places: [], status: "loading", highlighted: -1 },
    });
    expect(container.querySelector("[data-aia-location-loading]")).not.toBeNull();
  });

  it("leaves the caret in the input when it opens, until the user clicks into it", () => {
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    const { onLocationFocusChange } = renderField({ isFocused: true });
    expect(document.activeElement).toBe(input);
    expect(onLocationFocusChange).not.toHaveBeenCalled();
  });

  it("takes focus on a re-edit, and hands it back on Escape", () => {
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    const { field, onLocationFocusChange } = renderField({ isFocused: true, isReediting: true });
    expect(document.activeElement).toBe(field());
    // It claimed focus before moving it, so the input's blur keeps the panel up.
    expect(onLocationFocusChange).toHaveBeenCalledWith(true);

    fireEvent.keyDown(field(), { key: "Escape" });
    expect(document.activeElement).toBe(input);
    expect(onLocationFocusChange).toHaveBeenLastCalledWith(false);
  });

  it("hands focus back on Escape after the field was reached by Tab, not a click", () => {
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    const { field, onLocationFocusChange } = renderField({ isFocused: true });
    // Tab: focus moves with no mousedown first.
    field().focus();
    expect(document.activeElement).toBe(field());
    expect(onLocationFocusChange).toHaveBeenLastCalledWith(true);

    fireEvent.keyDown(field(), { key: "Escape" });
    expect(document.activeElement).toBe(input);
    expect(onLocationFocusChange).toHaveBeenLastCalledWith(false);
  });

  it("takes focus on a re-edit that starts after the field was declined", () => {
    // Regression: with two location questions in a row the field never goes
    // away, so an Escape on the first one left it declined, and tapping the
    // answer to edit it again did not move focus into the field.
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    const { field, rerenderWith } = renderField({ isFocused: true });
    field().focus();
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(document.activeElement).toBe(input);

    rerenderWith({ isFocused: true, isReediting: true });
    expect(document.activeElement).toBe(field());
  });

  it("keeps focus in the input after an answer, through the press window", () => {
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    const done: LocationView = { query: "sea", places: PLACES, status: "done", highlighted: 0 };
    const { field, rerenderWith } = renderField({
      isFocused: true,
      isReediting: true,
      locationView: done,
    });
    expect(document.activeElement).toBe(field());

    fireEvent.keyDown(field(), { key: "Enter" });
    expect(document.activeElement).toBe(input);
    // The answered field is still drawn during the press window; it must not
    // take focus back (regression: it did, then vanished with it).
    rerenderWith({ isFocused: true, locationView: done, skipDisabled: true });
    expect(document.activeElement).toBe(input);
  });

  it("opens a re-edited answer selected, so typing replaces it", () => {
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    const { field } = renderField({
      isFocused: true,
      isReediting: true,
      locationView: { query: "Seattle, WA", places: [], status: "idle", highlighted: -1 },
    });
    expect(document.activeElement).toBe(field());
    expect(field().value).toBe("Seattle, WA");
    expect([field().selectionStart, field().selectionEnd]).toEqual([0, "Seattle, WA".length]);
  });

  it("doesn't take focus while the widget doesn't have it", () => {
    const { field } = renderField({ isFocused: false });
    expect(document.activeElement).not.toBe(field());
  });

  it("takes no answer during the press window", () => {
    const { field, onLocationCommit } = renderField({
      locationView: { query: "sea", places: PLACES, status: "done", highlighted: 0 },
      skipDisabled: true,
    });
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(onLocationCommit).not.toHaveBeenCalled();
  });

  it("holds the field back while loading and shows the fallback skeleton instead", () => {
    const { container, field } = renderField({ isLoading: true });
    expect(field()).toBeNull();
    expect(container.querySelector("[data-aia-skeleton-bars]")).not.toBeNull();
  });

  it("leaves Tab to the browser, so the keyboard can move on past the field", () => {
    // Regression: Tab was cancelled and sent focus back to the input, whose
    // next tab stop is the field again — a keyboard trap.
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    const { field } = renderField({ isFocused: true, isReediting: true });
    expect(document.activeElement).toBe(field());
    const tab = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    field().dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(false);
  });

  it("hands focus back and releases its claim when it goes away while focused", () => {
    // Regression: withheld while loading (a skip that fetches, say), the
    // field unmounted with focus in it — focus fell to the body while the
    // core still counted the widget as focused.
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    const { field, rerenderWith, onLocationFocusChange } = renderField({
      isFocused: true,
      isReediting: true,
    });
    expect(document.activeElement).toBe(field());
    rerenderWith({ isFocused: true, isLoading: true });
    expect(field()).toBeNull();
    expect(document.activeElement).toBe(input);
    expect(onLocationFocusChange).toHaveBeenLastCalledWith(false);
  });

  it("claims the widget's focus for a press on the field's icon, not only its input", () => {
    const { container, onLocationFocusChange } = renderField();
    const icon = container.querySelector("[data-aia-location] label svg") as SVGElement;
    const press = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    icon.dispatchEvent(press);
    expect(onLocationFocusChange).toHaveBeenCalledWith(true);
    // It stopped at the field, so the dropdown's guard didn't cancel the press.
    expect(press.defaultPrevented).toBe(false);
  });

  it("releases its focus claim, and stops retrying, when focus() is refused", () => {
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    const spy = vi.spyOn(HTMLInputElement.prototype, "focus").mockImplementation(() => {});
    const { onLocationFocusChange, rerenderWith } = renderField({
      isFocused: true,
      isReediting: true,
    });
    expect(onLocationFocusChange).toHaveBeenLastCalledWith(false);
    const calls = onLocationFocusChange.mock.calls.length;
    rerenderWith({ isFocused: true });
    expect(onLocationFocusChange.mock.calls.length).toBe(calls);
    spy.mockRestore();
  });

  it("hands focus back when the panel closes with focus still in the field", () => {
    // Regression: skipping the location pill closed the panel, which keeps
    // drawing its last content to fade out — focus stayed in a field nobody
    // could see, and typing went into it.
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    const { field, rerenderWith, onLocationFocusChange } = renderField({
      isFocused: true,
      isReediting: true,
    });
    expect(document.activeElement).toBe(field());
    rerenderWith({ isFocused: false, isOpen: false });
    expect(document.activeElement).toBe(input);
    expect(onLocationFocusChange).toHaveBeenLastCalledWith(false);
  });

  it("lets the user click back into the input without the field taking focus back", async () => {
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    const { field, rerenderWith } = renderField({ isFocused: true, isReediting: true });
    expect(document.activeElement).toBe(field());
    // The field's blur lands first, so one render sees the widget unfocused…
    input.focus();
    rerenderWith({ isFocused: false });
    // …then the input's focus is rendered.
    rerenderWith({ isFocused: true });
    await new Promise((r) => setTimeout(r, 10));
    rerenderWith({ isFocused: true });
    expect(document.activeElement).toBe(input);
  });

  it("does not render a field for an ordinary suggestion", () => {
    const { field } = renderField({ formatType: "options", locationView: null });
    expect(field()).toBeNull();
  });
});
