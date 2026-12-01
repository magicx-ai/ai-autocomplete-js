/*
 * Dev-only mock backend for the React playground.
 *
 * Installs a `fetch` interceptor that answers the SDK's `/suggest` calls with
 * canned responses in the real wire format, so the dropdown, pills, and
 * completed-param chips render deterministically WITHOUT a backend or an
 * API key. Enabled only when the page URL carries `?mock=1`, so the normal
 * playground (talking to localhost:8080) is untouched.
 *
 * Not shipped — this file lives in the playground app, never in the packages.
 */

interface WireOption {
  text: string;
  icon?: string;
  icon_svg?: string;
  image_url?: string;
  item_count?: number;
  is_tappable: boolean;
  kind: null;
}

interface Step {
  parameter: string;
  label: string;
  type?:
    | { kind: "date"; date_format: string }
    | { kind: "time" }
    | { kind: "multi_select" }
    | { kind: "location" };
  lead_in?: string;
  required: boolean;
  options: WireOption[];
}

const opt = (text: string, icon?: string): WireOption => ({
  text,
  icon,
  is_tappable: true,
  kind: null,
});

// An option the way the server sends it with icons on: `icon` is the icon's
// name and `icon_svg` its inline markup (stroke icons drawn in currentColor).
const svgOpt = (text: string, icon: string, paths: string): WireOption => ({
  text,
  icon,
  icon_svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`,
  is_tappable: true,
  kind: null,
});

// Picture URLs. `?imageDelay=<ms>` routes each one through the dev server's
// `/__slow-image` endpoint (vite.config.ts), which holds it back that long so
// the tile's loading placeholder stays on screen; `?imageDelay=fail` makes the
// picture fail, which leaves the placeholder up for good. The nonce defeats
// the image cache so every response shows its placeholder again.
let pictureNonce = 0;
function pictureUrl(text: string): string {
  const src = `https://picsum.photos/seed/${encodeURIComponent(text)}/80/80`;
  const delay = new URLSearchParams(window.location.search).get("imageDelay");
  if (!delay) return src;
  const params = new URLSearchParams({ delay, src, n: String(pictureNonce) });
  return `${window.location.origin}/__slow-image?${params}`;
}

// An option the way the server sends it with pictures and counts:
// `image_url` is the picture of the best-matching catalog item offering
// the option and `item_count` how many items offer it. The pictures are
// placeholder photos keyed on the option, so each row gets a stable one.
const picturedOpt = (text: string, itemCount: number): WireOption => ({
  text,
  image_url: pictureUrl(text),
  item_count: itemCount,
  is_tappable: true,
  kind: null,
});

// An option with a count but no picture (a catalog that was counted but
// carries no images).
const countedOpt = (text: string, icon: string, itemCount: number): WireOption => ({
  text,
  icon,
  item_count: itemCount,
  is_tappable: true,
  kind: null,
});

// A short interview. Each selection advances one step; option COUNT per step is
// chosen to exercise every layout rule (single column, 5-6 → two columns,
// 5-row mobile scroll), and some options are long phrases so a selected chip
// exercises wrapping / splitting in the input.
const MULTI_STEPS: Step[] = [
  {
    parameter: "stay",
    label: "stay",
    required: true,
    options: ["hotel", "villa", "apartment"].map((text) => opt(text)),
  },
  {
    parameter: "amenity",
    label: "amenities",
    required: true,
    type: { kind: "multi_select" },
    lead_in: "with",
    options: ["Pool", "Spa", "Gym", "Hot tub", "Parking", "Breakfast"].map((text) => opt(text)),
  },
  {
    parameter: "area",
    label: "area",
    required: true,
    options: ["Downtown", "Beach", "Airport"].map((text) => opt(text)),
  },
];

const STEPS: Step[] = [
  {
    parameter: "utility_type",
    label: "type",
    required: true,
    // 6 options → desktop two even columns, mobile 5 rows + scroll.
    options: [
      opt("calculation", "🧮"),
      opt("checklist", "✅"),
      opt("tracker", "📊"),
      opt("planner", "🗓️"),
      opt("form", "📝"),
      opt("reminder", "🔔"),
    ],
  },
  {
    parameter: "channel",
    label: "channel",
    required: true,
    // 6 options, every one with a server-style SVG icon → desktop two even
    // columns of icon rows: exercises the icon column in the two-column layout
    // (and the entrance rise alongside the icons). Kept short on purpose: the
    // grid only splits into two columns when its widest row fits in half its
    // width (planOptionsGrid), so a long option here would force one column.
    options: [
      svgOpt(
        "email newsletter",
        "mail",
        '<rect x="2" y="4" width="20" height="16" rx="2" /><path d="m2 7 10 7 10-7" />',
      ),
      svgOpt(
        "text message",
        "message",
        '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />',
      ),
      svgOpt(
        "phone call",
        "phone",
        '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />',
      ),
      svgOpt(
        "in-app notification",
        "bell",
        '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />',
      ),
      svgOpt(
        "social media post",
        "share",
        '<circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="m8.59 13.51 6.83 3.98" /><path d="m15.41 6.51-6.82 3.98" />',
      ),
      svgOpt(
        "printed flyer",
        "printer",
        '<path d="M6 9V2h12v7" /><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><rect x="6" y="14" width="12" height="8" />',
      ),
    ],
  },
  {
    parameter: "industry",
    label: "industry",
    required: true,
    // 18 options → a long single column: the list scrolls well past the
    // 4-row (web) / 5-row (mobile) cap, so the "more below" arrow shows —
    // and, with a product strip selected, sits on the strip's label row.
    // Each carries an item count (descending) and no picture: exercises the count column on its own.
    options: [
      countedOpt("education", "🎓", 1284),
      countedOpt("healthcare", "🩺", 973),
      countedOpt("retail", "🏪", 512),
      countedOpt("finance", "💼", 388),
      countedOpt("hospitality", "🏨", 240),
      countedOpt("software", "🚀", 197),
      countedOpt("real estate", "🏠", 151),
      countedOpt("manufacturing", "🏭", 96),
      countedOpt("media and entertainment", "🎬", 74),
      countedOpt("marketing agencies", "📣", 61),
      countedOpt("logistics", "🚚", 45),
      countedOpt("recruiting", "🧑‍💼", 32),
      countedOpt("non-profits", "🤝", 27),
      countedOpt("fitness and wellness", "🏋️", 18),
      countedOpt("food and beverage", "🍳", 12),
      countedOpt("travel", "✈️", 7),
      countedOpt("agriculture", "🌱", 3),
      countedOpt("pet care", "🐾", 1),
    ],
  },
  {
    parameter: "purpose",
    label: "purpose",
    required: true,
    // 4 long options → single column, tests option wrapping + long chips.
    options: [
      opt("that works out prices, budgets, and costs"),
      opt("that translates health and fitness data into useful numbers"),
      opt("that solves time, distance, and travel questions"),
      opt("that keeps a running total for you"),
    ],
  },
  {
    // A date parameter. Note the options: the server still sends some for a
    // date, and they are exactly what the SDK has to ignore in favour of the
    // calendar.
    parameter: "end_date",
    label: "end date",
    required: true,
    type: { kind: "date", date_format: "YYYY-MM-DD" },
    options: [opt("today"), opt("tomorrow"), opt("next week")],
  },
  {
    // A time parameter. As for the date, the server's options are never shown
    // — the time wheel replaces them — but the middle one picks where the
    // wheel opens (9:00 AM here).
    parameter: "reminder_time",
    label: "reminder time",
    required: true,
    type: { kind: "time" },
    lead_in: "at",
    options: [opt("8 AM"), opt("9 AM"), opt("6 PM")],
  },
  {
    // A location parameter with nothing behind it: no options, so the SDK
    // shows its location search field, which this mock answers from PLACES
    // below (`/api/locations/autocomplete`).
    parameter: "meeting_place",
    label: "meeting place",
    required: false,
    type: { kind: "location" },
    lead_in: "in",
    options: [],
  },
  {
    parameter: "cadence",
    label: "cadence",
    required: false,
    // 5 options → desktop two columns (3 + 2), mobile 5 rows.
    options: [
      opt("with a small nudge every day", "⏰"),
      opt("with one session each week", "📅"),
      opt("with guidance on demand", "🎯"),
      opt("with a nightly recap", "🌙"),
      opt("with continuous check-ins", "🔁"),
    ],
  },
  {
    parameter: "audience",
    label: "audience",
    required: false,
    // 4 options → single column, each with a server-style SVG icon; the last
    // is long enough to wrap, so the icon's hanging indent gets exercised.
    options: [
      svgOpt(
        "just me",
        "user",
        '<circle cx="12" cy="8" r="5" /><path d="M20 21a8 8 0 0 0-16 0" />',
      ),
      svgOpt(
        "my team",
        "users",
        '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />',
      ),
      svgOpt(
        "the public",
        "globe",
        '<circle cx="12" cy="12" r="10" /><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" /><path d="M2 12h20" />',
      ),
      svgOpt(
        "everyone in my organization, plus the partners and contractors we work with",
        "building",
        '<rect x="4" y="2" width="16" height="20" rx="2" /><path d="M9 22v-4h6v4" /><path d="M8 6h.01M16 6h.01M12 6h.01M12 10h.01M12 14h.01M16 10h.01M16 14h.01M8 10h.01M8 14h.01" />',
      ),
    ],
  },
  {
    parameter: "style",
    label: "style",
    required: false,
    // 9 options → single column, scrolls on web (4 rows) and mobile (5 rows):
    // exercises the "more below" arrow. Every option carries a picture and a
    // count → the thumbnail rows, the taller visible-rows cap they get, and
    // the count at the trailing edge; the last is long enough to wrap beside
    // its tile.
    options: [
      picturedOpt("minimal", 24),
      picturedOpt("playful", 19),
      picturedOpt("corporate", 15),
      picturedOpt("retro", 11),
      picturedOpt("neon", 8),
      picturedOpt("hand-drawn", 6),
      picturedOpt("editorial", 4),
      picturedOpt("brutalist", 2),
      picturedOpt("pastel, with soft gradients and rounded corners throughout", 1),
    ],
  },
];

// `?scenario=shoes`: answers that share text with earlier answers or with the
// lead-in. "m" is a size, a width and the first letter of "mesh", "merino
// wool", "microfiber" and "midnight"; "mesh black" starts with a material; and
// the lead-in "Women's" contains an "m". Every chip must stay on its own
// answer. Half the materials carry a picture, so the text-only rows between
// them show whether they sit flush left.
const SHOE_STEPS: Step[] = [
  {
    parameter: "size",
    label: "size",
    required: true,
    options: [opt("xs"), opt("s"), opt("m"), opt("l"), opt("xl")],
  },
  {
    parameter: "material",
    label: "material",
    required: true,
    options: [
      { ...opt("mesh"), image_url: pictureUrl("mesh") },
      opt("merino wool"),
      { ...opt("leather"), image_url: pictureUrl("leather") },
      opt("microfiber"),
    ],
  },
  {
    parameter: "width",
    label: "width",
    required: true,
    options: [opt("m"), opt("w"), opt("extra wide")],
  },
  {
    parameter: "color",
    label: "color",
    required: true,
    options: [opt("mesh black"), opt("midnight"), opt("red"), opt("m")],
  },
];

interface WireCompleted {
  placeholder: string;
  parameter: string;
  text?: string;
  kind: null;
}

function buildResponse(body: {
  data?: { raw_query?: string; completed_params?: WireCompleted[] };
}) {
  const data = body.data ?? {};
  const rawQuery = data.raw_query ?? "";
  const completed = (data.completed_params ?? []).filter((p) => p.text !== "skipped");
  const shoes = new URLSearchParams(window.location.search).get("scenario") === "shoes";
  const multi = new URLSearchParams(window.location.search).get("mock") === "multi";
  const answered = new Set((data.completed_params ?? []).map((param) => param.parameter));
  const step = multi
    ? MULTI_STEPS.find((suggestion) => !answered.has(suggestion.parameter))
    : (shoes ? SHOE_STEPS : STEPS)[completed.length];

  // Echo completed params only. We deliberately do NOT emit an in-progress
  // trailing token: without server-side query parsing here, a naive one would
  // filter every option out client-side. The editor renders its own chips from
  // client state; option filtering while typing isn't needed for the demo.
  const input = completed.map((p) => ({
    parameter: p.parameter,
    text: p.text ?? "",
    state: "completed" as const,
  }));

  const suggestions = step
    ? [
        {
          parameter: step.parameter,
          text: step.label,
          required: step.required,
          options: step.options,
          ...(step.type ? { type: step.type } : {}),
          ...(step.lead_in ? { lead_in: step.lead_in } : {}),
        },
      ]
    : [];
  // The starting state carries a server lead-in placeholder, as the real
  // backend does ("Create a" → the first param). Exercises the typewriter.
  if (completed.length === 0 && rawQuery.trim() === "") {
    suggestions.unshift({
      parameter: "placeholder",
      text: multi ? "Find a" : shoes ? "Women's shoes in" : "Create a",
      required: true,
      options: [],
    });
  }

  return {
    data: {
      raw_query: rawQuery,
      input,
      suggestions,
      is_ready: !step,
    },
    // The mock answers the location search below.
    meta: {
      request_id: "mock",
      request_at: new Date().toISOString(),
    },
  };
}

/** What the mock location search knows. */
const PLACES = [
  { id: "p-seattle", name: "Seattle", secondary: "WA, USA" },
  { id: "p-seaside", name: "Seaside", secondary: "OR, USA" },
  { id: "p-sea-cliff", name: "Sea Cliff", secondary: "NY, USA" },
  { id: "p-seatac", name: "SeaTac", secondary: "WA, USA" },
  {
    id: "p-seattle-center",
    name: "Seattle Center",
    secondary: "305 Harrison St, Seattle, WA, USA",
  },
  { id: "p-san-francisco", name: "San Francisco", secondary: "CA, USA" },
  { id: "p-san-diego", name: "San Diego", secondary: "CA, USA" },
  { id: "p-santiago", name: "Santiago", secondary: "Chile" },
  { id: "p-portland-or", name: "Portland", secondary: "OR, USA" },
  { id: "p-portland-me", name: "Portland", secondary: "ME, USA" },
  { id: "p-london", name: "London", secondary: "UK" },
  { id: "p-lisbon", name: "Lisbon", secondary: "Portugal" },
];

function searchPlaces(query: string) {
  const q = query.trim().toLowerCase();
  return PLACES.filter(
    (p) =>
      p.name
        .toLowerCase()
        .split(/\s+/)
        .some((word) => word.startsWith(q)) || p.name.toLowerCase().startsWith(q),
  ).slice(0, 5);
}

export function installMockBackend() {
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/locations/autocomplete")) {
      let query = "";
      try {
        query = JSON.parse((init?.body as string) ?? "{}").query ?? "";
      } catch {
        query = "";
      }
      // A little latency, so the loading state shows.
      await new Promise((r) => setTimeout(r, 250));
      return new Response(JSON.stringify({ places: searchPlaces(query) }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("suggest")) {
      let body: { data?: { raw_query?: string; completed_params?: WireCompleted[] } } = {};
      try {
        body = JSON.parse((init?.body as string) ?? "{}");
      } catch {
        body = {};
      }
      pictureNonce += 1;
      const payload = buildResponse(body);
      // `?pictures=1` gives every option a picture, so the image tiles (and
      // their loading placeholder) can be checked from the first question.
      // `?pictures=some` pictures every other option, mixing picture rows
      // with icon-only rows in one grid (their alignment). `?pictures=mixed`
      // cycles rows through picture / icon / neither, so all three kinds share
      // one grid (pair it with the "channel" step, whose rows all have icons).
      const pictures = new URLSearchParams(window.location.search).get("pictures");
      if (pictures === "mixed") {
        for (const sg of payload.data.suggestions) {
          // Copies: the fixtures are shared across requests.
          sg.options = sg.options.map((o, i) => {
            if (i % 3 === 0) return { ...o, image_url: pictureUrl(o.text) };
            if (i % 3 === 2) return { ...o, icon: undefined, icon_svg: undefined };
            return o;
          });
        }
      } else if (pictures !== null) {
        for (const sg of payload.data.suggestions) {
          sg.options.forEach((o, i) => {
            if (!o.image_url && (pictures !== "some" || i % 2 === 0)) {
              o.image_url = pictureUrl(o.text);
            }
          });
        }
      }
      // A little latency so the loading skeleton → options hand-off is visible.
      // `?latency=<ms>` stretches it to inspect the loading state.
      const latency = Number(new URLSearchParams(window.location.search).get("latency") ?? 350);
      await new Promise((r) => setTimeout(r, Number.isFinite(latency) ? latency : 350));
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return realFetch(input, init);
  };
  // biome-ignore lint/suspicious/noConsole: dev harness
  console.info("[playground] mock backend installed (?mock=1)");
}
