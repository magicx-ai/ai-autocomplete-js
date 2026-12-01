import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderTimeWheel } from "../../src/render/renderTimeWheel";
import { TIME_WHEEL_ROW_HEIGHT } from "../../src/time/time";
import { uiStringsFor } from "../../src/utils/uiStrings";

const at = (h: number, m = 0) => h * 60 + m;
const strings = uiStringsFor("en");

function setup(minutes = at(19, 30), touched = false) {
  const parent = document.createElement("div");
  document.body.appendChild(parent);
  const callbacks = { onTimeChange: vi.fn(), onTimeCommit: vi.fn() };
  const render = (m = minutes, interactive = true) =>
    renderTimeWheel(parent, { minutes: m, touched }, strings, callbacks, interactive);
  render();
  const column = (name: string) =>
    parent.querySelector<HTMLElement>(`[data-aia-time-column="${name}"]`) as HTMLElement;
  const selected = (name: string) =>
    column(name).querySelector(".magicx-aia-time-wheel-row--selected")?.textContent;
  return { parent, callbacks, render, column, selected };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("renderTimeWheel", () => {
  it("draws the three wheels with the time on their top rows", () => {
    const { parent, column, selected } = setup(at(19, 30));
    expect(parent.querySelector("[data-aia-time-wheel]")?.getAttribute("aria-label")).toBe("Time");
    expect(selected("hour")).toBe("7");
    expect(selected("minute")).toBe("30");
    expect(selected("period")).toBe("PM");
    // Each wheel is scrolled so its chosen row is the top one.
    expect(column("hour").scrollTop).toBe(7 * TIME_WHEEL_ROW_HEIGHT);
    expect(column("minute").scrollTop).toBe(6 * TIME_WHEEL_ROW_HEIGHT);
    expect(column("period").scrollTop).toBe(1 * TIME_WHEEL_ROW_HEIGHT);
    // The time is announced in words; the wheels are a pointer surface.
    expect(parent.querySelector("[data-aia-time-value]")?.textContent).toBe("7:30 PM");
    expect(
      parent.querySelector(".magicx-aia-time-wheel-columns")?.getAttribute("aria-hidden"),
    ).toBe("true");
  });

  it("answers with Done", () => {
    const { parent, callbacks } = setup();
    const done = parent.querySelector<HTMLButtonElement>("[data-aia-time-done]");
    expect(done?.textContent).toBe("Done");
    done?.click();
    expect(callbacks.onTimeCommit).toHaveBeenCalledTimes(1);
  });

  it("turns a wheel to a tapped row without answering", () => {
    const { column, callbacks } = setup(at(19, 30));
    column("hour").querySelectorAll<HTMLElement>("[data-aia-time-row]")[9].click();
    expect(callbacks.onTimeChange).toHaveBeenCalledWith(at(21, 30));
    expect(callbacks.onTimeCommit).not.toHaveBeenCalled();
  });

  it("reports the row a scrolled wheel settles on", () => {
    const { column, callbacks } = setup(at(19, 30));
    const minute = column("minute");
    minute.scrollTop = 9 * TIME_WHEEL_ROW_HEIGHT + 4;
    minute.dispatchEvent(new Event("scroll"));
    expect(callbacks.onTimeChange).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(callbacks.onTimeChange).toHaveBeenCalledWith(at(19, 45));
  });

  it("does not mistake its own scrolling for the user's", () => {
    const { column, callbacks, render } = setup(at(19, 30));
    render(at(19, 50));
    // The scroll event the sync itself causes.
    column("minute").dispatchEvent(new Event("scroll"));
    vi.advanceTimersByTime(200);
    expect(callbacks.onTimeChange).not.toHaveBeenCalled();
    expect(column("minute").scrollTop).toBe(10 * TIME_WHEEL_ROW_HEIGHT);
  });

  it("follows a time moved from elsewhere (the keyboard)", () => {
    const { render, selected, column } = setup(at(19, 30));
    render(at(8, 5));
    expect(selected("hour")).toBe("8");
    expect(selected("minute")).toBe("05");
    expect(selected("period")).toBe("AM");
    expect(column("period").scrollTop).toBe(0);
  });

  it("takes no answer during the press window", () => {
    const { parent, callbacks, render, column } = setup();
    render(at(19, 30), false);
    parent.querySelector<HTMLButtonElement>("[data-aia-time-done]")?.click();
    column("hour").querySelector<HTMLElement>("[data-aia-time-row]")?.click();
    expect(callbacks.onTimeCommit).not.toHaveBeenCalled();
    expect(callbacks.onTimeChange).not.toHaveBeenCalled();
  });

  it("is removed when there is no time to show", () => {
    const { parent } = setup();
    renderTimeWheel(parent, null, strings, { onTimeChange: vi.fn(), onTimeCommit: vi.fn() });
    expect(parent.querySelector("[data-aia-time-wheel]")).toBeNull();
  });
});
