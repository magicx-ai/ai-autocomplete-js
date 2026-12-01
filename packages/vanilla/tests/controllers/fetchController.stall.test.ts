import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AIAutocomplete } from "../../src/AIAutocomplete";

/**
 * Regression: `renderMode: "full"` never completed the fetch its own
 * constructor started, leaving `isLoading: true`, `error: null` and nothing on
 * the wire — a state indistinguishable from a slow network.
 *
 * Root cause: `doFetch` raised the loading flag with a `store.set` that sat
 * OUTSIDE its try. That write notifies subscribers, and consumer callbacks
 * (`on*` events, `subscribe()`) were invoked with no isolation, so one that
 * threw unwound out of `doFetch` before the request was ever issued. Every
 * caller invokes `doFetch` un-awaited, so the rejection went nowhere.
 */
const RESPONSE = {
  data: { input: [], suggestions: [], is_ready: false },
};

describe("FetchController — the loading flag is never stranded", () => {
  let container: HTMLElement;
  let calls: number;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    calls = 0;
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn(() => {
        calls++;
        return Promise.resolve({
          ok: true,
          status: 200,
          statusText: "OK",
          json: () => Promise.resolve(RESPONSE),
        } as unknown as Response);
      }),
    );
  });

  afterEach(() => {
    container.remove();
    errorSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  const settle = () => new Promise((r) => setTimeout(r, 0));

  it("issues the constructor fetch even when onStateChange throws", async () => {
    const ac = new AIAutocomplete(container, {
      renderMode: "full",
      apiConfig: { apiKey: "test-key" },
      onStateChange: () => {
        throw new TypeError("consumer listener blew up");
      },
    });
    await settle();

    expect(calls).toBe(1);
    expect(ac.getState().isLoading).toBe(false);
    expect(errorSpy).toHaveBeenCalled();
    ac.destroy();
  });

  it("issues the constructor fetch even when a subscribe() listener throws", async () => {
    const ac = new AIAutocomplete(container, {
      renderMode: "headless",
      apiConfig: { apiKey: "test-key" },
    });
    ac.subscribe(() => {
      throw new TypeError("consumer listener blew up");
    });
    ac.reset();
    await settle();

    expect(ac.getState().isLoading).toBe(false);
    ac.destroy();
  });

  it("keeps fanning out to the other listeners after one throws", async () => {
    const after = vi.fn();
    const ac = new AIAutocomplete(container, {
      renderMode: "headless",
      apiConfig: { apiKey: "test-key" },
    });
    ac.on("stateChange", () => {
      throw new Error("first");
    });
    ac.on("stateChange", after);
    ac.setValue("hello");

    expect(after).toHaveBeenCalled();
    ac.destroy();
  });

  it("clears isLoading when the catch block itself cannot coerce the error", async () => {
    // The one path that actually reaches the `finally` backstop: a rejection
    // value whose `toString` throws used to blow up `String(err)` between
    // entering the catch and the write that clears the flag. `toError` makes
    // the coercion total; the backstop covers the class.
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.reject({
          toString() {
            throw new Error("un-stringifiable rejection");
          },
        }),
      ),
    );
    const ac = new AIAutocomplete(container, {
      renderMode: "headless",
      apiConfig: { apiKey: "test-key" },
    });
    await settle();

    expect(ac.getState().isLoading).toBe(false);
    ac.destroy();
  });

  it("leaves isLoading alone when a superseded fetch settles", async () => {
    // The backstop must not fire on the staleness early-return: the fetch that
    // superseded this one owns the flag and is still in flight, so clearing it
    // here would blink the spinner off mid-request.
    const resolvers: ((v: unknown) => void)[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((resolve) => {
            resolvers.push(() =>
              resolve({
                ok: true,
                status: 200,
                statusText: "OK",
                json: () => Promise.resolve(RESPONSE),
              } as unknown as Response),
            );
          }),
      ),
    );
    const ac = new AIAutocomplete(container, {
      renderMode: "headless",
      apiConfig: { apiKey: "test-key" },
    });
    ac.reset(); // supersedes the constructor fetch
    await settle();
    expect(resolvers).toHaveLength(2);

    resolvers[0]?.(null); // the superseded one settles first
    await settle();
    expect(ac.getState().isLoading).toBe(true);

    resolvers[1]?.(null); // the current one settles
    await settle();
    expect(ac.getState().isLoading).toBe(false);
    ac.destroy();
  });

  it("clears isLoading when the request rejects", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new Error("network down"))),
    );
    const ac = new AIAutocomplete(container, {
      renderMode: "full",
      apiConfig: { apiKey: "test-key" },
    });
    await settle();

    expect(ac.getState().isLoading).toBe(false);
    expect(ac.getState().error).toBeInstanceOf(Error);
    ac.destroy();
  });
});

