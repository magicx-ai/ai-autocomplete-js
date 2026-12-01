/**
 * Playground-only mock backend, enabled with `?mock=date`.
 *
 * The datepicker triggers off a suggestion whose `type` names a date, and the
 * time wheel off one whose `type` is `time`, and its location search off a
 * `location` one with no options. This patches `window.fetch` for the suggest
 * endpoint (and its sibling location search) and replays a scripted
 * conversation that reaches a date on the second turn, a time on the third
 * and a place on the fourth.
 *
 * Deliberately confined to `apps/`: it changes nothing about how the SDK is
 * resolved or built, so the playground still exercises the published `dist/`
 * exactly as a consumer would. Delete the flag and the playground is unchanged.
 */

interface MockSuggestion {
  parameter: string;
  text: string;
  type?: { kind: "date"; date_format: string } | { kind: "time" } | { kind: "location" };
  lead_in?: string;
  required: boolean;
  options?: { text: string; is_tappable: boolean; kind: null }[];
}

const opt = (text: string) => ({ text, is_tappable: true, kind: null });

const PLACEHOLDER: MockSuggestion = {
  parameter: "placeholder",
  text: "Schedule a",
  required: false,
};

const TASK: MockSuggestion = {
  parameter: "task",
  text: "task",
  required: true,
  options: [opt("campaign"), opt("report"), opt("reminder"), opt("sync")],
};

/**
 * Note the options: the server still sends some for a date parameter. They are
 * exactly what the SDK has to ignore — and typing "today" must still reach the
 * network rather than being swallowed by the filter-zone gate, so leaving them
 * in is the point.
 */
const DUE_DATE: MockSuggestion = {
  parameter: "end_date",
  text: "end date",
  required: true,
  type: { kind: "date", date_format: "YYYY-MM-DD" },
  options: [opt("today"), opt("tomorrow"), opt("next week")],
};

/**
 * A time parameter. Its options are never shown either — the time wheel
 * replaces them — but the middle one picks where the wheel opens.
 */
const DUE_TIME: MockSuggestion = {
  parameter: "due_time",
  text: "due time",
  required: true,
  type: { kind: "time" },
  lead_in: "at",
  options: [opt("9 AM"), opt("noon"), opt("5 PM")],
};

/** A location with nothing behind it: no options, so the SDK shows its search field. */
const VENUE: MockSuggestion = {
  parameter: "venue",
  text: "venue",
  required: true,
  type: { kind: "location" },
  lead_in: "in",
  options: [],
};

/** What the mock location search knows. */
const PLACES = [
  { id: "p-seattle", name: "Seattle", secondary: "WA, USA" },
  { id: "p-seaside", name: "Seaside", secondary: "OR, USA" },
  { id: "p-seatac", name: "SeaTac", secondary: "WA, USA" },
  { id: "p-san-francisco", name: "San Francisco", secondary: "CA, USA" },
  { id: "p-portland-or", name: "Portland", secondary: "OR, USA" },
  { id: "p-portland-me", name: "Portland", secondary: "ME, USA" },
  { id: "p-london", name: "London", secondary: "UK" },
];

const PRIORITY: MockSuggestion = {
  parameter: "priority",
  text: "priority",
  required: true,
  options: [opt("low"), opt("normal"), opt("urgent")],
};

function scriptFor(completedCount: number): MockSuggestion[] {
  if (completedCount === 0) return [PLACEHOLDER, TASK];
  if (completedCount === 1) return [DUE_DATE];
  if (completedCount === 2) return [DUE_TIME];
  if (completedCount === 3) return [VENUE];
  if (completedCount === 4) return [PRIORITY];
  return [];
}

/**
 * Finds a date the user typed in prose and reports it the way the server would:
 * the literal span, `source: "identified"`, its value `type`, no normalized
 * value.
 */
function identifiedDateIn(rawQuery: string): unknown[] {
  const m =
    /\b((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}(?:st|nd|rd|th)?)/i.exec(
      rawQuery,
    );
  if (!m) return [];
  return [
    {
      parameter: "travel_date",
      text: m[1],
      state: "completed",
      source: "identified",
      type: { kind: "date", date_format: "YYYY-MM-DD" },
    },
  ];
}

export function installDateMock(endpoint: string): void {
  const realFetch = window.fetch.bind(window);
  const target = endpoint.replace(/\/$/, "");

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/locations/autocomplete")) {
      const query = String(JSON.parse(String(init?.body ?? "{}"))?.query ?? "").toLowerCase();
      await new Promise((r) => setTimeout(r, 250));
      const places = PLACES.filter((p) => p.name.toLowerCase().startsWith(query)).slice(0, 5);
      return new Response(JSON.stringify({ places }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (!url.replace(/\/$/, "").startsWith(target)) return realFetch(input, init);

    const body = JSON.parse(String(init?.body ?? "{}"));
    const completed: unknown[] = body?.data?.completed_params ?? [];
    // Latency so the loading skeleton and the debounce are both visible.
    await new Promise((r) => setTimeout(r, 250));

    return new Response(
      JSON.stringify({
        data: {
          raw_query: body?.data?.raw_query ?? "",
          // Mark a date the user wrote in their own words, the way the server
          // does — the literal text, with no normalized value alongside it.
          input: identifiedDateIn(String(body?.data?.raw_query ?? "")),
          suggestions: scriptFor(completed.length),
          is_ready: completed.length >= 5,
        },
        meta: {
          request_id: `mock-${completed.length}`,
          request_at: new Date().toISOString(),
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };
}
