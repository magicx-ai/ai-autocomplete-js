/**
 * How the React package's CSS-module classes are named once built.
 *
 * Every class the SDK emits is namespaced so it can't collide with a
 * consumer's own stylesheet: vanilla's BEM classes are `magicx-aia-*`, the
 * shared layout primitives are `aia-*`, and the React module classes take
 * this pattern — `aia-<local>-<hash>`, where the hash covers the module's
 * path *and* the local name, so two modules declaring `.pill` still get
 * distinct classes.
 *
 * Both the build (`tsup.config.ts`) and the test runner (`vitest.config.ts`)
 * read this one constant, so the class names a test walks are shaped like the
 * ones a consumer's page receives. `tests/packaging/classNamePrefix.test.ts`
 * in the vanilla package pins the `aia-` prefix.
 */
export const CSS_MODULE_SCOPED_NAME = "aia-[local]-[hash:base64:5]";
