# Contributing

Thanks for helping improve the Intent-1 JavaScript SDKs. This repository holds
three npm packages — `@magicx-eng/ai-autocomplete-vanilla`, `-react` and
`-angular` — and three playground apps that exercise them.

## Setup

You need Node.js 24 (the version in `.nvmrc`) and pnpm 10 (the version in
`package.json`'s `packageManager`; `corepack enable` installs it for you).

```bash
pnpm install
pnpm -r build     # the playgrounds and the framework packages read each package's built dist/
pnpm -r test
pnpm typecheck
pnpm lint
```

## Trying a change by hand

The playgrounds consume the packages the way an app does, through their built
output, so rebuild after editing package source (`pnpm dev` and friends do it
for you before starting).

You don't need an API key to see the widget work. The playgrounds can answer
from built-in mock responses:

- React: `pnpm dev`, then open `http://localhost:5173/?mock=1`
- Vanilla: `pnpm dev:vanilla`, then open `http://localhost:5174/?mock=date` (a
  date question) or `?mock=multi` (a multiple-choice question)

To talk to the hosted API instead, copy the playground's `.env.example` to
`.env`, set `MAGICX_AI_AUTOCOMPLETE_API_KEY` to a public key (`pk_…`),
`MAGICX_API_ENDPOINT` to `https://api.ai-autocomplete.com/api/suggest`, and
`MAGICX_AUTH_SCHEME` to `Bearer`.

## Workspace scripts

All commands run from the repository root.

| Command | Description |
|---|---|
| `pnpm dev` | React playground (port 5173) |
| `pnpm dev:vanilla` | Vanilla playground (port 5174) |
| `pnpm dev:angular` | Angular playground (port 5175) |
| `pnpm -r build` | Build all packages and playgrounds in dependency order |
| `pnpm --filter <pkg> build` | Build one package (e.g. `--filter @magicx-eng/ai-autocomplete-vanilla`) |
| `pnpm -r test` | Run every package's test suite |
| `pnpm test:watch` | Vitest watch mode (React package) |
| `pnpm typecheck` | `tsc --noEmit` per package |
| `pnpm lint` / `pnpm lint:fix` | Biome check / auto-fix |
| `pnpm changeset` | Record a version bump for the next release |

## Layout

```
packages/
  vanilla/            @magicx-eng/ai-autocomplete-vanilla — the core
  react/              @magicx-eng/ai-autocomplete-react
  angular/            @magicx-eng/ai-autocomplete-angular (pins TypeScript 4.9)
apps/
  playground-react/   Vite dev app
  playground-vanilla/ Vite dev app
  playground-angular/ Angular CLI dev app
.changeset/           pending version bumps
```

The vanilla core is a three-layer composition (state, logic, render). The React
and Angular packages run it in headless mode and add each framework's idioms.
[CLAUDE.md](CLAUDE.md) has the full architecture, domain concepts and
conventions; [packages/angular/CONTRIBUTING.md](packages/angular/CONTRIBUTING.md)
explains the Angular package's TypeScript pin.

## Releases

Versioning and publishing run through [Changesets](https://github.com/changesets/changesets).
A pull request that changes a published package includes a changeset
(`pnpm changeset`). After it merges, the release workflow opens or updates a
"chore: version packages" pull request; merging that one publishes the bumped
packages to npm, with provenance. See [.changeset/README.md](.changeset/README.md).

## Pull requests

- Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).
- Keep each pull request to one change, and add a test for every bug you fix.
- If the change affects a published package, run `pnpm changeset` and commit
  the file it writes. It records the version bump and the changelog line.
- `CLAUDE.md` describes the architecture and conventions in depth, and
  `lessons.md` records mistakes worth not repeating. Both are worth a read
  before a larger change.
- Some stylesheets exist in one copy per package on purpose; change every copy
  in the same pull request (`CLAUDE.md`, "Duplicated stylesheets", explains why
  and how the parity tests check it).

## Reporting a security issue

Please don't open a public issue. See [SECURITY.md](./SECURITY.md).

## License

By contributing, you agree that your contributions are licensed under the
[MIT License](./LICENSE).
