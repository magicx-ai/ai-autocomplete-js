import type { APIConfig, SuggestionOption } from "../shared-types";
import { DEFAULT_SUGGEST_ENDPOINT } from "../utils/auth";

/**
 * Metadata key that carries the provider's place ID on an answer picked from
 * the location search, as `{ id, name }`. A typed answer (Enter with no result
 * highlighted) carries none: it names no place the provider knows.
 */
export const LOCATION_META_KEY = "aiaPlace";

/** Shortest phrase the location search sends; shorter ones list nothing. */
export const LOCATION_MIN_QUERY = 2;

/** How long typing must pause before the location search is asked. */
export const LOCATION_DEBOUNCE_MS = 250;

/**
 * Words that start a place name ("san" in "San Francisco"): when one comes
 * right before the last typed word, both go to the location search.
 */
const PLACE_START_WORDS: ReadonlySet<string> = new Set(
  "new san los las santa saint st fort port north south east west lake mount el la rio de palm long grand cape salt hong".split(
    " ",
  ),
);

/**
 * Words that end a place name ("beach" in "Miami Beach"): when the last typed
 * word is one, the word before it goes to the location search too.
 */
const PLACE_END_WORDS: ReadonlySet<string> = new Set(
  "city beach springs falls island park heights valley bay".split(" "),
);

/**
 * Joining words that never start a place name ("in", "at", "off"): the location
 * search drops them from the front of what it is sent, so "dropping off in"
 * searches nothing yet and "to the beach" searches "beach".
 */
const JOINING_WORDS: ReadonlySet<string> = new Set(
  "a an the in at to off on of from for by near into onto around via toward towards up out and or with within".split(
    " ",
  ),
);

/**
 * What the location search gets from the text typed in the input: only the
 * last word, since the words before it are usually joining words ("going to
 * paris" → "paris"). Two words when the one before the last starts a place
 * name ("to san fran" → "san fran") or the last one ends a place name ("miami
 * beach"), three when a start word and an end word frame the last two ("new
 * york city"). A wrong guess is fixed by typing in the search field itself.
 *
 * The word lists are English-first whatever the `language` option says, so
 * other languages mostly get the last word alone (and "la" / "de" may pull in a
 * joining word: "viajar a la playa" → "la playa"). A language written without
 * spaces (Chinese, Japanese) has no word to cut, so the whole phrase is
 * searched. The field is the fallback. Joining words at the front are dropped
 * ("dropping off in" → "", "to the beach" → "beach").
 */
export function locationQueryFromTyped(typed: string): string {
  const words = placeWordsFromTyped(typed);
  while (words.length > 0 && JOINING_WORDS.has(words[0].toLowerCase().replace(/[.,]+$/, ""))) {
    words.shift();
  }
  return words.join(" ");
}

function placeWordsFromTyped(typed: string): string[] {
  const words = typed.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  // Trailing punctuation ends the sentence, not the place ("to paris," → "paris").
  const last = words[words.length - 1].replace(/[.,]+$/, "");
  if (!last) return [];
  const before = words.length > 1 ? words[words.length - 2] : undefined;
  const third = words.length > 2 ? words[words.length - 3] : undefined;
  const bare = (word: string) => word.toLowerCase().replace(/[.,]+$/, "");
  // A start word two back and an end word last frame a three-word name
  // ("new york city", "salt lake city").
  if (before && third && PLACE_START_WORDS.has(bare(third)) && PLACE_END_WORDS.has(bare(last))) {
    return [third, before, last];
  }
  if (before && (PLACE_START_WORDS.has(bare(before)) || PLACE_END_WORDS.has(bare(last)))) {
    return [before, last];
  }
  return [last];
}

/** One place the location search returned. */
export interface LocationPlace {
  /** The provider's place ID. */
  id: string;
  /** What the place is called: "Seattle", "1600 Pennsylvania Ave NW". */
  name: string;
  /** Where it is: "WA, USA". Absent when the provider gave none. */
  secondary?: string;
}

/**
 * Where the location search stands for the active location pill.
 *
 * - `idle` — nothing to search yet (the phrase is shorter than
 *   `LOCATION_MIN_QUERY`).
 * - `loading` — a search for `query` is pending or in flight.
 * - `done` — `places` answers `query` (possibly empty).
 * - `error` — the search failed; `places` is empty and Enter still answers
 *   with the typed text.
 * - `unavailable` — no search: the server's location search route answered
 *   404 (it has none), or the consumer set `locationSearch: false`. The field
 *   only takes typed text.
 */
