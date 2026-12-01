import "@testing-library/jest-dom/vitest";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Cluster } from "../../src/layout/Cluster";

describe("<Cluster>", () => {
  it("applies the aia-cluster class with default attributes", () => {
    const { container } = render(
      <Cluster>
        <div />
      </Cluster>,
    );
    const el = container.firstChild as HTMLElement;
    expect(el).toHaveClass("aia-cluster");
    expect(el).toHaveAttribute("data-align", "center");
    expect(el).toHaveAttribute("data-justify", "start");
    expect(el).not.toHaveAttribute("data-nowrap");
  });

  it("honors align and justify props", () => {
    const { container } = render(
      <Cluster align="end" justify="between">
        <div />
      </Cluster>,
    );
    expect(container.firstChild).toHaveAttribute("data-align", "end");
    expect(container.firstChild).toHaveAttribute("data-justify", "between");
  });

  it("marks single-row layouts via data-nowrap", () => {
    const { container } = render(
      <Cluster noWrap>
        <div />
      </Cluster>,
    );
    expect(container.firstChild).toHaveAttribute("data-nowrap");
  });

  it("forwards gap as the --aia-cluster-gap custom property", () => {
    const { container } = render(
      <Cluster gap="12px">
        <div />
      </Cluster>,
    );
    const el = container.firstChild as HTMLElement;
    expect(el.style.getPropertyValue("--aia-cluster-gap")).toBe("12px");
  });

  it("renders an inline-level <span> with data-inline when inline is set", () => {
    const { container } = render(
      <Cluster inline>
        <span />
      </Cluster>,
    );
    const el = container.firstChild as HTMLElement;
    expect(el.tagName).toBe("SPAN");
    expect(el).toHaveAttribute("data-inline");
  });

  it("forwards arbitrary data attributes onto the root element", () => {
    const { container } = render(
      <Cluster data-aia-pillbar="">
        <div />
      </Cluster>,
    );
    expect(container.firstChild).toHaveAttribute("data-aia-pillbar");
  });
});
