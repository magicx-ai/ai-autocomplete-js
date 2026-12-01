import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SubmitButton } from "../../src/components/SubmitButton";

describe("SubmitButton", () => {
  it("renders an accessible submit button", () => {
    render(<SubmitButton onClick={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Submit" })).toBeInTheDocument();
  });

  it("calls onClick when clicked", () => {
    const onClick = vi.fn();
    render(<SubmitButton onClick={onClick} />);
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("is disabled (and does not fire onClick) when disabled", () => {
    const onClick = vi.fn();
    render(<SubmitButton disabled onClick={onClick} />);
    const btn = screen.getByRole("button", { name: "Submit" });
    expect(btn).toBeDisabled();
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("marks itself ready only when told the request is complete", () => {
    const { rerender } = render(<SubmitButton onClick={vi.fn()} />);
    const btn = screen.getByRole("button", { name: "Submit" });
    expect(btn).not.toHaveAttribute("data-aia-ready");
    rerender(<SubmitButton ready onClick={vi.fn()} />);
    expect(btn).toHaveAttribute("data-aia-ready", "");
  });
});
