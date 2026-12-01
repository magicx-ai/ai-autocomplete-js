import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DropdownFooter } from "../../src/components/DropdownFooter";

describe("<DropdownFooter>", () => {
  it("renders the keyboard hint and the Intent-1 branding", () => {
    const { container } = render(<DropdownFooter isInputEmpty />);
    expect(container.querySelector("[data-aia-footer]")).toBeInTheDocument();
    expect(screen.getByText("tab")).toBeInTheDocument();
    expect(screen.getByText("to select")).toBeInTheDocument();
    expect(screen.getByText("Powered by Intent-1")).toBeInTheDocument();
  });

  it("renders the tab hint inside a <kbd> element", () => {
    render(<DropdownFooter isInputEmpty />);
    expect(screen.getByText("tab").tagName).toBe("KBD");
  });

  it('shows "→ to skip" once text is typed', () => {
    // "tab to select" only shows for an empty input, so a non-empty input reads
    // "→ to skip".
    render(<DropdownFooter isInputEmpty={false} />);
    expect(screen.getByText("→")).toBeInTheDocument();
    expect(screen.getByText("to skip")).toBeInTheDocument();
    expect(screen.queryByText("tab")).not.toBeInTheDocument();
    expect(screen.queryByText("to select")).not.toBeInTheDocument();
    expect(screen.getByText("→").tagName).toBe("KBD");
  });

  it('shows "tab to select" when the input is empty', () => {
    render(<DropdownFooter isInputEmpty />);
    expect(screen.getByText("tab")).toBeInTheDocument();
    expect(screen.getByText("to select")).toBeInTheDocument();
    expect(screen.queryByText("→")).not.toBeInTheDocument();
    expect(screen.queryByText("to skip")).not.toBeInTheDocument();
    expect(screen.getByText("tab").tagName).toBe("KBD");
  });

  it('shows "enter to proceed" when an option is highlighted (takes priority)', () => {
    render(<DropdownFooter isOptionHighlighted />);
    expect(screen.getByText("enter")).toBeInTheDocument();
    expect(screen.getByText("to proceed")).toBeInTheDocument();
    expect(screen.queryByText("→")).not.toBeInTheDocument();
    expect(screen.queryByText("to skip")).not.toBeInTheDocument();
    expect(screen.getByText("enter").tagName).toBe("KBD");
  });

  it("links the branding to the Intent-1 site in a new tab", () => {
    render(<DropdownFooter />);
    const link = screen.getByRole("link", { name: "Powered by Intent-1" });
    expect(link).toHaveAttribute(
      "href",
      `https://magicx.ai/intent-1?utm_source=${window.location.hostname}`,
    );
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });
});