/**
 * `optionOverrides` entries are consumer code too. They no longer run on the
 * derive layer's stack at all — the option source controller asks them and
 * writes the answer into state — but a throw from one must still be contained
 * there: logged once, treated as an empty answer, and never a fetch error.
 */
describe("optionOverrides — a throwing override cannot brick the instance", () => {
  let container: HTMLElement;
  let warnSpy: ReturnType<typeof vi.spyOn>;

  const SUGGESTIONS = {
    data: {
      input: [],
      is_ready: false,
      suggestions: [
        {
          parameter: "city",
          text: "city",
          options: [{ text: "Paris", kind: null, is_tappable: true }],
        },
      ],
    },
  };

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          statusText: "OK",
          json: () => Promise.resolve(SUGGESTIONS),
        } as unknown as Response),
      ),
    );
  });

  afterEach(() => {
    container.remove();
    warnSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  const settle = () => new Promise((r) => setTimeout(r, 0));

  const withThrowingOverride = () =>
    new AIAutocomplete(container, {
      renderMode: "headless",
      apiConfig: { apiKey: "test-key" },
      optionOverrides: {
        city: () => {
          throw new Error("override blew up");
        },
      },
    });

  it("keeps setValue() and getState() working, and logs once", async () => {
    const ac = withThrowingOverride();
    await settle();

    expect(() => ac.setValue("Par")).not.toThrow();
    expect(() => ac.getState()).not.toThrow();
    expect(ac.getState().text).toBe("Par");
    // The throw is contained by the option source controller, which reports
    // it through the same one-time warning the product strip uses.
    expect(warnSpy).toHaveBeenCalledTimes(1);
    ac.destroy();
  });

  it("treats the throw as an empty answer — never the server's options", async () => {
    const ac = withThrowingOverride();
    await settle();
    const state = ac.getState();
    // Overridden types ignore the server's options entirely, and a failed
    // override has nothing to put in their place.
    expect(state.suggestions[0]?.options).toEqual([]);
    expect(state.filteredOptions).toEqual([]);
    expect(state.error).toBeNull();
    ac.destroy();
  });

  it("honours an override that legitimately returns no options", async () => {
    const ac = new AIAutocomplete(container, {
      renderMode: "headless",
      apiConfig: { apiKey: "test-key" },
      optionOverrides: { city: () => [] },
    });
    await settle();

    // [] is an answer, not a failure — it must not fall back to the server's.
    expect(ac.getState().filteredOptions).toEqual([]);
    expect(warnSpy).not.toHaveBeenCalled();
    ac.destroy();
  });
});

/**
 * Containment must not cost the user their work: Tier 1's auto-reset runs on
 * the statement after the submit emit, so containing the throw would have let
 * the reset clear a query the consumer's handler just failed on.
 */
