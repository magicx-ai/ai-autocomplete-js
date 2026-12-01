import { HttpResponse, http } from "msw";
import type { AutocompleteResponse } from "../../src/shared-types";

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

export const handlers = [
  http.post("https://api.ai-autocomplete.com/api/suggest", () => {
    return HttpResponse.json(MOCK_INITIAL_RESPONSE);
  }),
  http.post("https://api.ai-autocomplete.com/api/telemetry/events", () => {
    return new HttpResponse(null, { status: 202 });
  }),
];
