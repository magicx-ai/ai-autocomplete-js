# Intent-1 for JavaScript

[![npm vanilla](https://img.shields.io/npm/v/@magicx-eng/ai-autocomplete-vanilla?label=vanilla)](https://www.npmjs.com/package/@magicx-eng/ai-autocomplete-vanilla)
[![npm react](https://img.shields.io/npm/v/@magicx-eng/ai-autocomplete-react?label=react)](https://www.npmjs.com/package/@magicx-eng/ai-autocomplete-react)
[![npm angular](https://img.shields.io/npm/v/@magicx-eng/ai-autocomplete-angular?label=angular)](https://www.npmjs.com/package/@magicx-eng/ai-autocomplete-angular)
[![CI](https://github.com/magicx-ai/ai-autocomplete-js/actions/workflows/ci.yml/badge.svg)](https://github.com/magicx-ai/ai-autocomplete-js/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

**Intent-1** turns a search box (or any text input) into a guided one. As
people type, it suggests the next detail worth adding — a size, a date, a
place — and shows the options for it in a dropdown. Each answer becomes a
chip in the input, so a vague query becomes a precise one in a few taps.

These are the JavaScript SDKs: a framework-agnostic core with no runtime
dependencies, and thin wrappers for React and Angular built on it. Typed, and
styled out of the box (no CSS file to import).

| Package | Use it for | Docs |
|---|---|---|
| [`@magicx-eng/ai-autocomplete-react`](./packages/react) | React 17+ | [README](./packages/react/README.md) |
| [`@magicx-eng/ai-autocomplete-angular`](./packages/angular) | Angular 15+ | [README](./packages/angular/README.md) |
| [`@magicx-eng/ai-autocomplete-vanilla`](./packages/vanilla) | Plain HTML, Vue, Svelte, or anything else | [README](./packages/vanilla/README.md) |

Using Swift? See [AIAutocompleteKit for iOS](https://github.com/magicx-ai/ai-autocomplete-ios).
On Shopify? [AI Search, by Intent-1](https://apps.shopify.com/ai-autocomplete) sets it up without code.

## Quick start (React)

```bash
npm install @magicx-eng/ai-autocomplete-react
```

```tsx
import { AIAutocomplete } from "@magicx-eng/ai-autocomplete-react";

export function Search() {
  return (
    <AIAutocomplete
      apiConfig={{ apiKey: "pk_v1_your_public_key" }}
      onSubmit={(result) => console.log(result.query)}
    />
  );
}
```

That's a complete, working search box. The quick starts for
[vanilla](./packages/vanilla/README.md#quick-start) and
[Angular](./packages/angular/README.md#quick-start) look the same.

## Getting an API key

By default, suggestions come from the hosted Intent-1 service, which needs a
key. The hosted service is the default, not a requirement: every endpoint the
SDK calls can point at your own server instead — see
[Using your own server](./packages/vanilla/REFERENCE.md#using-your-own-server).
To use the hosted service:

1. Create your product at <https://ai-autocomplete.com/edit/logic> — it sets
   what the box suggests.
2. Create a public key at <https://ai-autocomplete.com/account/keys>. Public
   keys start with `pk_v1_` and are safe to ship in the browser.

Just want to see it work first? The playgrounds in this repo answer from
built-in mock data, no key needed — see
[Trying it locally](./CONTRIBUTING.md#trying-a-change-by-hand).

## What you can build

- **Drop-in component** — the full input with chips and the dropdown
  (`<AIAutocomplete />`, `<ai-autocomplete>`, or `renderMode: "full"`).
- **Your input, our dropdown** — keep your existing input and add the
  dropdown next to it.
- **Headless** — state, events and actions only; you render everything.

Along the way: date and date-range pickers, multiple selections, location
search, a product strip with matching items, light and dark themes,
theming through `--aia-*` CSS custom properties, and keyboard navigation with
screen-reader roles. Each package README covers these in detail.

## Documentation

- Guides: <https://magicx.ai/intent-1/docs/react/getting-started> (also
  [vanilla](https://magicx.ai/intent-1/docs/vanilla/getting-started) and
  [Angular](https://magicx.ai/intent-1/docs/angular/getting-started))
- API reference: each package's README, plus `REFERENCE.md` shipped in the package
- Changelogs: [vanilla](./packages/vanilla/CHANGELOG.md) ·
  [react](./packages/react/CHANGELOG.md) · [angular](./packages/angular/CHANGELOG.md)

## Contributing

Issues and pull requests are welcome. [CONTRIBUTING.md](./CONTRIBUTING.md)
covers setup, the playgrounds, tests and releases. Please follow the
[Code of Conduct](./CODE_OF_CONDUCT.md), and report security issues privately
as described in [SECURITY.md](./SECURITY.md).

## License

The SDK in this repository is licensed under the [MIT License](./LICENSE).

By default the SDK sends requests to the hosted Intent-1 service operated by
MagicX. That server call is modular: every endpoint is configurable, and the
default can be replaced with a self-hosted or third-party server (see
["Using your own server"](./packages/vanilla/REFERENCE.md#using-your-own-server)).

The hosted Intent-1 service is a separate service, governed by MagicX's own [Terms & Conditions](https://ai-autocomplete.com/legal/terms), not by the SDK's license. The MIT license covers the SDK code only. No rights in the hosted service or in any server-side method are granted through it.
