// @ts-expect-error The playground has no @types/node. The plugin runs only in the Vite dev server.
import { request as httpsRequest } from "node:https";
import type { Plugin } from "vite";

/**
 * Dev-only option previews. Set PREVIEW_DEMO_ID (a dev demo id) and
 * GOOGLE_API_KEY to turn it on.
 *
 * POST /api/suggest goes to the dev backend with a demo token. Each tappable
 * option in the response gets an `image_url` that points at /__preview. The
 * image is made when the browser loads that URL, so `/suggest` stays as fast
 * as before and the SDK shows its placeholder until the picture arrives.
 *
 * Picture chain: the first round draws "subject + option" from text. Each
 * later round edits the picture of the options the user already tapped, and
 * changes only the new option. So a tapped preview stays as it is and the
 * next options add one change to it.
 */

const SETTLE_MS = 600;
// Only the active question's options are on screen, so only they load.
const MAX_PREVIEWS_PER_QUESTION = 6;
const MAX_PARALLEL_GENERATIONS = 8;
const GEMINI_TIMEOUT_MS = 60_000;
const PLACEHOLDER = /\{\{[^}]+\}\}/;

interface PreviewEnv {
  demoId: string;
  upstream: string;
  googleApiKey: string;
  model: string;
}

/** A picture is the subject text plus the changes applied to it, in order. */
interface Chain {
  subject: string;
  changes: string[];
}

interface WireOption {
  text: string;
  is_tappable?: boolean;
  image_url?: string;
  parameter?: string;
}

interface WireSuggestion {
  parameter: string;
  options?: WireOption[];
}

interface WireCompletedParam {
  placeholder: string;
  parameter: string;
  text?: string;
}

// Connect types are not available here (no @types/node in the playground).
type Request = AsyncIterable<Uint8Array> & {
  url?: string;
  method?: string;
  on(event: "close", listener: () => void): void;
};
type Response = {
  statusCode: number;
  writableEnded: boolean;
  setHeader(name: string, value: string): void;
  end(body?: string | Uint8Array): void;
};

export function optionPreview(env: Record<string, string>): Plugin {
  const previewEnv: PreviewEnv = {
    demoId: env.PREVIEW_DEMO_ID ?? "",
    upstream: env.PREVIEW_UPSTREAM ?? "https://dev-api.ai-autocomplete.com",
    googleApiKey: env.GOOGLE_API_KEY ?? "",
    model: env.PREVIEW_MODEL ?? "gemini-3.1-flash-lite-image",
  };
  return {
    name: "playground-option-preview",
    configureServer(server) {
      if (!previewEnv.demoId || !previewEnv.googleApiKey) return;
      const previews = new PreviewStore(previewEnv);
      const tokens = new DemoTokens(previewEnv);
      const prefetch = new Prefetch(previews);
      server.middlewares.use("/api/suggest", (req, res, next) => {
        const request = req as unknown as Request;
        if (request.method !== "POST") return next();
        void proxySuggest(
          request,
          res as unknown as Response,
          previewEnv,
          tokens,
          previews,
          prefetch,
        ).catch((error) => fail(res as unknown as Response, 502, String(error)));
      });
      server.middlewares.use("/__preview", (req, res) => {
        void servePreview(req as unknown as Request, res as unknown as Response, previews).catch(
          (error) => fail(res as unknown as Response, 502, String(error)),
        );
      });
    },
  };
}

