import { firstValueFrom } from "rxjs";
import { AIAutocompleteController } from "../../src/lib/controller/ai-autocomplete.controller";
import { installFetchStub } from "../mocks/fetch";

/**
 * The containment fix lives in the vanilla core, which the controller wraps.
 * This pins what an Angular consumer sees: a callback that throws is contained
 * and reported, never taking the controller's state with it.
 *
 * An `optionOverrides` entry is asked by the core's option source controller —
 * once when its pill comes on screen, then on the typing debounce with each
 * new phrase — never from the derive layer. A throw there is logged once per
 * instance (a `console.warn`, like the product strip's) and treated as an
 * empty answer.
 */
async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  }
}

/** Wait past the fast (100ms) and slow (300ms) typing debounce windows. */
async function settleDebounce(): Promise<void> {
  await new Promise((r) => setTimeout(r, 450));
  await settle();
}

describe("AIAutocompleteController — consumer callbacks are contained", () => {
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    installFetchStub();
    warnSpy = jest.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  afterEach(() => {
    warnSpy.mockRestore();
    jest.clearAllMocks();
  });

  it("keeps setValue() and state$ alive when an optionOverride throws", async () => {
    const controller = new AIAutocompleteController({
      apiConfig: { apiKey: "test_key", endpoint: "https://api.ai-autocomplete.com/api/suggest" },
      optionOverrides: {
        // MOCK_INITIAL_RESPONSE's active (non-placeholder) suggestion type.
        task: (query: string) => {
          if (query) throw new Error("override blew up");
          return [{ text: "email", kind: null, is_tappable: true }];
        },
      },
    });
    await settle();

    expect(() => controller.setValue("em")).not.toThrow();
    await expect(firstValueFrom(controller.text$)).resolves.toBe("em");
    // The throw happens on the debounce tick, when the override is asked for
    // the typed phrase — and it is contained there.
    await settleDebounce();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    await expect(firstValueFrom(controller.text$)).resolves.toBe("em");

    controller.destroy();
  });

  it("reports a repeatedly-throwing override once", async () => {
    const controller = new AIAutocompleteController({
      apiConfig: { apiKey: "test_key", endpoint: "https://api.ai-autocomplete.com/api/suggest" },
      optionOverrides: {
        task: (query: string) => {
          if (query) throw new Error("override blew up");
          return [];
        },
      },
    });
    await settle();

    for (const text of ["em", "email"]) {
      controller.setValue(text);
      await settleDebounce();
    }
    expect(warnSpy).toHaveBeenCalledTimes(1);

    controller.destroy();
  });
});
