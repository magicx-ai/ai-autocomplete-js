## What

<!-- Bulleted list. Detailed enough that a reviewer can understand the full scope of the change without opening the diff. -->

- 

## Why

<!-- Bulleted list. Explain the motivation and the problem this solves. -->

- 

## Testing

<!-- Bulleted list. How was the change verified? Manual QA steps, test file paths, screenshots. -->

- 

---

<!--
LLM agent guidelines for filling in this template from a diff:

- Every section is a bulleted list. Each bullet is one fact, one short sentence. Do not write paragraphs.
- A reviewer should be able to read this PR description alone and fully understand the scope of the change without opening the diff. Be specific.

"What" guidance:
- Describe each user-visible behavior change as its own bullet.
- Name the components, hooks, types, or files touched (e.g. `<AIAutocomplete>`, `useAIAutocomplete`, `TokenManager`).
- Describe the OUTCOME, not the file name. "Modified api.ts" is useless. "401 responses now trigger a single token refresh and retry" is useful.
- If the PR affects both the React library and vanilla core, call out both explicitly.
- If the PR is a refactor with no behavior change, say so explicitly: "Refactor only — no behavior change."

"Why" guidance:
- Link the issue or design discussion if there is one.
- Otherwise, describe the underlying motivation: bug, missing feature, performance issue.

"Testing" guidance:
- List each verification step as its own bullet.
- Automated: name the test file (e.g. `tests/utils/tokenManager.test.ts`) and what it covers.
- Manual: include the command (e.g. `pnpm dev:vanilla`, `VITE_DEMO=website pnpm dev`) and what to verify.
- For build/bundle changes: "Verified by `pnpm build && pnpm build:core` succeeding, gzip size under budget."
- Backwards compat: "All existing tests pass without modification."

Format rules:
- Aim for 2-6 bullets per section.
- Use backticks for code, paths, and identifiers.
- Do NOT add "Generated with Claude Code" footers or any AI-attribution boilerplate.
-->
