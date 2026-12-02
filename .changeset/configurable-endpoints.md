---
"@magicx-eng/ai-autocomplete-vanilla": minor
"@magicx-eng/ai-autocomplete-react": patch
"@magicx-eng/ai-autocomplete-angular": patch
---

Every endpoint the SDK calls is now configurable. `apiConfig` gains `telemetryEndpoint` and `startingStateEndpoint`, next to the existing `endpoint` and `locationEndpoint`; unset, each defaults to the `endpoint`'s sibling exactly as before. With no configuration, every request goes where it went before. For an `endpoint` that does not end in `/suggest`, telemetry is no longer sent unless `telemetryEndpoint` is set (it used to be posted to the suggestion endpoint itself). The READMEs describe the hosted service as the default rather than a requirement, add a "Using your own server" section to each REFERENCE.md, and clarify licensing: the MIT license covers the SDK; the hosted service is separate.
