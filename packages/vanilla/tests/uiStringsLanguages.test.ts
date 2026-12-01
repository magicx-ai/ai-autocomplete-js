import { describe, expect, it } from "vitest";
import { uiStringsFor } from "../src/utils/uiStrings";

const ENGLISH = {
  language: "en",
  proceed: "to proceed",
  select: "to select",
  skipHint: "to skip",
  skip: "skip",
  skipLabel: "Skip",
  products: "Items",
  soldOut: "Sold out",
  addToCart: "Add to cart",
  submit: "Submit",
  seeAllResults: "See all results",
  scrollArrow: "Scroll down for more options",
  keepTyping: "Keep typing",
  done: "Done",
  allOption: "All",
  and: "and",
  timeLabel: "Time",
  locationSearch: "Say a location",
  locationNoResults: "No places found",
  locationUseTyped: "Press Enter to use what you typed",
};

const SPANISH = {
  language: "es",
  proceed: "para continuar",
  select: "para seleccionar",
  skipHint: "para omitir",
  skip: "omitir",
  skipLabel: "Omitir",
  products: "Mejor coincidencia",
  soldOut: "Agotado",
  addToCart: "Añadir al carrito",
  submit: "Buscar",
  seeAllResults: "Ver todos los resultados",
  scrollArrow: "Desplázate para ver más opciones",
  keepTyping: "Sigue escribiendo",
  done: "Listo",
  allOption: "Todo",
  and: "y",
  timeLabel: "Hora",
  locationSearch: "Di una ubicación",
  locationNoResults: "No se encontraron lugares",
  locationUseTyped: "Pulsa Intro para usar lo que escribiste",
};

const NEW_LANGUAGES = [
  "fr",
  "pt-BR",
  "it",
  "tr",
  "id",
  "pl",
  "de",
  "nl",
  "sv",
  "nb",
  "da",
  "fi",
  "ja",
  "ko",
  "zh-CN",
  "zh-TW",
];

describe("shopper language strings", () => {
  it.each(NEW_LANGUAGES)("provides complete non-English strings for %s", (language) => {
    const strings = uiStringsFor(language);
    expect.soft(strings.language).toBe(language);
    expect.soft(strings).not.toEqual(SPANISH);
    for (const key of Object.keys(ENGLISH) as (keyof typeof ENGLISH)[]) {
      expect.soft(strings).toHaveProperty(key);
      if (key === "language") continue;
      expect.soft(strings[key], key).toBeTypeOf("string");
      expect.soft(strings[key], key).toMatch(/^\S(?:[\s\S]*\S)?$/);
      expect.soft(strings[key], key).not.toBe(ENGLISH[key]);
    }
  });

  it.each([
    ["fr-FR", "fr"],
    ["fr-CA", "fr"],
    ["FR", "fr"],
    ["pt", "pt-BR"],
    ["pt-BR", "pt-BR"],
    ["pt-PT", "pt-BR"],
    ["zh", "zh-CN"],
    ["zh-CN", "zh-CN"],
    ["zh-Hans", "zh-CN"],
    ["zh-SG", "zh-CN"],
    ["zh-TW", "zh-TW"],
    ["zh-HK", "zh-TW"],
    ["zh-Hant", "zh-TW"],
    ["zh-Hant-TW", "zh-TW"],
    ["nb", "nb"],
    ["no", "nb"],
    ["nn", "nb"],
    ["nb-NO", "nb"],
    ["de-AT", "de"],
    ["ja-JP", "ja"],
    ["ko-KR", "ko"],
    ["id-ID", "id"],
    ["sv-SE", "sv"],
    ["da-DK", "da"],
    ["fi-FI", "fi"],
    ["nl-BE", "nl"],
    ["it-IT", "it"],
    ["tr-TR", "tr"],
    ["pl-PL", "pl"],
  ])("resolves %s to %s", (tag, language) => {
    expect(uiStringsFor(tag).language).toBe(language);
    expect(uiStringsFor(tag.toUpperCase())).toEqual(uiStringsFor(language));
  });

  it.each([
    undefined,
    "",
    "en",
    "en-GB",
    "ar",
    "ru",
    "he",
    "xx",
  ])("preserves the current English values for %s", (language) => {
    expect(uiStringsFor(language)).toEqual(ENGLISH);
  });

  it.each(["es", "es-MX"])("preserves the current Spanish values for %s", (language) => {
    expect(uiStringsFor(language)).toEqual(SPANISH);
  });

  it("gives all 18 languages distinct submit, products and soldOut triples", () => {
    const triples = ["en", "es", ...NEW_LANGUAGES].map((language) => {
      const { submit, products, soldOut } = uiStringsFor(language);
      return JSON.stringify([submit, products, soldOut]);
    });
    expect(new Set(triples).size).toBe(18);
  });

  it("words the traditional autocomplete header in English, Spanish and the English fallback", () => {
    expect(uiStringsFor("en").keepTyping).toBe("Keep typing");
    expect(uiStringsFor("es-MX").keepTyping).toBe("Sigue escribiendo");
    expect(uiStringsFor("xx").keepTyping).toBe("Keep typing");
  });

  it("words the traditional autocomplete header in every language, each differently", () => {
    const headers = ["en", "es", ...NEW_LANGUAGES].map(
      (language) => uiStringsFor(language).keepTyping,
    );
    expect(headers.every((header) => header.length > 0)).toBe(true);
    expect(new Set(headers).size).toBe(18);
  });
});

describe("multi_select list conjunctions", () => {
  it.each(["en", "es", ...NEW_LANGUAGES])("provides a non-empty and string for %s", (language) => {
    expect(uiStringsFor(language).and).toEqual(expect.any(String));
    expect(uiStringsFor(language).and.trim().length).toBeGreaterThan(0);
  });
});
