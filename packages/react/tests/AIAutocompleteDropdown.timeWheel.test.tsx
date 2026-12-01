import { TIME_WHEEL_ROW_HEIGHT } from "@magicx-eng/ai-autocomplete-vanilla";
import { act, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AIAutocompleteDropdown } from "../src/AIAutocompleteDropdown";

const at = (h: number, m = 0) => h * 60 + m;

/**
 * As the hook hands it over: the time suggestion's own options are already
 * gone (the core empties them), and the wheel is drawn from `timeView`.
 */
function renderWheel(props: Record<string, unknown> = {}) {
  const onTimeChange = vi.fn();
  const onTimeCommit = vi.fn();
  const utils = render(
    <AIAutocompleteDropdown
      suggestions={[{ parameter: "pickup_time", text: "pickup time", required: true, options: [] }]}
      activeIndex={-1}
      onSelect={vi.fn()}
      onHighlight={vi.fn()}
      isOpen={true}
      id="dd"
      formatType="time"
      timeView={{ minutes: at(19, 30), touched: false }}
      onTimeChange={onTimeChange}
      onTimeCommit={onTimeCommit}
      {...props}
    />,
  );
  const column = (name: string) =>
    utils.container.querySelector(`[data-aia-time-column="${name}"]`) as HTMLElement;
  const selected = (name: string) =>
    column(name).querySelector('[data-aia-time-row][class*="selected"]')?.textContent;
  return { ...utils, onTimeChange, onTimeCommit, column, selected };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("<AIAutocompleteDropdown> time wheel", () => {
  it("renders the wheel instead of the options grid, and stays up with no options", () => {
    const { container, selected } = renderWheel();
    expect(container.querySelector("[data-aia-time-wheel]")).not.toBeNull();
    expect(container.querySelector("[data-aia-grid]")).toBeNull();
    expect(container.querySelector("[data-aia-time-value]")?.textContent).toBe("7:30 PM");
    expect(selected("hour")).toBe("7");
    expect(selected("minute")).toBe("30");
    expect(selected("period")).toBe("PM");
  });

  it("scrolls each wheel so its chosen row is on top", () => {
    const { column } = renderWheel();
    expect(column("hour").scrollTop).toBe(7 * TIME_WHEEL_ROW_HEIGHT);
    expect(column("minute").scrollTop).toBe(6 * TIME_WHEEL_ROW_HEIGHT);
    expect(column("period").scrollTop).toBe(TIME_WHEEL_ROW_HEIGHT);
  });

  it("turns a wheel to a tapped row, and answers only with Done", () => {
    const { container, column, onTimeChange, onTimeCommit } = renderWheel();
    fireEvent.click(column("period").querySelectorAll("[data-aia-time-row]")[0]);
    expect(onTimeChange).toHaveBeenCalledWith(at(7, 30));
    expect(onTimeCommit).not.toHaveBeenCalled();

    const done = container.querySelector("[data-aia-time-done]") as HTMLElement;
    expect(done.textContent).toBe("Done");
    fireEvent.click(done);
    expect(onTimeCommit).toHaveBeenCalledTimes(1);
  });

  it("reports the row a scrolled wheel settles on", () => {
    const { column, onTimeChange } = renderWheel();
    const hour = column("hour");
    hour.scrollTop = 9 * TIME_WHEEL_ROW_HEIGHT + 3;
    fireEvent.scroll(hour);
    expect(onTimeChange).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(onTimeChange).toHaveBeenCalledWith(at(21, 30));
  });

  it("follows a time moved from elsewhere without echoing it back", () => {
    const { rerender, column, onTimeChange, onTimeCommit } = renderWheel();
    rerender(
      <AIAutocompleteDropdown
        suggestions={[
          { parameter: "pickup_time", text: "pickup time", required: true, options: [] },
        ]}
        activeIndex={-1}
        onSelect={vi.fn()}
        onHighlight={vi.fn()}
        isOpen={true}
        id="dd"
        formatType="time"
        timeView={{ minutes: at(19, 50), touched: true }}
        onTimeChange={onTimeChange}
        onTimeCommit={onTimeCommit}
      />,
    );
    expect(column("minute").scrollTop).toBe(10 * TIME_WHEEL_ROW_HEIGHT);
    fireEvent.scroll(column("minute"));
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(onTimeChange).not.toHaveBeenCalled();
  });

  it("takes no answer during the press window", () => {
    const { container, onTimeCommit } = renderWheel({ skipDisabled: true });
    fireEvent.click(container.querySelector("[data-aia-time-done]") as HTMLElement);
    expect(onTimeCommit).not.toHaveBeenCalled();
  });

  it("holds the wheel back while loading and shows the fallback skeleton instead", () => {
    const { container } = renderWheel({ isLoading: true });
    expect(container.querySelector("[data-aia-time-wheel]")).toBeNull();
    expect(container.querySelector("[data-aia-skeleton-bars]")).not.toBeNull();
  });

  it("does not render a wheel for an ordinary suggestion", () => {
    const { container } = renderWheel({ formatType: "options", timeView: null });
    expect(container.querySelector("[data-aia-time-wheel]")).toBeNull();
  });
});
