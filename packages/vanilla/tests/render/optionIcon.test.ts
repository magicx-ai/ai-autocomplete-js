import { describe, expect, it } from "vitest";
import { optionLabel, sanitizeOptionIconSvg } from "../../src/render/optionIcon";

const APPLE =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1"><path d="M12 6.528V3a1 1 0 0 1 1-1h0" /></svg>';

function parse(html: string): SVGSVGElement {
  const host = document.createElement("div");
  host.innerHTML = html;
  const svg = host.firstElementChild;
  if (!(svg instanceof SVGSVGElement)) throw new Error("no <svg> root");
  return svg;
}

describe("sanitizeOptionIconSvg", () => {
  it("keeps a plain stroke icon intact and marks it decorative", () => {
    const html = sanitizeOptionIconSvg(APPLE);
    expect(html).not.toBeNull();
    const svg = parse(html ?? "");
    expect(svg.getAttribute("viewBox")).toBe("0 0 24 24");
    expect(svg.getAttribute("stroke")).toBe("currentColor");
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.getAttribute("focusable")).toBe("false");
    expect(svg.querySelector("path")?.getAttribute("d")).toBe("M12 6.528V3a1 1 0 0 1 1-1h0");
  });

  it("drops elements outside the drawing allowlist, at any depth", () => {
    const html = sanitizeOptionIconSvg(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><g><foreignObject><div>x</div></foreignObject><circle r="1"/><use href="#a"/><image href="x.png"/></g><text>hi</text></svg>',
    );
    const svg = parse(html ?? "");
    expect(svg.querySelector("script, foreignObject, use, image, text")).toBeNull();
    expect(svg.querySelector("g > circle")).not.toBeNull();
    expect(html).not.toContain("alert");
  });

  it("strips event handlers, references and inline style but keeps drawing attributes", () => {
    const html = sanitizeOptionIconSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" onload="alert(1)" style="background:url(x)" xml:base="https://evil.example/"><path d="M0 0" onclick="alert(2)" xlink:href="#p" stroke-width="2"/></svg>',
    );
    expect(html).not.toContain("onload");
    expect(html).not.toContain("onclick");
    expect(html).not.toContain("href");
    expect(html).not.toContain("url(");
    expect(html).not.toContain("background");
    expect(html).not.toContain("xml:base");
    const svg = parse(html ?? "");
    // The root carried no paint of its own, so it gets no style back.
    expect(svg.hasAttribute("style")).toBe(false);
    const path = svg.querySelector("path");
    expect(path?.getAttribute("d")).toBe("M0 0");
    expect(path?.getAttribute("stroke-width")).toBe("2");
  });

  it("copies an element's paint attributes onto its own style, where no page selector outranks them", () => {
    const svg = parse(sanitizeOptionIconSvg(APPLE) ?? "");
    // A page's `svg { fill: currentColor }` beats the attribute (specificity
    // zero) but not the inline declaration.
    expect(svg.getAttribute("style")).toBe("fill: none; stroke: currentColor; stroke-width: 1");
    expect(svg.getAttribute("fill")).toBe("none");
    const path = parse(
      sanitizeOptionIconSvg(
        '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0" fill="rgb(1, 2, 3)" stroke="#0af" stroke-linecap="round" fill-rule="evenodd" opacity="0.5" /></svg>',
      ) ?? "",
    ).querySelector("path");
    expect(path?.getAttribute("style")).toBe(
      "fill: rgb(1, 2, 3); stroke: #0af; stroke-linecap: round; fill-rule: evenodd; opacity: 0.5",
    );
  });

  it("copies only plain paints — never a url(), nor a value that could smuggle a declaration", () => {
    const path = parse(
      sanitizeOptionIconSvg(
        '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0" fill="url(#local)" stroke="red; background: url(x)" stroke-width="2" /></svg>',
      ) ?? "",
    ).querySelector("path");
    // The local url() stays as an attribute (the drawing may need it) but is
    // not restated inline; the smuggled declaration is dropped from style too.
    expect(path?.getAttribute("fill")).toBe("url(#local)");
    expect(path?.getAttribute("style")).toBe("stroke-width: 2");
  });

  it("drops id and name so an icon can never shadow a page element", () => {
    const html = sanitizeOptionIconSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" id="lb-option-0"><g id="lb-option-1" name="x"><path d="M0 0" id="p" /></g></svg>',
    );
    expect(html).not.toContain("id=");
    expect(html).not.toContain("name=");
    expect(
      parse(html ?? "")
        .querySelector("path")
        ?.getAttribute("d"),
    ).toBe("M0 0");
  });

  it("drops presentation attributes whose url() leaves the document", () => {
    const html = sanitizeOptionIconSvg(
      '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0" fill="url(https://evil.example/beacon.svg#p)" stroke="url( \'//evil.example/x\' )" clip-path="url(#local)" /></svg>',
    );
    const path = parse(html ?? "").querySelector("path");
    expect(path?.hasAttribute("fill")).toBe(false);
    expect(path?.hasAttribute("stroke")).toBe(false);
    expect(path?.getAttribute("clip-path")).toBe("url(#local)");
    expect(path?.getAttribute("d")).toBe("M0 0");
  });

  it("drops text and comment nodes, so the output carries no characters", () => {
    const html = sanitizeOptionIconSvg(
      '<svg xmlns="http://www.w3.org/2000/svg">\n  <!-- c -->\n  <path d="M0 0" />\n  <g>\n    <circle r="1" />\n  </g>\n</svg>',
    );
    expect(html).not.toMatch(/>\s+</);
    expect(html).not.toContain("<!--");
    expect(parse(html ?? "").textContent).toBe("");
  });

  it("rejects markup that is not an svg document", () => {
    expect(sanitizeOptionIconSvg("<div>not an icon</div>")).toBeNull();
    expect(sanitizeOptionIconSvg("<svg><path d='M0 0'")).toBeNull();
    expect(sanitizeOptionIconSvg("")).toBeNull();
    expect(sanitizeOptionIconSvg("apple")).toBeNull();
  });
});

describe("optionLabel", () => {
  it("is the option's text alone, never the icon's name", () => {
    expect(optionLabel({ text: "apple" })).toBe("apple");
    expect(optionLabel({ text: "apple", icon: "apple", icon_svg: APPLE })).toBe("apple");
    expect(optionLabel({ text: "apple", icon: "apple", icon_svg: "<div>nope</div>" })).toBe(
      "apple",
    );
  });

  it("does not fall back to the icon's name when there is no markup", () => {
    expect(optionLabel({ text: "pizza", icon: "pizza" })).toBe("pizza");
    expect(optionLabel({ text: "pizza", icon: "🍕" })).toBe("pizza");
  });
});
