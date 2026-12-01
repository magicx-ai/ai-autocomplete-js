import type {
  AutocompleteResponse,
  CustomFieldsReport,
  MatchedItem,
  Product,
} from "@magicx-eng/ai-autocomplete-vanilla";
import { firstValueFrom } from "rxjs";
import { AIAutocompleteController } from "../../src/lib/controller/ai-autocomplete.controller";
import { type FetchStub, installFetchStub } from "../mocks/fetch";
import { MOCK_INITIAL_RESPONSE } from "../mocks/responses";

// Parity with the vanilla core: mapProducts changes the server's cards before
// they draw, and refreshProducts maps the shown items again.

const REPORT: CustomFieldsReport = {
  applied_filters: [],
  dropped_filters: [],
  items: {
    total: 2,
    matched: [
      {
        source_id: "item-1",
        origin_id: "gid://shopify/Product/1",
        title: "Chaqueta",
        price: "75.00",
      },
      {
        source_id: "item-2",
        origin_id: "gid://shopify/Product/2",
        title: "Camisa",
        price: "50.00",
      },
    ],
  },
};

function serveReportForTypedQuery(stub: FetchStub): void {
  stub.setFetchHandler((body): AutocompleteResponse => {
    const typed = (body as { data: { raw_query: string } }).data.raw_query.length > 0;
    return {
      ...MOCK_INITIAL_RESPONSE,
      data: { ...MOCK_INITIAL_RESPONSE.data, ...(typed ? { custom_fields: REPORT } : {}) },
    };
  });
}

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  }
}

async function settleDebounce(): Promise<void> {
  await new Promise((r) => setTimeout(r, 400));
  await settle();
}

describe("AIAutocompleteController — mapProducts and refreshProducts", () => {
  let stub: FetchStub;

  beforeEach(() => {
    stub = installFetchStub();
  });

  it("maps the server's cards and maps them again on refreshProducts", async () => {
    serveReportForTypedQuery(stub);
    let shopperPrices: Record<string, string> = {};
    const controller = new AIAutocompleteController({
      apiConfig: { apiKey: "test_key", endpoint: "https://api.ai-autocomplete.com/api/suggest" },
      mapProducts: (products: Product[], items: MatchedItem[]) =>
        products.map((product, i) => ({
          ...product,
          price: shopperPrices[items[i].origin_id ?? ""] ?? "",
        })),
    });
    await settle();
    controller.handleTextChange("ropa");
    await settleDebounce();

    expect((await firstValueFrom(controller.products$)).map((p) => p.price)).toEqual(["", ""]);

    shopperPrices = { "gid://shopify/Product/1": "€67.80", "gid://shopify/Product/2": "€45.00" };
    controller.refreshProducts();

    expect((await firstValueFrom(controller.products$)).map((p) => p.price)).toEqual([
      "€67.80",
      "€45.00",
    ]);
    controller.destroy();
  });
});
