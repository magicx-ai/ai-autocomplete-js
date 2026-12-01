/** Playground-only conversation for ?mock=multi. */
export function installMultiMock(endpoint: string): void {
  const realFetch = window.fetch.bind(window);
  const target = endpoint.replace(/\/$/, "");
  const option = (text: string) => ({ text, is_tappable: true, kind: null });
  const steps = [
    {
      parameter: "stay",
      text: "stay",
      required: true,
      options: ["hotel", "villa", "apartment"].map(option),
    },
    {
      parameter: "amenity",
      text: "amenities",
      required: true,
      type: { kind: "multi_select" },
      lead_in: "with",
      options: ["Pool", "Spa", "Gym", "Hot tub", "Parking", "Breakfast"].map(option),
    },
    {
      parameter: "area",
      text: "area",
      required: true,
      options: ["Downtown", "Beach", "Airport"].map(option),
    },
  ];
  window.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.replace(/\/$/, "").startsWith(target)) return realFetch(input, init);
    const body = JSON.parse(String(init?.body ?? "{}"));
    const completed: { parameter: string }[] = body.data?.completed_params ?? [];
    const answered = new Set(completed.map((param) => param.parameter));
    const step = steps.find((suggestion) => !answered.has(suggestion.parameter));
    const suggestions = step ? [step] : [];
    if (completed.length === 0)
      suggestions.unshift({
        parameter: "placeholder",
        text: "Find a",
        required: false,
        options: [],
      });
    await new Promise((resolve) => setTimeout(resolve, 250));
    return new Response(
      JSON.stringify({
        data: { raw_query: body.data?.raw_query ?? "", input: [], suggestions, is_ready: !step },
        meta: { request_id: "mock-multi", request_at: new Date().toISOString() },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };
}
