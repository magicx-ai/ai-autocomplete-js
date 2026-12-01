import "@testing-library/jest-dom/vitest";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Grid } from "../../src/layout/Grid";

describe("<Grid>", () => {
  it("applies the aia-grid class and a default --aia-grid-min", () => {
    const { container } = render(
      <Grid>
        <div />
      </Grid>,
    );
    const el = container.firstChild as HTMLElement;
    expect(el).toHaveClass("aia-grid");
    expect(el.style.getPropertyValue("--aia-grid-min")).toBe("16rem");
  });

  it("forwards min as the --aia-grid-min custom property", () => {
    const { container } = render(
      <Grid min="200px">
        <div />
      </Grid>,
    );
    expect((container.firstChild as HTMLElement).style.getPropertyValue("--aia-grid-min")).toBe(
      "200px",
    );
  });

  it("forwards gap as the --aia-grid-gap custom property", () => {
    const { container } = render(
      <Grid gap="8px">
        <div />
      </Grid>,
    );
    expect((container.firstChild as HTMLElement).style.getPropertyValue("--aia-grid-gap")).toBe(
      "8px",
    );
  });

  it("omits --aia-grid-gap when not specified", () => {
    const { container } = render(
      <Grid>
        <div />
      </Grid>,
    );
    expect((container.firstChild as HTMLElement).style.getPropertyValue("--aia-grid-gap")).toBe("");
  });

  it("forwards max as the --aia-grid-max custom property", () => {
    const { container } = render(
      <Grid min="250px" max="250px">
        <div />
      </Grid>,
    );
    const el = container.firstChild as HTMLElement;
    expect(el.style.getPropertyValue("--aia-grid-max")).toBe("250px");
  });

  it("marks the scroll variant via data-scroll and forwards maxHeight", () => {
    const { container } = render(
      <Grid scroll maxHeight="320px">
        <div />
      </Grid>,
    );
    const el = container.firstChild as HTMLElement;
    expect(el).toHaveAttribute("data-scroll");
    expect(el.style.getPropertyValue("--aia-grid-max-height")).toBe("320px");
  });

  // Regression: the dropdown reuses one grid across suggestions, so a list the
  // user had scrolled kept its offset when the next parameter's options
  // arrived. A changed scrollResetKey sends it back to the top.
  it("scrolls the grid back to the top when scrollResetKey changes", () => {
    const { container, rerender } = render(
      <Grid scroll scrollResetKey="group-a">
        <div />
      </Grid>,
    );
    const grid = container.querySelector(".aia-grid") as HTMLElement;
    grid.scrollTop = 44;

    rerender(
      <Grid scroll scrollResetKey="group-a">
        <div />
      </Grid>,
    );
    expect(grid.scrollTop).toBe(44);

    rerender(
      <Grid scroll scrollResetKey="group-b">
        <div />
      </Grid>,
    );
    expect(grid.scrollTop).toBe(0);
  });

  it("renders the grid as a single element, children projected inside", () => {
    const { container } = render(
      <Grid scroll>
        <div data-testid="child" />
      </Grid>,
    );
    const el = container.firstChild as HTMLElement;
    expect(el).toHaveClass("aia-grid");
    expect(el).toHaveAttribute("data-scroll");
    expect(el.querySelector("[data-testid='child']")).toBeInTheDocument();
  });

  it("puts className and forwarded props on the grid root", () => {
    const { container } = render(
      <Grid className="custom" id="my-grid" data-foo="bar">
        <div />
      </Grid>,
    );
    const el = container.firstChild as HTMLElement;
    expect(el).toHaveClass("aia-grid");
    expect(el).toHaveClass("custom");
    expect(el).toHaveAttribute("id", "my-grid");
    expect(el).toHaveAttribute("data-foo", "bar");
  });
});
