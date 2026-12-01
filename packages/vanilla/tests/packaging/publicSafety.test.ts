import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/**
 * `scripts/check-public-safety.mjs` keeps private names out of the public
 * repository. It runs here against a throwaway git repository, so its rules
 * are pinned without involving this repository's own files or its denylist.
 *
 * The terms below are made up. A ticket reference is assembled at runtime so
 * this file never contains one, which the check would flag in this repository.
 */
const SCRIPT = path.resolve(__dirname, "../../../../scripts/check-public-safety.mjs");
const TICKET = ["AIA", "123"].join("-");

let repo: string;

function git(...args: string[]) {
  execFileSync("git", args, { cwd: repo, stdio: "ignore" });
}

function commitFile(name: string, text: string, message = "add file") {
  fs.writeFileSync(path.join(repo, name), text);
  git("add", name);
  git("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", message);
}

function check(env: Record<string, string> = {}, args: string[] = []) {
  const result = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: repo,
    encoding: "utf8",
    // Only what the test sets: a denylist in the developer's own environment
    // must not leak in.
    env: { PATH: process.env.PATH ?? "", ...env },
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

beforeEach(() => {
  repo = fs.mkdtempSync(path.join(os.tmpdir(), "public-safety-"));
  git("init", "-q");
  commitFile("README.md", "A public readme.\n");
});

afterEach(() => {
  fs.rmSync(repo, { recursive: true, force: true });
});

describe("check-public-safety", () => {
  it("passes when no tracked line names a term", () => {
    const { status, output } = check({ PUBLIC_SAFETY_DENYLIST: "zorblax" });
    expect(status).toBe(0);
    expect(output).toContain("clean (1 term(s) checked)");
  });

  it("fails on a term in a tracked file and names the line, never the term", () => {
    commitFile("notes.md", "first line\nbuilt for Zorblax Corp\n");
    const { status, output } = check({ PUBLIC_SAFETY_DENYLIST: "# a comment\nqwertyx\nzorblax" });
    expect(status).toBe(1);
    expect(output).toContain("notes.md:2: term #2");
    expect(output.toLowerCase()).not.toContain("zorblax");
  });

  it("matches a term written with spaces or punctuation", () => {
    commitFile("notes.md", "Thanks to Zorb-Lax Industries\n");
    expect(check({ PUBLIC_SAFETY_DENYLIST: "zorblax" }).status).toBe(1);
  });

  it("skips a line that carries the allow marker", () => {
    commitFile("notes.md", "zorblax is also a word here  // public-safety: allow\n");
    expect(check({ PUBLIC_SAFETY_DENYLIST: "zorblax" }).status).toBe(0);
  });

  it("reads terms from a gitignored .public-safety-denylist file", () => {
    commitFile("notes.md", "zorblax\n");
    fs.writeFileSync(path.join(repo, ".public-safety-denylist"), "zorblax\n");
    expect(check().status).toBe(1);
  });

  it("flags ticket references even with no denylist", () => {
    commitFile("notes.md", `see ${TICKET}\n`);
    const { status, output } = check();
    expect(status).toBe(1);
    expect(output).toContain("notes.md:1: ticket reference");
  });

  it("skips with a notice when no denylist is set, unless one is required", () => {
    expect(check().status).toBe(0);
    const required = check({ PUBLIC_SAFETY_REQUIRED: "1" });
    expect(required.status).toBe(1);
    expect(required.output).toContain("PUBLIC_SAFETY_REQUIRED is set");
  });

  it("checks commit messages in a range", () => {
    commitFile("other.md", "fine\n", "Ship the Zorblax integration");
    const { status, output } = check({ PUBLIC_SAFETY_DENYLIST: "zorblax" }, [
      "--commits",
      "HEAD~1..HEAD",
    ]);
    expect(status).toBe(1);
    expect(output).toMatch(/commit [0-9a-f]{10}:1: term #1/);
  });

  it("checks text handed over in an environment variable", () => {
    const { status, output } = check(
      { PUBLIC_SAFETY_DENYLIST: "zorblax", PR_BODY: "Title\n\nFor zorblax." },
      ["--env-text", "PR_BODY"],
    );
    expect(status).toBe(1);
    expect(output).toContain("$PR_BODY:3: term #1");
  });
});
