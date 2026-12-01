import type { AutocompleteResponse } from "@magicx-eng/ai-autocomplete-vanilla";
import { fireEvent, render, screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import { server } from "./mocks/server";

// Tier 1 builds the submit result itself, so its own button never passes
// through the core's submit path. Each submit must still be recorded exactly
// once: by the core on Enter, by the component on a button click.

const TASK_RESPONSE: AutocompleteResponse = {
  data: {
    raw_query: "",
    input: [],
    suggestions: [
      {
        parameter: "task",
        text: "type",
        required: true,
        options: [{ text: "email", is_tappable: true, kind: "email" }],
      },
    ],
  },
  meta: { request_id: "r", request_at: "2026-03-03T12:00:00Z", funnel_telemetry: true },
};

const VISITOR_ID = "6f1c2b8e-3d4a-4f5b-9c6d-7e8f9a0b1c2d";

function captureEvents(): Array<{ type: string; visitor_id?: string }> {
  const events: Array<{ type: string; visitor_id?: string }> = [];
  server.use(
    http.post("https://api.ai-autocomplete.com/api/suggest", () =>
      HttpResponse.json(TASK_RESPONSE),
    ),
    http.post("https://api.ai-autocomplete.com/api/telemetry/events", async ({ request }) => {
      events.push((await request.json()) as { type: string; visitor_id?: string });
      return new HttpResponse(null, { status: 202 });
    }),
  );
  return events;
}

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("submit telemetry", () => {
  it("records a button submit once, with the visitor id", async () => {
    const events = captureEvents();
    render(<AIAutocomplete onSubmit={vi.fn()} visitorId={VISITOR_ID} />);
    await vi.waitFor(() => expect(screen.getByText("email")).toBeInTheDocument());
    fireEvent.click(screen.getByText("email"));

    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    await vi.waitFor(() => expect(events.some((e) => e.type === "submit")).toBe(true));
    const submits = events.filter((e) => e.type === "submit");
    expect(submits).toHaveLength(1);
    expect(submits[0].visitor_id).toBe(VISITOR_ID);
  });

  it("records an Enter submit once", async () => {
    const events = captureEvents();
    const onSubmit = vi.fn();
    render(<AIAutocomplete onSubmit={onSubmit} />);
    await vi.waitFor(() => expect(screen.getByText("email")).toBeInTheDocument());
    fireEvent.click(screen.getByText("email"));

    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });

    expect(onSubmit).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(events.some((e) => e.type === "submit")).toBe(true));
    // Give a duplicate the chance to land before counting.
    await new Promise((r) => setTimeout(r, 50));
    expect(events.filter((e) => e.type === "submit")).toHaveLength(1);
  });

  it("sends the latest visitorId prop, inline functions included", async () => {
    const events = captureEvents();
    const { rerender } = render(<AIAutocomplete onSubmit={vi.fn()} visitorId={() => "stale"} />);
    const LATER_ID = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
    // A fresh inline function on every render: the core keeps one stable
    // resolver and reads whichever the latest render passed.
    rerender(<AIAutocomplete onSubmit={vi.fn()} visitorId={() => LATER_ID} />);
    await vi.waitFor(() => expect(screen.getByText("email")).toBeInTheDocument());
    fireEvent.click(screen.getByText("email"));

    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    await vi.waitFor(() => expect(events.some((e) => e.type === "submit")).toBe(true));
    expect(events.find((e) => e.type === "submit")?.visitor_id).toBe(LATER_ID);
  });

  it("keeps a visitor id for <AIAutocomplete analyticsConsent />, with no visitorId", async () => {
    // biome-ignore lint/suspicious/noDocumentCookie: the SDK under test reads it
    document.cookie = "aia_vid=; Path=/; Max-Age=0";
    const events: Array<{ type: string; visitor_id?: string }> = [];
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json({
          ...TASK_RESPONSE,
          meta: { ...TASK_RESPONSE.meta, sdk_visitor_id: true },
        }),
      ),
      http.post("https://api.ai-autocomplete.com/api/telemetry/events", async ({ request }) => {
        events.push((await request.json()) as { type: string; visitor_id?: string });
        return new HttpResponse(null, { status: 202 });
      }),
    );
    const { unmount } = render(<AIAutocomplete onSubmit={vi.fn()} analyticsConsent />);
    await vi.waitFor(() => expect(screen.getByText("email")).toBeInTheDocument());
    fireEvent.click(screen.getByText("email"));
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    await vi.waitFor(() => expect(events.some((e) => e.type === "submit")).toBe(true));
    const stored = document.cookie.match(/(?:^|; )aia_vid=([^;]*)/)?.[1];
    expect(stored).toBeDefined();
    expect(events.find((e) => e.type === "submit")?.visitor_id).toBe(stored);
    unmount();
    // biome-ignore lint/suspicious/noDocumentCookie: leave no id for the next test
    document.cookie = "aia_vid=; Path=/; Max-Age=0";
  });
});