async function proxySuggest(
  req: Request,
  res: Response,
  env: PreviewEnv,
  tokens: DemoTokens,
  previews: PreviewStore,
  prefetch: Prefetch,
) {
  const body = new TextDecoder().decode(await readBody(req));
  const upstream = await fetch(`${env.upstream}/api/suggest`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${await tokens.get()}`,
    },
    body,
  });
  const payload = await upstream.json();
  if (upstream.ok) {
    const request = JSON.parse(body);
    const firstQuestion = attachPreviews(previews, request.data, payload.data);
    // biome-ignore lint/suspicious/noConsole: dev server log
    console.log(
      `[preview] suggest "${request.data.raw_query}" -> ${firstQuestion.length} previews`,
    );
    prefetch.schedule(request.meta?.session_id ?? "", firstQuestion);
  }
  res.statusCode = upstream.status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(payload));
}

/**
 * Keeps each question's first tappable options and gives each one an
 * image_url that previews the chain plus that option. The SDK draws pictures
 * only when every tappable option has one, so the rest are dropped.
 * Returns the chains of the first question, which the dropdown shows.
 */
function attachPreviews(
  previews: PreviewStore,
  request: { raw_query: string; completed_params?: WireCompletedParam[] },
  response: { suggestions?: WireSuggestion[] },
): Chain[] {
  const firstQuestion: Chain[] = [];
  const chain = previews.reuseSubject(
    currentChain(request.raw_query, request.completed_params ?? []),
  );

  for (const [index, suggestion] of (response.suggestions ?? []).entries()) {
    const options = suggestion.options ?? [];
    const kept = options.filter((option) => option.is_tappable).slice(0, MAX_PREVIEWS_PER_QUESTION);
    suggestion.options = options.filter((option) => !option.is_tappable || kept.includes(option));
    for (const option of kept) {
      if (option.image_url) continue;
      const change = describeChange(option.parameter ?? suggestion.parameter, option.text);
      const optionChain: Chain = { subject: chain.subject, changes: [...chain.changes, change] };
      option.image_url = `/__preview?chain=${encodeURIComponent(JSON.stringify(optionChain))}`;
      if (index === 0) firstQuestion.push(optionChain);
    }
  }
  return firstQuestion;
}

/**
 * Starts the first question's pictures on the server once the typing settles.
 * The browser asks for images a few at a time, so waiting for its requests
 * would make the pictures one after another instead of in parallel. A newer
 * /suggest in the same session cancels the wait.
 */
class Prefetch {
  private timers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(private previews: PreviewStore) {}

  schedule(sessionId: string, chains: Chain[]) {
    clearTimeout(this.timers.get(sessionId));
    this.timers.set(
      sessionId,
      setTimeout(() => {
        this.timers.delete(sessionId);
        for (const chain of chains) {
          this.previews.picture(chain).catch(() => {
            // servePreview reports the failure when the browser asks for it.
          });
        }
      }, SETTLE_MS),
    );
  }
}

/**
 * The subject is all typed text without the answers. Each answered parameter,
 * in query order, is one change. The subject can be empty: a user can tap a
 * starting option before typing anything.
 */
function currentChain(rawQuery: string, completedParams: WireCompletedParam[]): Chain {
  const subject = rawQuery.split(PLACEHOLDER).join(" ").replace(/\s+/g, " ").trim();
  const answered = completedParams
    .filter((param) => param.text && param.text !== "skipped")
    .map((param) => ({ param, at: rawQuery.indexOf(param.placeholder) }))
    .filter(({ at }) => at >= 0)
    .sort((a, b) => a.at - b.at);
  return {
    subject,
    changes: answered.map(({ param }) => describeChange(param.parameter, param.text ?? "")),
  };
}

/** Lowercase, so a tap the SDK sends back capitalized still finds its picture. */
function describeChange(parameter: string, text: string): string {
  return `${parameter}: ${text}`.toLowerCase();
}

async function servePreview(req: Request, res: Response, previews: PreviewStore) {
  const params = new URL(req.url ?? "", "http://localhost").searchParams;
  const chain = JSON.parse(params.get("chain") ?? "null") as Chain | null;
  if (!chain || chain.changes.length === 0) return fail(res, 400, "bad chain");

  // Wait for the typing to settle. A dropdown that moved on has dropped
  // this image request, so nothing is generated for it.
  let isClosed = false;
  req.on("close", () => {
    isClosed = true;
  });
  if (!previews.has(chain)) {
    await sleep(SETTLE_MS);
    if (isClosed) return;
  }
  const png = await previews.picture(chain);
  if (res.writableEnded) return;
  res.statusCode = 200;
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.end(png);
}

/** Makes each chain's picture once and keeps it, so a tapped preview is the next base. */
class PreviewStore {
  private pictures = new Map<string, Promise<Uint8Array>>();
  private running = 0;
  private waiting: Array<() => void> = [];

  constructor(private env: PreviewEnv) {}

  /**
   * A tap changes the typed subject: the SDK types joining words ("in an")
   * before the answer, or the answer replaces the last typed word ("chef").
   * The picture the user tapped is kept under the first subject, so reuse it
   * when the answers are the same and the subjects differ only by joining
   * words at the end. New typed content gets a new picture.
   */
  reuseSubject(chain: Chain): Chain {
    if (chain.changes.length === 0) return chain;
    const changes = JSON.stringify(chain.changes);
    const typed = chain.subject.toLowerCase();
    for (const key of this.pictures.keys()) {
      const known = JSON.parse(key) as Chain;
      const isSameAnswers = JSON.stringify(known.changes) === changes;
      const knownSubject = known.subject.toLowerCase();
      const isSameSubject = differsByJoiningWords(typed, knownSubject);
      if (isSameAnswers && isSameSubject) {
        return { subject: known.subject, changes: chain.changes };
      }
    }
    return chain;
  }

  has(chain: Chain): boolean {
    return this.pictures.has(chainKey(chain));
  }

  picture(chain: Chain): Promise<Uint8Array> {
    const key = chainKey(chain);
    const known = this.pictures.get(key);
    if (known) return known;
    const made = this.make(chain);
    this.pictures.set(key, made);
    made.catch(() => this.pictures.delete(key));
    return made;
  }

  private async make(chain: Chain): Promise<Uint8Array> {
    const change = chain.changes[chain.changes.length - 1];
    if (chain.changes.length === 1) {
      return this.limited(() =>
        generate(
          this.env,
          `${[chain.subject, change].filter(Boolean).join(". ")}. Square image, full bleed, no text.`,
        ),
      );
    }
    const base = await this.picture({
      subject: chain.subject,
      changes: chain.changes.slice(0, -1),
    });
    return this.limited(() =>
      generate(
        this.env,
        `Keep this image exactly as it is: same subject, pose, composition, background and style. Change only this: ${change}.`,
        base,
      ),
    );
  }

  private async limited<T>(task: () => Promise<T>): Promise<T> {
    if (this.running >= MAX_PARALLEL_GENERATIONS) {
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    }
    this.running++;
    try {
      return await task();
    } finally {
      this.running--;
      this.waiting.shift()?.();
    }
  }
}

const MAX_JOINING_WORDS = 2;

function differsByJoiningWords(first: string, second: string): boolean {
  const [shorter, longer] = first.length <= second.length ? [first, second] : [second, first];
  if (!shorter || !longer.startsWith(shorter)) return false;
  const extraWords = longer.slice(shorter.length).trim().split(" ").filter(Boolean);
  return extraWords.length <= MAX_JOINING_WORDS;
}

function chainKey(chain: Chain): string {
  return JSON.stringify(chain);
}

/** The model sometimes answers with no image (NO_IMAGE), so it gets one more try. */
async function generate(env: PreviewEnv, prompt: string, base?: Uint8Array): Promise<Uint8Array> {
  try {
    return await generateOnce(env, prompt, base);
  } catch {
    return generateOnce(env, prompt, base);
  }
}

async function generateOnce(
  env: PreviewEnv,
  prompt: string,
  base?: Uint8Array,
): Promise<Uint8Array> {
  const parts: unknown[] = [];
  if (base) parts.push({ inlineData: { mimeType: "image/png", data: toBase64(base) } });
  parts.push({ text: prompt });
  const startedAt = Date.now();
  const payload = await postOnOwnConnection(
    `https://generativelanguage.googleapis.com/v1beta/models/${env.model}:generateContent?key=${env.googleApiKey}`,
    JSON.stringify({ contents: [{ parts }], generationConfig: { responseModalities: ["IMAGE"] } }),
  );
  const image = payload.candidates?.[0]?.content?.parts?.find(
    (part) => part.inlineData,
  )?.inlineData;
  // biome-ignore lint/suspicious/noConsole: dev server log
  console.log(
    `[preview] ${base ? "edit" : "draw"} ${Date.now() - startedAt}ms ${image ? "ok" : "failed"}: ${prompt.slice(-80)}`,
  );
  if (!image) throw new Error(`no image: ${JSON.stringify(payload).slice(0, 200)}`);
  return fromBase64(image.data);
}

