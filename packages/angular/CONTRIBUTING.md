# Contributing to `@magicx-eng/ai-autocomplete-angular`

## TypeScript 4.9 constraint

This package builds against **Angular 15**, whose `@angular/compiler-cli` only accepts **TypeScript 4.8–4.9**. The rest of the workspace runs TS 5.9.3. Both coexist via pnpm's per-package `node_modules` isolation — no overrides or resolutions in the root `package.json`.

After `pnpm install`:

- `packages/angular/node_modules/typescript` → `4.9.5`
- `packages/react/node_modules/typescript` → `5.9.3`
- `packages/vanilla/node_modules/typescript` → `5.9.3`

The Angular package's `pnpm` scripts resolve `tsc` / `ng-packagr` to the 4.9.5 install automatically.

## TS 5+ syntax forbidden in this package

The Angular source must compile under TS 4.9.5, so these features are off-limits:

- `using` / `await using` declarations (TS 5.2)
- `const T` type parameters on classes (TS 5.0)
- TS 5-style decorator metadata — must use the legacy `experimentalDecorators` form (which Angular requires anyway)
- `extends infer T extends X` constraint improvements (TS 5.0)
- `NoInfer<T>` utility type (TS 5.4)

If a TS 5+ feature would simplify something, write a TS 4.9-compatible workaround instead.

## Cross-package types

We import wire types from `@magicx-eng/ai-autocomplete-vanilla`, whose `.d.ts` is emitted by TS 5.9.3. Two safeguards keep that parseable here:

1. **`skipLibCheck: true`** in `tsconfig.lib.json`.
2. **A CI gate** runs the vanilla package's emitted `.d.ts` through TS 4.9.5 and fails the build if any TS 5-only emit slipped in.

## Why Angular 15?

Wide consumer compatibility — including teams that haven't migrated off v15 yet. When the lowest-supported consumer version moves past v15, the TS isolation can be dropped in one PR.

## IDE setup

Editors that resolve TypeScript per-project (VS Code, Cursor, JetBrains) pick up the package-local TS 4.9 automatically. The `.vscode/settings.json` in this folder explicitly pins `typescript.tsdk` for consistency.

## Common pitfalls

- **Don't extend the workspace's `tsconfig.base.json` from this package.** That base uses `"moduleResolution": "bundler"`, which is TS 5.0+ only. This package's tsconfigs are self-contained for that reason.
- **Don't use `pnpm add` with a TS 5+ dependency in this package.** Anything that ships TS 5-only syntax in its `.d.ts` will break the build (unless gated by `skipLibCheck`).
