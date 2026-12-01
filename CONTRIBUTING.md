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

## Pull requests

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
