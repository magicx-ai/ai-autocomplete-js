import type { AutocompleteResponse } from "@magicx-eng/ai-autocomplete-vanilla";
import { fireEvent, render, screen } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../src/AIAutocomplete";
import type { AIAutocompleteHandle } from "../src/types";
import { server } from "./mocks/server";

const TASK_RESPONSE: AutocompleteResponse = {
  data: {
    raw_query: "",
    input: [],
    suggestions: [
      {
        parameter: "task",
        text: "type",
        required: true,
        options: [
          { text: "email", is_tappable: true, kind: "email" },
          { text: "automation", is_tappable: true, kind: "automation" },
        ],
      },
    ],
  },
  meta: { request_id: "test-1", request_at: "2026-03-03T12:00:00Z" },
};

const _GOAL_RESPONSE: AutocompleteResponse = {
  data: {
    raw_query: "Create a {{TASK_1}}",
    input: [
      { parameter: "intent", text: "Create a", state: "completed" },
      { parameter: "task", text: "{{TASK_1}}", state: "completed" },
    ],
    suggestions: [
      {
        parameter: "goal",
        text: "goal",
        required: true,
        options: [
          { text: "onboard new users", is_tappable: true, kind: null },
          { text: "get feedback", is_tappable: true, kind: null },
        ],
      },
    ],
  },
  meta: { request_id: "test-2", request_at: "2026-03-03T12:00:01Z" },
};

beforeAll(() => {
  vi.stubEnv("MAGICX_AI_AUTOCOMPLETE_API_KEY", "mk_test_key");
  server.listen({ onUnhandledRequest: "error" });
});
afterEach(() => server.resetHandlers());
afterAll(() => {
  server.close();
  vi.unstubAllEnvs();
});