export type LocationStatus = "idle" | "loading" | "done" | "error" | "unavailable";

/**
 * What a location pill's search field shows. Derived; null unless
 * `activeFormatType` is `"location"`.
 */
export interface LocationView {
  /** The text in the search field. */
  query: string;
  places: LocationPlace[];
  status: LocationStatus;
  /** Index into `places` that Enter answers with, or -1 for the typed text. */
  highlighted: number;
}

/**
 * How a picked place reads in the input: its name, then the first part of
 * where it is, so two Portlands stay apart ("Portland, OR", "Portland, ME").
 */
export function formatPlace(place: LocationPlace): string {
  const region = place.secondary?.split(",")[0]?.trim();
  return region ? `${place.name}, ${region}` : place.name;
}

/** Lowercase, accents and extra spaces dropped: how typed words meet a place name. */
function comparable(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Whether the typed words name `place` exactly: its whole name, or what a
 * pair of brackets in it holds ("sfo" for "San Francisco International
 * Airport (SFO)"). Capitals and accents don't count.
 */
export function placeMatchesTyped(place: LocationPlace, typed: string): boolean {
  const words = comparable(typed);
  if (!words) return false;
  if (comparable(place.name) === words) return true;
  for (const [, inner] of place.name.matchAll(/\(([^()]*)\)/g)) {
    if (comparable(inner) === words) return true;
  }
  return false;
}

/**
 * How many characters at the end of `typed` are words that name the place a
 * location option carries (see `placeMatchesTyped`), so the place replaces
 * them: "car to sfo" picking the airport reads "car to San Francisco
 * International Airport (SFO), CA", not "car to sfo San Francisco…". A comma
 * or period after those words goes with them. 0 for an option that is no
 * picked place, or when no trailing words name it.
 */
export function placeNameOverlap(typed: string, option: SuggestionOption): number {
  const place = option.metadata?.[LOCATION_META_KEY] as { name?: unknown } | undefined;
  if (typeof place?.name !== "string") return 0;
  const named = { id: "", name: place.name };
  const words = [...typed.matchAll(/\S+/g)];
  for (const word of words) {
    const start = word.index ?? 0;
    const candidate = typed
      .slice(start)
      .trim()
      .replace(/[.,]+$/, "");
    if (placeMatchesTyped(named, candidate)) return typed.length - start;
  }
  return 0;
}

/**
 * The option a location answer commits through `selectOption`: a picked place
 * carries its ID in metadata; a typed answer is just its text.
 */
export function buildLocationOption(answer: LocationPlace | string): SuggestionOption {
  if (typeof answer === "string") return { text: answer, is_tappable: true, kind: null };
  return {
    text: formatPlace(answer),
    is_tappable: true,
    kind: null,
    metadata: { [LOCATION_META_KEY]: { id: answer.id, name: answer.name } },
  };
}

/**
 * The location search endpoint for an API config: `apiConfig.locationEndpoint`
 * when set, else the `/suggest` endpoint's sibling `/locations/autocomplete`.
 * Null when the suggest endpoint doesn't end in `/suggest` (a consumer proxy
 * with its own path) and no location endpoint was given — the field then only
 * takes typed text.
 */
export function locationEndpointFor(apiConfig?: APIConfig): string | null {
  if (apiConfig?.locationEndpoint) return apiConfig.locationEndpoint;
  const suggest = apiConfig?.endpoint ?? DEFAULT_SUGGEST_ENDPOINT;
  // Split at the first "?" only: `split("?", 2)` would drop anything after a
  // second one.
  const at = suggest.indexOf("?");
  const path = at < 0 ? suggest : suggest.slice(0, at);
  const query = at < 0 ? "" : suggest.slice(at + 1);
  if (!/\/suggest\/?$/.test(path)) return null;
  const sibling = path.replace(/\/suggest\/?$/, "/locations/autocomplete");
  return query ? `${sibling}?${query}` : sibling;
}

/** Reads a place list off the wire, dropping entries without an ID or a name. */
export function parsePlaces(body: unknown): LocationPlace[] {
  const raw = (body as { places?: unknown } | null)?.places;
  if (!Array.isArray(raw)) return [];
  const places: LocationPlace[] = [];
  for (const entry of raw) {
    const { id, name, secondary } = (entry ?? {}) as Record<string, unknown>;
    if (typeof id !== "string" || !id || typeof name !== "string" || !name.trim()) continue;
    places.push({
      id,
      name: name.trim(),
      ...(typeof secondary === "string" && secondary.trim() ? { secondary: secondary.trim() } : {}),
    });
  }
  return places;
}
