---
"@magicx-eng/ai-autocomplete-vanilla": minor
---

Add a script-tag build for sites without a bundler. `dist/index.global.js` sets `window.MagicxAIAutocomplete`, and the package's `unpkg` and `jsdelivr` fields point to it, so `https://cdn.jsdelivr.net/npm/@magicx-eng/ai-autocomplete-vanilla@<version>/dist/index.global.js` serves it. The build now fails when that file is missing or does not expose `AIAutocomplete`.
