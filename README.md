# ai-autocomplete-js

This monorepo contains the JavaScript and TypeScript SDKs for Intent-1, a guided autocomplete experience with pill-based input and dropdown suggestions.

## Packages

| Package | Description | Docs |
|---|---|---|
| [`@magicx-eng/ai-autocomplete-vanilla`](./packages/vanilla) | Framework-agnostic core (TypeScript + DOM). Tier 1, Tier 2, and headless render modes. | [`packages/vanilla/README.md`](./packages/vanilla/README.md) |
| [`@magicx-eng/ai-autocomplete-react`](./packages/react) | Thin React wrapper around the vanilla core's headless mode. | [`packages/react/README.md`](./packages/react/README.md) |
| [`@magicx-eng/ai-autocomplete-angular`](./packages/angular) | Angular SDK (15+) wrapping the vanilla core's headless mode. Tier 1 `<ai-autocomplete>` + Tier 2 controller / dropdown / `[aiaInput]` directive. | [`packages/angular/README.md`](./packages/angular/README.md) |

Both framework packages depend on the vanilla core via `workspace:*`; pnpm rewrites that to the concrete vanilla version at publish time. All three packages share a single TypeScript wire-protocol surface (re-exported from vanilla).

Three non-published playground apps live under `apps/` for manual testing:

- `apps/playground-react/` — Vite dev app consuming the React package
- `apps/playground-vanilla/` — Vite dev app consuming the vanilla package
- `apps/playground-angular/` — Angular CLI dev app consuming the Angular package

## Sibling repos

Parallel native implementations live in their own repos (no shared runtime code; shared protocol/contract only):

- A Swift package for iOS and macOS (published separately).

## Prerequisites

- [Node.js](https://nodejs.org/) 24 (see `.nvmrc`)
- [pnpm](https://pnpm.io/) 10 (see `packageManager` in `package.json`)

## Quickstart

```bash
git clone git@github.com:magicx-ai/ai-autocomplete-js.git
cd ai-autocomplete-js
pnpm install
pnpm dev               # React playground at http://localhost:5173
pnpm dev:vanilla       # Vanilla playground at http://localhost:5174
```

To use either playground against a real server, copy `apps/playground-react/.env.example` (or `apps/playground-vanilla/.env.example`) to `.env` in the same directory and fill in credentials.

## Workspace scripts

All commands run from the repo root.

| Command | Description |
|---|---|
| `pnpm install` | Install workspace deps |
| `pnpm dev` | React playground (port 5173) |
| `pnpm dev:vanilla` | Vanilla playground (port 5174) |
| `pnpm dev:angular` | Angular playground (port 5175) |
| `pnpm -r build` | Build all packages + playgrounds in topo order |
| `pnpm --filter <pkg> build` | Build a single package (e.g. `--filter @magicx-eng/ai-autocomplete-vanilla`) |
| `pnpm -r test` | Run all package test suites (Vitest) |
| `pnpm test:watch` | Vitest watch (React package) |
| `pnpm typecheck` | `tsc --noEmit` per package |
| `pnpm lint` | Biome check (entire repo) |
| `pnpm lint:fix` | Biome auto-fix |
| `pnpm format` | Biome format |
| `pnpm changeset` | Record a version bump for the next release |

## Layout

```
ai-autocomplete-js/
├── packages/
│   ├── vanilla/                # @magicx-eng/ai-autocomplete-vanilla
│   ├── react/                  # @magicx-eng/ai-autocomplete-react
│   └── angular/                # @magicx-eng/ai-autocomplete-angular
├── apps/
│   ├── playground-react/       # Vite dev app
│   ├── playground-vanilla/     # Vite dev app
│   └── playground-angular/     # Angular CLI dev app
├── .changeset/                 # Changesets config + pending changesets
├── .github/workflows/          # CI + Release
├── tsconfig.base.json          # Shared compiler options
├── biome.json                  # Repo-wide lint + format
├── pnpm-workspace.yaml
├── CLAUDE.md                   # In-depth contributor / architecture guide
└── lessons.md                  # Mistakes log — read before starting work
```

## Architecture

The vanilla core is a three-layer composition (state / logic / render); the React and Angular packages are thin shells that consume vanilla in `"headless"` mode and supply each framework's idioms (React hooks + JSX vs. Angular components + RxJS observables). Full architecture, domain concepts, CSS namespace conventions, and coding standards live in [`CLAUDE.md`](./CLAUDE.md). The Angular package additionally pins TypeScript 4.9 (Angular 15's compiler requirement) — see [`packages/angular/CONTRIBUTING.md`](./packages/angular/CONTRIBUTING.md).

## Releases — Changesets

Versioning and publishing run through [Changesets](https://github.com/changesets/changesets). When your PR affects any of the three published packages:

```bash
pnpm changeset
```

The CLI prompts for the affected packages, bump type (patch / minor / major), and a one-line summary. Commit the resulting `.changeset/*.md` file in the same PR. After merging to `main`, `.github/workflows/release.yml` opens (or updates) a **"chore: version packages"** PR; merging that PR publishes the bumped packages to npm.

Full contributor guide: [`.changeset/README.md`](./.changeset/README.md).

The three playground apps are private and ignored by Changesets.

## Contributing

See [`CONTRIBUTING.md`](./CONTRIBUTING.md) for setup, trying a change without an API key, and pull requests. Report security issues privately as described in [`SECURITY.md`](./SECURITY.md).

- Read [`CLAUDE.md`](./CLAUDE.md) for architecture, conventions, and the project structure in detail.
- Read [`lessons.md`](./lessons.md) before starting work. Add an entry when you make a mistake that isn't caught by lint / typecheck / tests.
- Run `pnpm lint`, `pnpm typecheck`, `pnpm -r test` locally before opening a PR.
- Add a changeset (`pnpm changeset`) when your change affects any published package.

## License

[MIT](./LICENSE).
