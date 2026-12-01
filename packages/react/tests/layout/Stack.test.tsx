import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Stack } from "../../src/layout/Stack";

describe("<Stack>", () => {
  it("applies the aia-stack class", () => {
    const { container } = render(
      <Stack>
        <div />
      </Stack>,
    );
    expect(container.firstChild).toHaveClass("aia-stack");
  });

  it("defaults to align=stretch", () => {
    const { container } = render(
      <Stack>
        <div />
      </Stack>,
    );
    expect(container.firstChild).toHaveAttribute("data-align", "stretch");
  });

  it("honors align prop", () => {
    const { container } = render(
      <Stack align="center">
        <div />
      </Stack>,
    );
    expect(container.firstChild).toHaveAttribute("data-align", "center");
  });

  it("forwards space as the --aia-stack-space custom property", () => {
    const { container } = render(
      <Stack space="2rem">
        <div />
      </Stack>,
    );
    const el = container.firstChild as HTMLElement;
    expect(el.style.getPropertyValue("--aia-stack-space")).toBe("2rem");
  });

  it("composes a consumer className with the primitive class", () => {
    const { container } = render(
      <Stack className="custom">
        <div />
      </Stack>,
    );
    expect(container.firstChild).toHaveClass("aia-stack");
    expect(container.firstChild).toHaveClass("custom");
  });

  it("renders children", () => {
    render(
      <Stack>
        <span>first</span>
        <span>second</span>
      </Stack>,
    );
    expect(screen.getByText("first")).toBeInTheDocument();
    expect(screen.getByText("second")).toBeInTheDocument();
  });
});
