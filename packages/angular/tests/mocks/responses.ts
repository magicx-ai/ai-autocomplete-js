import type { AutocompleteResponse } from "@magicx-eng/ai-autocomplete-vanilla";

/**
 * Standard initial /api/suggest response used across the controller tests.
 * Mirrors the shape from `packages/react/tests/mocks/handlers.ts` — the wire
 * contract is shared. Kept local so the Angular tests don't reach across
 * packages for fixtures.
 */
export const MOCK_INITIAL_RESPONSE: AutocompleteResponse = {
  data: {
    raw_query: "",
    input: [],
    suggestions: [
      {
        parameter: "placeholder",
        text: "Create a",
        required: true,
        options: [],
      },
      {
        parameter: "task",
        text: "type",
        required: true,
        options: [
          { text: "email", is_tappable: true, kind: "email" },
          { text: "automation", is_tappable: true, kind: "automation" },
          { text: "insight", is_tappable: true, kind: "insight" },
        ],
      },
    ],
  },
  meta: {
    request_id: "test-request-id",
    request_at: "2026-03-03T12:00:00Z",
  },
};