/**
 * Posts JSON on a new connection. Node's fetch reuses one kept-alive
 * connection, and Gemini then answers the requests on it one at a time
 * (measured: 4 parallel calls after a warm-up ended at 5, 10, 14 and 18 s).
 */
function postOnOwnConnection(url: string, body: string): Promise<GeminiPayload> {
  return new Promise((resolve, reject) => {
    const request = httpsRequest(
      url,
      { method: "POST", agent: false, headers: { "Content-Type": "application/json" } },
      (response: AsyncIterable<Uint8Array>) => {
        readBody(response)
          .then((bytes) => resolve(JSON.parse(new TextDecoder().decode(bytes))))
          .catch(reject);
      },
    );
    request.on("error", reject);
    // A hung connection must fail, so the slot is released and the next load retries.
    request.setTimeout(GEMINI_TIMEOUT_MS, () => request.destroy(new Error("gemini timeout")));
    request.end(body);
  });
}

interface GeminiPayload {
  candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data: string } }> } }>;
}

/** Demo tokens expire, so a new one is fetched a minute before expiry. */
class DemoTokens {
  private token = "";
  private expiresAt = 0;

  constructor(private env: PreviewEnv) {}

  async get(): Promise<string> {
    if (this.token && Date.now() / 1000 < this.expiresAt - 60) return this.token;
    const response = await fetch(`${this.env.upstream}/api/auth/demo-token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ demo_id: this.env.demoId }),
    });
    const payload = await response.json();
    if (!payload.access_token) throw new Error(`demo token: ${JSON.stringify(payload)}`);
    this.token = payload.access_token;
    this.expiresAt = payload.expires_at;
    return this.token;
  }
}

async function readBody(req: AsyncIterable<Uint8Array>): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  return body;
}

function fail(res: Response, status: number, message: string) {
  // biome-ignore lint/suspicious/noConsole: dev server log
  console.warn(`[preview] ${status} ${message.slice(0, 200)}`);
  if (res.writableEnded) return;
  res.statusCode = status;
  res.end();
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
}