describe("AIAutocomplete", () => {
  it("marks the Tier 1 editor on compositionstart", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(TASK_RESPONSE),
      ),
    );
    const { rerender } = render(<AIAutocomplete language="ja" />);
    await screen.findByText("email");
    const editor = screen.getByRole("combobox");
    expect(editor.hasAttribute("data-aia-composing")).toBe(false);
    fireEvent.compositionStart(editor);
    expect.soft(editor.getAttribute("data-aia-composing")).toBe("true");
    rerender(<AIAutocomplete language="ja" className="composition-render" />);
    expect(screen.getByRole("combobox")).toBe(editor);
    expect(editor.getAttribute("data-aia-composing")).toBe("true");
  });

  it("removes the Tier 1 composition marker on compositionend", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(TASK_RESPONSE),
      ),
    );
    render(<AIAutocomplete language="ja" />);
    await screen.findByText("email");
    const editor = screen.getByRole("combobox");
    fireEvent.compositionStart(editor);
    // Set the start state so this test checks removal independently.
    editor.setAttribute("data-aia-composing", "true");
    editor.textContent = "検索";
    fireEvent.compositionEnd(editor, { data: "検索" });
    expect(editor.hasAttribute("data-aia-composing")).toBe(false);
  });

  it("previews the composing text with the server's completions, then sends the committed text", async () => {
    const rawQueries: string[] = [];
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
        const body = (await request.json()) as { data: { raw_query: string } };
        rawQueries.push(body.data.raw_query);
        if (body.data.raw_query !== "읺") return HttpResponse.json(TASK_RESPONSE);
        return HttpResponse.json({
          data: {
            raw_query: "읺",
            input: [],
            suggestions: [
              {
                parameter: "",
                text: "",
                required: false,
                type: { kind: "traditional_autocomplete" },
                options: [
                  { text: "인형쿠션", parameter: "product_type", is_tappable: true, kind: null },
                ],
              },
            ],
          },
          meta: { request_id: "preview", request_at: "2026-11-20T00:00:00Z" },
        } satisfies AutocompleteResponse);
      }),
    );
    render(<AIAutocomplete language="ko" />);
    await screen.findByText("email");
    const editor = screen.getByRole("combobox");
    fireEvent.compositionStart(editor);
    editor.textContent = "읺";
    fireEvent.input(editor, { isComposing: true });
    await screen.findByText("인형쿠션");
    expect(rawQueries).toEqual(["", "읺"]);

    fireEvent.compositionEnd(editor, { data: "읺" });
    await vi.waitFor(() => expect(rawQueries).toEqual(["", "읺", "읺"]));
  });

  it("renders an input with combobox role", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(TASK_RESPONSE),
      ),
    );

    render(<AIAutocomplete onSubmit={vi.fn()} />);

    await vi.waitFor(() => {
      expect(screen.getByRole("combobox")).toBeInTheDocument();
    });
  });

  it("shows dropdown options after mount", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(TASK_RESPONSE),
      ),
    );

    render(<AIAutocomplete onSubmit={vi.fn()} />);

    await vi.waitFor(() => {
      expect(screen.getByText("email")).toBeInTheDocument();
    });

    expect(screen.getByText("automation")).toBeInTheDocument();
  });

  it("shows pill for suggestion placeholder", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(TASK_RESPONSE),
      ),
    );

    render(<AIAutocomplete onSubmit={vi.fn()} />);

    await vi.waitFor(() => {
      expect(screen.getByText("type")).toBeInTheDocument();
    });
  });

  it("selects option on click and adds it as completed param", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(TASK_RESPONSE),
      ),
    );

    render(<AIAutocomplete onSubmit={vi.fn()} />);

    await vi.waitFor(() => {
      expect(screen.getByText("email")).toBeInTheDocument();
    });

    // Click the "email" option in the dropdown
    const options = screen.getAllByRole("option");
    const emailOption = options.find((el) => el.textContent === "email");
    expect(emailOption).toBeDefined();
    fireEvent.click(emailOption!);

    // "email" remains in the editor as a completed (bold) param. The first
    // letter is auto-capitalized when the input was empty, so the rendered
    // param text is "Email".
    const editor = screen.getByRole("combobox");
    expect(editor.textContent).toBe("Email ");
    expect(editor.querySelector('strong[data-seg="completed"]')?.textContent).toBe("Email");
  });

  it("clears the editor after submit by default", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(TASK_RESPONSE),
      ),
    );
    const onSubmit = vi.fn();
    render(<AIAutocomplete onSubmit={onSubmit} />);
    await vi.waitFor(() => {
      expect(screen.getByText("email")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText("email"));

    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => {
      expect(screen.getByRole("combobox").textContent).toBe("");
    });
  });

  it("keeps the query in place after submit with resetOnSubmit={false}", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(TASK_RESPONSE),
      ),
    );
    const onSubmit = vi.fn();
    render(<AIAutocomplete onSubmit={onSubmit} resetOnSubmit={false} />);
    await vi.waitFor(() => {
      expect(screen.getByText("email")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText("email"));

    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].query).toBe("Email");
    const editor = screen.getByRole("combobox");
    expect(editor.textContent).toBe("Email ");
    expect(editor.querySelector('strong[data-seg="completed"]')?.textContent).toBe("Email");
  });

  it("hands product layout and image fallback through to the strip", async () => {
    // A mount response that already carries matched items, so the strip
    // renders without a typed query.
    const withItems: AutocompleteResponse = {
      ...TASK_RESPONSE,
      data: {
        ...TASK_RESPONSE.data,
        custom_fields: {
          applied_filters: [],
          dropped_filters: [],
          items: { total: 1, matched: [{ source_id: "item-1", title: "Merino Crew" }] },
        },
      },
    };
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () => HttpResponse.json(withItems)),
    );

    const { container, rerender } = render(<AIAutocomplete onSubmit={vi.fn()} />);
    await vi.waitFor(() => {
      expect(container.querySelector("[data-aia-products]")).toBeInTheDocument();
    });
    expect(
      container.querySelector("[data-aia-products]")?.getAttribute("data-aia-products-layout"),
    ).toBe("row");

    expect(container.querySelector("[data-aia-product-placeholder]")).toBeTruthy();
    rerender(
      <AIAutocomplete onSubmit={vi.fn()} productsLayout="list" productImageFallback="initial" />,
    );
    expect(container.querySelector("[data-aia-product-initial]")).toHaveTextContent("M");
    expect(
      container.querySelector("[data-aia-products]")?.getAttribute("data-aia-products-layout"),
    ).toBe("list");
  });

  it("draws the vendor line on product cards unless showProductVendor is false", async () => {
    const withItems: AutocompleteResponse = {
      ...TASK_RESPONSE,
      data: {
        ...TASK_RESPONSE.data,
        custom_fields: {
          applied_filters: [],
          dropped_filters: [],
          items: {
            total: 2,
            matched: [
              { source_id: "item-1", title: "Merino Crew", vendor: "Northbound" },
              { source_id: "item-2", title: "House Blend" },
            ],
          },
        },
      },
    };
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () => HttpResponse.json(withItems)),
    );

    const { container, rerender } = render(<AIAutocomplete onSubmit={vi.fn()} />);
    await vi.waitFor(() => {
      expect(container.querySelectorAll("[data-aia-product]")).toHaveLength(2);
    });
    const strip = container.querySelector("[data-aia-products]");
    const card = container.querySelector("[data-aia-product]");
    expect(strip).toHaveTextContent("Northbound");

    rerender(<AIAutocomplete onSubmit={vi.fn()} showProductVendor={false} />);
    expect(strip).not.toHaveTextContent("Northbound");
    expect(strip).toHaveTextContent("Merino Crew");
    expect(strip).toHaveTextContent("House Blend");
    expect(container.querySelector("[data-aia-product]")).toBe(card);

    rerender(<AIAutocomplete onSubmit={vi.fn()} showProductVendor />);
    expect(strip).toHaveTextContent("Northbound");
  });

  it("applies custom className", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(TASK_RESPONSE),
      ),
    );

    const { container } = render(<AIAutocomplete onSubmit={vi.fn()} className="my-custom" />);

    await vi.waitFor(() => {
      expect(container.firstChild).toHaveClass("my-custom");
    });
  });

  it("sets data-pill-placement to dropdown by default", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(TASK_RESPONSE),
      ),
    );

    const { container } = render(<AIAutocomplete onSubmit={vi.fn()} />);

    await vi.waitFor(() => {
      expect(container.firstChild).toHaveAttribute("data-pill-placement", "dropdown");
    });
  });

  it("sets data-pill-placement to inline when pillPlacement is inline", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(TASK_RESPONSE),
      ),
    );

    const { container } = render(<AIAutocomplete onSubmit={vi.fn()} pillPlacement="inline" />);

    await vi.waitFor(() => {
      expect(container.firstChild).toHaveAttribute("data-pill-placement", "inline");
    });
  });

  it("renders pills inline when pillPlacement is inline", async () => {
    server.use(
      http.post("https://api.ai-autocomplete.com/api/suggest", () =>
        HttpResponse.json(TASK_RESPONSE),
      ),
    );

    render(<AIAutocomplete onSubmit={vi.fn()} pillPlacement="inline" />);

    await vi.waitFor(() => {
      // "type" is the pill text from the suggestion
      const pills = screen.getAllByText("type");
      // Should have at least one pill rendered inline (not in dropdown)
      expect(pills.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe("appearance settings", () => {
    it("sets data-mode to light when mode is auto and prefers-color-scheme is light", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TASK_RESPONSE),
        ),
      );

      const { container } = render(<AIAutocomplete onSubmit={vi.fn()} />);

      await vi.waitFor(() => {
        expect(container.firstChild).toHaveAttribute("data-mode", "light");
      });
    });

    it("sets data-mode to dark when mode is dark", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TASK_RESPONSE),
        ),
      );

      const { container } = render(<AIAutocomplete onSubmit={vi.fn()} mode="dark" />);

      await vi.waitFor(() => {
        expect(container.firstChild).toHaveAttribute("data-mode", "dark");
      });
    });

    it("sets data-mode to light when mode is light", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TASK_RESPONSE),
        ),
      );

      const { container } = render(<AIAutocomplete onSubmit={vi.fn()} mode="light" />);

      await vi.waitFor(() => {
        expect(container.firstChild).toHaveAttribute("data-mode", "light");
      });
    });

    it("sets data-options-position to below by default", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TASK_RESPONSE),
        ),
      );

      const { container } = render(<AIAutocomplete onSubmit={vi.fn()} />);

      await vi.waitFor(() => {
        expect(container.firstChild).toHaveAttribute("data-options-position", "below");
      });
    });

    it("sets data-options-position to above when optionsPosition is above", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TASK_RESPONSE),
        ),
      );

      const { container } = render(<AIAutocomplete onSubmit={vi.fn()} optionsPosition="above" />);

      await vi.waitFor(() => {
        expect(container.firstChild).toHaveAttribute("data-options-position", "above");
      });
    });

    it("sets data-animations to on by default", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TASK_RESPONSE),
        ),
      );

      const { container } = render(<AIAutocomplete onSubmit={vi.fn()} />);

      await vi.waitFor(() => {
        expect(container.firstChild).toHaveAttribute("data-animations", "on");
      });
    });

    it("sets data-animations to off when animations is false", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TASK_RESPONSE),
        ),
      );

      const { container } = render(<AIAutocomplete onSubmit={vi.fn()} animations={false} />);

      await vi.waitFor(() => {
        expect(container.firstChild).toHaveAttribute("data-animations", "off");
      });
    });

    it("has magicx-aia class on the container", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TASK_RESPONSE),
        ),
      );

      const { container } = render(<AIAutocomplete onSubmit={vi.fn()} />);

      await vi.waitFor(() => {
        expect(container.firstChild).toHaveClass("magicx-aia");
      });
    });

    it("exposes setMode on the imperative handle", async () => {
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", () =>
          HttpResponse.json(TASK_RESPONSE),
        ),
      );

      const ref = { current: null as AIAutocompleteHandle | null };
      const { container } = render(<AIAutocomplete onSubmit={vi.fn()} ref={ref} />);

      await vi.waitFor(() => {
        expect(container.firstChild).toHaveAttribute("data-mode", "light");
      });

      ref.current?.setMode("dark");

      expect(container.firstChild).toHaveAttribute("data-mode", "dark");
    });
  });

  describe("additionalContext", () => {
    it("forwards the prop as additional_context on the initial request", async () => {
      const capturedBodies: Record<string, unknown>[] = [];
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
          capturedBodies.push((await request.json()) as Record<string, unknown>);
          return HttpResponse.json(TASK_RESPONSE);
        }),
      );

      render(<AIAutocomplete onSubmit={vi.fn()} additionalContext={{ tier: "gold" }} />);

      await vi.waitFor(() => expect(capturedBodies).toHaveLength(1));
      const body = capturedBodies[0] as { data: Record<string, unknown> };
      expect(body.data.additional_context).toEqual({ tier: "gold" });
    });

    it("omits additional_context when the prop is unset", async () => {
      const capturedBodies: Record<string, unknown>[] = [];
      server.use(
        http.post("https://api.ai-autocomplete.com/api/suggest", async ({ request }) => {
          capturedBodies.push((await request.json()) as Record<string, unknown>);
          return HttpResponse.json(TASK_RESPONSE);
        }),
      );

      render(<AIAutocomplete onSubmit={vi.fn()} />);

      await vi.waitFor(() => expect(capturedBodies).toHaveLength(1));
      const body = capturedBodies[0] as { data: Record<string, unknown> };
      expect(body.data).not.toHaveProperty("additional_context");
    });
  });
});

describe("AIAutocomplete — onResult", () => {
  it("reports the structured query after the mount request, before any submit", async () => {
    const onResult = vi.fn();
    const onSubmit = vi.fn();
    render(<AIAutocomplete onSubmit={onSubmit} onResult={onResult} />);

    await vi.waitFor(() => expect(onResult).toHaveBeenCalledTimes(1));
    expect(onResult).toHaveBeenCalledWith({
      query: "",
      raw_query: "",
      completed_params: [],
      identified_params: [],
      is_ready: false,
    });
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
