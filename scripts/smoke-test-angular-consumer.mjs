#!/usr/bin/env node
// Angular 15 consumer smoke test.
//
// Scaffolds a throwaway Angular 15 app in a temp directory, installs the
// packed vanilla + angular tarballs (using npm so we don't pollute the
// workspace's pnpm graph), drops in a minimal AppComponent that imports
// `AIAutocompleteComponent`, then runs `ng build` and asserts it succeeded.
//
// v0.1 only checks Angular 15 — the minimum supported consumer version.
// Matrix expansion (16/17/18/19) is queued for v0.2 once we have a stable
// baseline and time to maintain per-version fixtures.
//
// Notes:
//   - We use `npm install` inside the fixture so the consumer's node_modules
//     resolves against npm semantics, not pnpm's. This is what real
//     downstream consumers do.
//   - The fixture sits in `os.tmpdir()` so it never leaks into git or
//     IDE indexes.

import { execFileSync, execSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");

const PASS = "\x1b[32m✓\x1b[0m";
const FAIL = "\x1b[31m✗\x1b[0m";

function packPackage(pkgName, destDir) {
  // pnpm pack into a known destination. Returns the absolute tarball path.
  // execFileSync (array args, no shell) so a destDir with spaces — e.g. an
  // os.tmpdir() under a macOS home dir that contains a space — can't break
  // the command or open a shell-injection vector.
  const stdout = execFileSync(
    "pnpm",
    ["--filter", pkgName, "pack", "--pack-destination", destDir],
    { cwd: REPO_ROOT, encoding: "utf8" },
  );
  // pnpm prints the tarball name (sometimes an absolute path), but the exact
  // format isn't a stable contract. Take the last whitespace-delimited `.tgz`
  // token, strip any directory with path.basename, resolve against the known
  // destination, and confirm the file exists — so a format change fails loudly
  // instead of silently resolving the wrong file.
  const tgzTokens = stdout.split(/\s+/).filter((t) => t.endsWith(".tgz"));
  const last = tgzTokens.at(-1);
  if (!last) throw new Error(`pnpm pack did not print a tarball name for ${pkgName}:\n${stdout}`);
  const tarballPath = path.resolve(destDir, path.basename(last));
  if (!fs.existsSync(tarballPath)) {
    throw new Error(`pnpm pack reported "${last}" but ${tarballPath} does not exist`);
  }
  return tarballPath;
}

console.log("== Angular 15 consumer smoke test ==");

// Step 1: build both packages so dist/ is fresh, then pack into the temp dir.
// Skip the build when the caller already built (the combined `pnpm
// smoke:angular` script builds once and sets SMOKE_SKIP_BUILD). Running this
// script standalone still builds.
if (process.env.SMOKE_SKIP_BUILD) {
  console.log("\nSkipping build (SMOKE_SKIP_BUILD set) — using existing dist/.");
} else {
  console.log("\nBuilding packages…");
  execSync("pnpm --filter @magicx-eng/ai-autocomplete-vanilla build", {
    cwd: REPO_ROOT,
    stdio: "inherit",
  });
  execSync("pnpm --filter @magicx-eng/ai-autocomplete-angular build", {
    cwd: REPO_ROOT,
    stdio: "inherit",
  });
}

const fixture = fs.mkdtempSync(path.join(os.tmpdir(), "smoke-ng15-"));
console.log(`\nFixture root: ${fixture}`);
const vanillaTarball = packPackage("@magicx-eng/ai-autocomplete-vanilla", fixture);
const angularTarball = packPackage("@magicx-eng/ai-autocomplete-angular", fixture);
console.log(`  ${PASS} packed vanilla → ${path.relative(fixture, vanillaTarball)}`);
console.log(`  ${PASS} packed angular → ${path.relative(fixture, angularTarball)}`);

// Step 2: scaffold a minimal Angular 15 consumer app.
console.log("\nScaffolding consumer app…");

fs.writeFileSync(
  path.join(fixture, "package.json"),
  JSON.stringify(
    {
      name: "ng15-consumer-smoke",
      version: "0.0.0",
      private: true,
      scripts: {
        build: "ng build",
      },
      dependencies: {
        "@angular/common": "~15.2.10",
        "@angular/compiler": "~15.2.10",
        "@angular/core": "~15.2.10",
        "@angular/forms": "~15.2.10",
        "@angular/platform-browser": "~15.2.10",
        "@angular/platform-browser-dynamic": "~15.2.10",
        rxjs: "^7.8.1",
        tslib: "^2.3.0",
        "zone.js": "~0.12.0",
        "@magicx-eng/ai-autocomplete-vanilla": `file:${path.basename(vanillaTarball)}`,
        "@magicx-eng/ai-autocomplete-angular": `file:${path.basename(angularTarball)}`,
      },
      devDependencies: {
        "@angular-devkit/build-angular": "~15.2.11",
        "@angular/cli": "~15.2.11",
        "@angular/compiler-cli": "~15.2.10",
        typescript: "~4.9.5",
      },
    },
    null,
    2,
  ),
);

fs.writeFileSync(
  path.join(fixture, "angular.json"),
  JSON.stringify(
    {
      $schema: "./node_modules/@angular/cli/lib/config/schema.json",
      version: 1,
      projects: {
        consumer: {
          projectType: "application",
          root: "",
          sourceRoot: "src",
          architect: {
            build: {
              builder: "@angular-devkit/build-angular:browser",
              options: {
                outputPath: "dist",
                index: "src/index.html",
                main: "src/main.ts",
                polyfills: ["zone.js"],
                tsConfig: "tsconfig.json",
                assets: [],
                styles: [],
                scripts: [],
              },
              configurations: {
                production: {
                  outputHashing: "all",
                  optimization: true,
                  sourceMap: false,
                  extractLicenses: true,
                  buildOptimizer: true,
                },
              },
              defaultConfiguration: "production",
            },
          },
        },
      },
      cli: { analytics: false },
    },
    null,
    2,
  ),
);

fs.writeFileSync(
  path.join(fixture, "tsconfig.json"),
  JSON.stringify(
    {
      compilerOptions: {
        baseUrl: "./",
        outDir: "./out-tsc",
        forceConsistentCasingInFileNames: true,
        strict: true,
        experimentalDecorators: true,
        moduleResolution: "node",
        importHelpers: true,
        target: "ES2022",
        module: "ES2022",
        useDefineForClassFields: false,
        lib: ["ES2022", "DOM", "DOM.Iterable"],
        skipLibCheck: true,
        types: [],
      },
      angularCompilerOptions: {
        strictTemplates: true,
      },
      files: ["src/main.ts"],
      include: ["src/**/*.ts"],
    },
    null,
    2,
  ),
);

// Angular 15-era browserslist DB pre-dates current Edge versions — explicit
// older targets keep babel/postcss from blowing up on "Unknown version of edge".
fs.writeFileSync(
  path.join(fixture, ".browserslistrc"),
  "last 2 Chrome versions\nlast 2 Firefox versions\nlast 2 Safari versions\n",
);

fs.mkdirSync(path.join(fixture, "src"));
fs.writeFileSync(
  path.join(fixture, "src", "index.html"),
  "<!doctype html><html><head><title>smoke</title></head><body><app-root></app-root></body></html>",
);
fs.writeFileSync(
  path.join(fixture, "src", "main.ts"),
  `import { bootstrapApplication } from "@angular/platform-browser";
import { AppComponent } from "./app/app.component";

bootstrapApplication(AppComponent).catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
});
`,
);
fs.mkdirSync(path.join(fixture, "src", "app"));
fs.writeFileSync(
  path.join(fixture, "src", "app", "app.component.ts"),
  `import { Component } from "@angular/core";
import {
  AIAutocompleteComponent,
  AIAutocompleteController,
  AIAutocompleteDropdownComponent,
  AIAutocompleteInputDirective,
  type AutocompleteResult,
} from "@magicx-eng/ai-autocomplete-angular";

// Reference everything the package exports so unused-import optimization
// can't accidentally strip the imports before the compiler sees them.
@Component({
  selector: "app-root",
  standalone: true,
  imports: [
    AIAutocompleteComponent,
    AIAutocompleteDropdownComponent,
    AIAutocompleteInputDirective,
  ],
  template: \`
    <ai-autocomplete
      [apiConfig]="apiConfig"
      (submitted)="onSubmit($event)"
    ></ai-autocomplete>
  \`,
})
export class AppComponent {
  apiConfig = { apiKey: "x", endpoint: "/api/suggest" };
  controllerType: typeof AIAutocompleteController = AIAutocompleteController;
  onSubmit(_result: AutocompleteResult): void {}
}
`,
);

console.log(`  ${PASS} fixture scaffolded`);

// Step 3: install + build. Both get a timeout so a hung npm-registry request
// or a wedged build fails the job in minutes instead of freezing until the
// runner's multi-hour limit. On timeout, spawnSync sets `.error` (ETIMEDOUT)
// and leaves `.status` null, which the `!== 0` check below already treats as
// failure — we just surface the error for clarity.
console.log("\nInstalling deps (npm — slow on first run)…");
const installResult = spawnSync("npm", ["install", "--no-audit", "--no-fund", "--loglevel=warn"], {
  cwd: fixture,
  stdio: "inherit",
  timeout: 120_000,
});
if (installResult.status !== 0) {
  console.log(
    `\n${FAIL} npm install failed${installResult.error ? ` (${installResult.error.message})` : ""}`,
  );
  process.exit(1);
}
console.log(`  ${PASS} npm install OK`);

console.log("\nRunning ng build…");
const buildResult = spawnSync("npx", ["ng", "build"], {
  cwd: fixture,
  stdio: "inherit",
  timeout: 300_000,
});
if (buildResult.status !== 0) {
  console.log(
    `\n${FAIL} ng build failed in the consumer app${buildResult.error ? ` (${buildResult.error.message})` : ""}`,
  );
  console.log(`    Fixture left at ${fixture} for inspection`);
  process.exit(1);
}

console.log(`  ${PASS} ng build OK — consumer compiles cleanly`);

// Cleanup: the fixture lives in /tmp and the OS will reap it.  Leave it
// alone on failure so the developer can poke around.
console.log(`\n\x1b[32m✔ Angular 15 consumer smoke passed\x1b[0m`);
console.log(`  fixture: ${fixture}`);
process.exit(0);
