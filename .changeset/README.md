# Changesets

This repo uses [Changesets](https://github.com/changesets/changesets) to manage versioning and publishing for the three packages it ships:

- `@magicx-eng/ai-autocomplete-vanilla`
- `@magicx-eng/ai-autocomplete-react`
- `@magicx-eng/ai-autocomplete-angular`

The three playground apps (`playground-react`, `playground-vanilla`, `playground-angular`) are private and ignored by Changesets.

## Adding a changeset

When you make a change that affects either published package, run:

```bash
pnpm changeset
```

The CLI will ask:

1. **Which packages changed?** Select any of `@magicx-eng/ai-autocomplete-vanilla`, `@magicx-eng/ai-autocomplete-react`, `@magicx-eng/ai-autocomplete-angular`.
2. **What kind of bump?** `patch` (bugfix), `minor` (feature), or `major` (breaking).
3. **A summary** — one or two sentences for the changelog.

This creates a markdown file in `.changeset/` describing the change. Commit it alongside your code changes in the same PR.

> The `updateInternalDependencies: "patch"` setting in `config.json` means that if vanilla bumps, both the React and Angular packages automatically get a patch bump too (they depend on vanilla via `workspace:*`). You don't need to declare that explicitly.

## Releasing

You don't run a release manually. After PRs with changesets land on `main`:

1. The release workflow (`.github/workflows/release.yml`) opens a **Version Packages** PR that consumes the pending `.changeset/*.md` files, bumps versions in each package's `package.json`, and updates `CHANGELOG.md` for each affected package.
2. Review and merge the Version Packages PR.
3. The same workflow then publishes the bumped packages to npm and creates GitHub releases. Auth uses [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers) (OIDC), so no `NPM_TOKEN` secret is needed — npm verifies the workflow's GitHub-issued OIDC token against each package's trusted publisher config.

## Skipping a release

If a PR is internal-only (CI tweak, repo-wide refactor that doesn't change package output, README typo), open it without a changeset. The release workflow won't propose any version bumps until a changeset is added.

## Adding an "empty" changeset

For changes that touch a published package's source but intentionally don't bump (e.g. internal cleanup that's already covered by another changeset), use:

```bash
pnpm changeset --empty
```

This creates a changeset file that Changesets recognizes as "no version impact."
