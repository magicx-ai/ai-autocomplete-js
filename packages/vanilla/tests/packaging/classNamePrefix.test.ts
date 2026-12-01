import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Every class name the SDK emits is namespaced, so a consumer's own
 * `.container`, `.pill` or `.dropdown` rule can never reach into the widget
 * and the widget's rules can never leak out. Three families:
 *
 * - `magicx-aia-*` (and the bare `magicx-aia` root) — vanilla's BEM classes,
 *   reused as-is by the Angular components (`ViewEncapsulation.None`).
 * - `aia-*` — the layout primitives and Angular's own component classes.
 * - React's CSS modules — local names like `.pill` in the source, scoped at
 *   build time through `cssModuleNaming.ts` to `aia-<local>-<hash>`.
 *
 * This reads the *source* of all three packages (CI tests before it builds, so
 * a `dist/`-reading check would pass against a stale bundle): every class
 * selector in every stylesheet, every class literal in a template or a DOM
 * builder, and the scoping pattern the React build applies. The per-package
 * `classNamePrefix` specs walk the rendered DOM for the same guarantee at
 * runtime; this one also covers a class that no test happens to render.
 *
 * It lives in vanilla's suite because Angular's test tsconfig has no Node
 * types, the same reason the stylesheet parity tests do.
 */
const ROOT = path.resolve(__dirname, "../../../..");

/** The bare root class, or anything under one of the two prefixes. */
const NAMESPACED = /^(?:magicx-aia(?:-|$)|aia-)/;

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === "dist") continue;
      walk(full, out);
    } else {
      out.push(full);
    }
  }
  return out;
}

const SOURCE_DIRS = ["packages/vanilla/src", "packages/react/src", "packages/angular/src"].map(
  (d) => path.join(ROOT, d),
);
const FILES = SOURCE_DIRS.flatMap((d) => walk(d));
const rel = (file: string) => path.relative(ROOT, file);

/**
 * Class names a stylesheet's selectors reference. Strings are blanked first so
 * an attribute value or a data: URL can't contribute, then only the prelude of
 * each block (the text before its `{`) is read — a declaration's `1.5em`
 * never starts with a letter, but blanking keeps `url(...)` payloads out too.
 */
function classSelectorsIn(css: string): string[] {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/"[^"]*"|'[^']*'/g, '""');
  const out: string[] = [];
  const prelude = /(?:^|[{};])([^{};]*)\{/g;
  let block = prelude.exec(stripped);
  while (block !== null) {
    for (const m of block[1].matchAll(/\.(-?[A-Za-z_][\w-]*)/g)) out.push(m[1]);
    block = prelude.exec(stripped);
  }
  return out;
}

/**
 * Class literals a template or DOM builder writes: `class="…"` in an Angular
 * template, `className="…"` in JSX, `el.className = "…"`, `classList.add("…")`,
 * an Angular `[class.x]` binding, and the head of a template literal. Only
 * whole tokens that could be a class name are kept — a `${…}` fragment or a
 * ternary's `?` is not one.
 */
function classLiteralsIn(source: string): string[] {
  const out: string[] = [];
  const attr = /(?:\bclassName|\bclass)\s*[=:]\s*\{?\s*["'`]([^"'`]*)/g;
  const list = /classList\.(?:add|toggle|remove|replace)\(\s*((?:["'`][^"'`]*["'`]\s*,?\s*)+)/g;
  const binding = /\[class\.([^\]]+)\]/g;
  for (const m of source.matchAll(attr)) out.push(...m[1].split(/\s+/));
  for (const m of source.matchAll(list)) {
    for (const s of m[1].matchAll(/["'`]([^"'`]*)["'`]/g)) out.push(...s[1].split(/\s+/));
  }
  for (const m of source.matchAll(binding)) out.push(m[1]);
  return out.filter((t) => /^-?[A-Za-z_][\w-]*$/.test(t));
}

describe("every class name the SDK emits is namespaced", () => {
  const stylesheets = FILES.filter((f) => f.endsWith(".css"));
  const moduleSheets = stylesheets.filter((f) => f.endsWith(".module.css"));
  const globalSheets = stylesheets.filter((f) => !f.endsWith(".module.css"));

  it("reads a representative set of files", () => {
    // Guard the walk itself: an empty list would pass every check below.
    expect(globalSheets.length).toBeGreaterThanOrEqual(15);
    expect(moduleSheets.length).toBeGreaterThanOrEqual(8);
    expect(FILES.some((f) => f.endsWith(".component.html"))).toBe(true);
    expect(FILES.some((f) => f.endsWith(".tsx"))).toBe(true);
  });

  it.each(
    globalSheets.map((f) => [rel(f), f]),
  )("%s selects only namespaced classes", (_label, file) => {
    const classes = classSelectorsIn(fs.readFileSync(file, "utf8"));
    expect(classes.length).toBeGreaterThan(0);
    expect(classes.filter((c) => !NAMESPACED.test(c))).toEqual([]);
  });

  it.each(
    moduleSheets.map((f) => [rel(f), f]),
  )("%s escapes nothing past the module scope", (_label, file) => {
    // A `:global(.x)` would bypass the build's scoping and ship `.x` as-is.
    const globals = [...fs.readFileSync(file, "utf8").matchAll(/:global\(([^)]*)\)/g)]
      .flatMap((m) => classSelectorsIn(`${m[1]} {`))
      .filter((c) => !NAMESPACED.test(c));
    expect(globals).toEqual([]);
  });

  it("scopes React's CSS-module classes under the aia- prefix, in the build and in tests", () => {
    const naming = fs.readFileSync(path.join(ROOT, "packages/react/cssModuleNaming.ts"), "utf8");
    const pattern = naming.match(/CSS_MODULE_SCOPED_NAME\s*=\s*"([^"]+)"/)?.[1];
    expect(pattern).toBeDefined();
    expect(pattern).toMatch(/^aia-.*\[local\]/);
    // The hash must cover the module path so two modules' `.pill` stay apart.
    expect(pattern).toMatch(/\[hash[^\]]*\]/);

    // Both configs must read that one constant — a literal in either would let
    // the shipped names and the tested names drift apart.
    for (const config of ["packages/react/tsup.config.ts", "packages/react/vitest.config.ts"]) {
      const text = fs.readFileSync(path.join(ROOT, config), "utf8");
      expect(text, config).toMatch(/generateScopedName:\s*CSS_MODULE_SCOPED_NAME/);
    }
  });

  const templates = FILES.filter((f) => /\.(ts|tsx|html)$/.test(f) && !/\.d\.ts$/.test(f));

  it.each(
    templates.map((f) => [rel(f), f]),
  )("%s writes only namespaced class literals", (_label, file) => {
    const literals = classLiteralsIn(fs.readFileSync(file, "utf8"));
    expect(literals.filter((c) => !NAMESPACED.test(c))).toEqual([]);
  });

  it("the literal scan sees the DOM builders it exists for", () => {
    const all = templates.flatMap((f) => classLiteralsIn(fs.readFileSync(f, "utf8")));
    expect(all).toContain("magicx-aia");
    expect(all.some((c) => c.startsWith("magicx-aia-"))).toBe(true);
    expect(all.some((c) => c.startsWith("aia-"))).toBe(true);
    expect(all.length).toBeGreaterThan(50);
  });
});
