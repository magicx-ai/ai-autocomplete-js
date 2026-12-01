import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PillList } from "../../src/components/PillList";
import type { Suggestion } from "../../src/types";

const pills: Suggestion[] = [
  {
    parameter: "task",
    text: "type",
    required: true,
    options: [{ text: "email", is_tappable: true, kind: "email" }],
  },
  {
    parameter: "goal",
    text: "goal",
    required: false,
    options: [{ text: "onboard", is_tappable: true, kind: null }],
  },
];

describe("PillList", () => {
  it("renders all pill labels", () => {
    render(<PillList pills={pills} activePillIndex={0} onSelectPill={vi.fn()} />);
    expect(screen.getByText("type")).toBeInTheDocument();
    expect(screen.getByText("goal")).toBeInTheDocument();
  });

  it("calls onSelectPill with correct index when clicked", () => {
    const onSelectPill = vi.fn();
    render(<PillList pills={pills} activePillIndex={0} onSelectPill={onSelectPill} />);
    fireEvent.click(screen.getByText("goal"));
    expect(onSelectPill).toHaveBeenCalledWith(1);
  });

  it("renders the active pill selected (full opacity) when activeSelected is set", () => {
    render(<PillList pills={pills} activePillIndex={0} activeSelected onSelectPill={vi.fn()} />);
    const typeBtn = screen.getByText("type");
    expect(typeBtn.style.getPropertyValue("--aia-pill-opacity")).toBe("1");
  });

  it("renders the active pill in the first state (0.7) when not selected", () => {
    // Until the active pill is selected (e.g. an option is highlighted in auto
    // mode, or the pill is tapped in manual mode) it sits at the positional
    // `first` tier rather than `selected`.
    render(<PillList pills={pills} activePillIndex={0} onSelectPill={vi.fn()} />);
    const typeBtn = screen.getByText("type");
    expect(typeBtn.style.getPropertyValue("--aia-pill-opacity")).toBe("0.7");
  });

  it("renders the second pill at the next tier (0.4)", () => {
    render(<PillList pills={pills} activePillIndex={0} activeSelected onSelectPill={vi.fn()} />);
    const goalBtn = screen.getByText("goal");
    expect(goalBtn.style.getPropertyValue("--aia-pill-opacity")).toBe("0.4");
  });

  it("renders empty when no pills", () => {
    const { container } = render(
      <PillList pills={[]} activePillIndex={0} onSelectPill={vi.fn()} />,
    );
    expect(container.querySelectorAll("button")).toHaveLength(0);
  });

  it("renders pills with data-aia-pill attribute", () => {
    const { container } = render(
      <PillList pills={pills} activePillIndex={0} onSelectPill={vi.fn()} />,
    );
    expect(container.querySelectorAll("[data-aia-pill]")).toHaveLength(pills.length);
  });
});