describe("onSubmit — a throwing handler suppresses Tier 1's auto-reset", () => {
  let container: HTMLElement;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          statusText: "OK",
          json: () => Promise.resolve(RESPONSE),
        } as unknown as Response),
      ),
    );
  });

  afterEach(() => {
    container.remove();
    errorSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  const enter = (ac: AIAutocomplete) =>
    ac.handleKeyDown(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );

  it("keeps the typed query when the handler throws", async () => {
    const ac = new AIAutocomplete(container, {
      renderMode: "full",
      apiConfig: { apiKey: "test-key" },
      onSubmit: () => {
        throw new Error("submit blew up");
      },
    });
    await new Promise((r) => setTimeout(r, 0));
    ac.setValue("book a flight");
    enter(ac);

    expect(ac.getState().text).toBe("book a flight");
    expect(errorSpy).toHaveBeenCalled();
    ac.destroy();
  });

  it("keeps the typed query when the handler throws — submit button path", async () => {
    // Second, independent gate: the button's click handler in renderInput.
    const ac = new AIAutocomplete(container, {
      renderMode: "full",
      apiConfig: { apiKey: "test-key" },
      onSubmit: () => {
        throw new Error("submit blew up");
      },
    });
    await new Promise((r) => setTimeout(r, 0));
    ac.setValue("book a flight");
    await new Promise((r) => setTimeout(r, 0));
    container.querySelector<HTMLElement>("[data-aia-submit]")?.click();

    expect(ac.getState().text).toBe("book a flight");
    ac.destroy();
  });

  it("still resets when the handler succeeds — submit button path", async () => {
    const onSubmit = vi.fn();
    const ac = new AIAutocomplete(container, {
      renderMode: "full",
      apiConfig: { apiKey: "test-key" },
      onSubmit,
    });
    await new Promise((r) => setTimeout(r, 0));
    ac.setValue("book a flight");
    await new Promise((r) => setTimeout(r, 0));
    container.querySelector<HTMLElement>("[data-aia-submit]")?.click();

    expect(onSubmit).toHaveBeenCalledOnce();
    expect(ac.getState().text).toBe("");
    ac.destroy();
  });

  it("still resets when the handler succeeds", async () => {
    const onSubmit = vi.fn();
    const ac = new AIAutocomplete(container, {
      renderMode: "full",
      apiConfig: { apiKey: "test-key" },
      onSubmit,
    });
    await new Promise((r) => setTimeout(r, 0));
    ac.setValue("book a flight");
    enter(ac);

    expect(onSubmit).toHaveBeenCalledOnce();
    expect(ac.getState().text).toBe("");
    ac.destroy();
  });
});

/**
 * A rejected override must not be laundered into a fetch failure: the server
 * response stays applied, `error` stays null, and `onError` never fires.
 */
describe("optionOverrides — a rejecting override on the response path", () => {
  let container: HTMLElement;
  let warnSpy: ReturnType<typeof vi.spyOn>;

  const SUGGESTIONS = {
    data: {
      input: [],
      is_ready: false,
      suggestions: [
        {
          parameter: "city",
          text: "city",
          options: [{ text: "Paris", kind: null, is_tappable: true }],
        },
      ],
    },
  };

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          statusText: "OK",
          json: () => Promise.resolve(SUGGESTIONS),
        } as unknown as Response),
      ),
    );
  });

  afterEach(() => {
    container.remove();
    warnSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  it("keeps the response and does not report it as a fetch error", async () => {
    const onError = vi.fn();
    const ac = new AIAutocomplete(container, {
      renderMode: "headless",
      apiConfig: { apiKey: "test-key" },
      onError,
      optionOverrides: {
        city: () => Promise.reject(new TypeError("override boom")),
      },
    });
    await vi.waitFor(() => expect(warnSpy).toHaveBeenCalled());

    const state = ac.getState();
    expect(state.suggestions).toHaveLength(1);
    expect(state.error).toBeNull();
    expect(onError).not.toHaveBeenCalled();
    expect(state.suggestions[0]?.options).toEqual([]);
    expect(state.isSearchingOptions).toBe(false);
    ac.destroy();
  });
});

describe("subscribe() — each listener gets its own reporting budget", () => {
  it("reports a second broken subscriber, then caps both", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          statusText: "OK",
          json: () => Promise.resolve(RESPONSE),
        } as unknown as Response),
      ),
    );

    const ac = new AIAutocomplete(container, {
      renderMode: "headless",
      apiConfig: { apiKey: "test-key" },
    });
    ac.subscribe(() => {
      throw new Error("first subscriber");
    });
    ac.subscribe(() => {
      throw new Error("second subscriber");
    });

    ac.setValue("a");
    expect(errorSpy).toHaveBeenCalledTimes(2);
    ac.setValue("ab");
    expect(errorSpy).toHaveBeenCalledTimes(2);

    ac.destroy();
    container.remove();
    errorSpy.mockRestore();
    vi.unstubAllGlobals();
  });
});
