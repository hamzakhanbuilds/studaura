import {
  buildGroundedPrompt,
  type SynthesisProvider,
  type SynthesisRequest,
} from "./base";

export type FreeCloudBackend = "gemini" | "groq" | "openrouter";

export interface FreeCloudConfig {
  backend: FreeCloudBackend;
  apiKey: string;
  /** Pin a model. Left out, the provider asks the service which models exist. */
  model?: string;
  fetchFn?: typeof fetch;
}

/** A key or service problem, carrying the provider's own words so the student can act on it. */
export class CloudKeyError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    readonly backend: FreeCloudBackend,
  ) {
    super(message);
    this.name = "CloudKeyError";
  }
}

// Used only when the live model list can't be read. Providers retire models every few
// months (Gemini 2.0 Flash and Groq's Llama 3.1 8B both went in 2026), so a fixed name
// is a last resort, not the plan.
const FALLBACK_MODELS: Record<FreeCloudBackend, string> = {
  gemini: "gemini-flash-latest",
  groq: "openai/gpt-oss-20b",
  openrouter: "openrouter/free",
};

const GEMINI_SKIP = /image|tts|audio|live|embedding|vision|thinking|exp|robotics|computer|native|-(1\.0|1\.5|2\.0)-/;
const GROQ_PREFERRED = ["openai/gpt-oss-20b", "llama-3.1-8b-instant", "openai/gpt-oss-120b"];
const GROQ_SKIP = /whisper|guard|tts|orpheus|playai|distil|compound|prompt|safeguard/;
const OPENROUTER_SKIP = /vision|image|audio|embed|tts/;
const OPENROUTER_LIKED = /llama|gemma|qwen|mistral|deepseek|gpt-oss|glm/;

function geminiVersion(id: string): number {
  const m = /gemini-(\d+(?:\.\d+)?)/.exec(id);
  return m ? Number(m[1]) : 0;
}

/** Choose a model that exists today from the service's own list. */
export function pickModel(backend: FreeCloudBackend, ids: string[]): string | null {
  if (backend === "gemini") {
    const flash = ids
      .map((id) => id.replace(/^models\//, ""))
      .filter((id) => id.startsWith("gemini-") && id.includes("flash"))
      .filter((id) => !GEMINI_SKIP.test(`${id}-`));
    if (flash.length === 0) return null;
    // Newest version first, the full model before "lite", stable before preview.
    flash.sort((a, b) => {
      const v = geminiVersion(b) - geminiVersion(a);
      if (v !== 0) return v;
      const lite = Number(a.includes("lite")) - Number(b.includes("lite"));
      if (lite !== 0) return lite;
      return Number(a.includes("preview")) - Number(b.includes("preview"));
    });
    return flash[0];
  }
  if (backend === "groq") {
    for (const id of GROQ_PREFERRED) if (ids.includes(id)) return id;
    return ids.find((id) => !GROQ_SKIP.test(id)) ?? null;
  }
  // OpenRouter's own router picks whichever free model is up right now.
  if (ids.includes("openrouter/free")) return "openrouter/free";
  const free = ids.filter((id) => id.endsWith(":free") && !OPENROUTER_SKIP.test(id));
  return free.find((id) => OPENROUTER_LIKED.test(id)) ?? free[0] ?? null;
}

async function readError(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { message?: string } | string; message?: string };
    if (typeof body.error === "string") return body.error;
    return body.error?.message ?? body.message ?? `HTTP ${res.status}`;
  } catch {
    return `HTTP ${res.status}`;
  }
}

/**
 * Tier 2 Low-Bandwidth Adapter for user-supplied free-tier cloud keys.
 * Sends ONLY top-3 retrieved chunks (~5 KB/query); never uploads full PDFs.
 */
export class FreeCloudProvider implements SynthesisProvider {
  readonly tier = 2 as const;
  readonly name: string;
  private readonly backend: FreeCloudBackend;
  private readonly apiKey: string;
  private model: string | null;
  private readonly fetchFn: typeof fetch;

  constructor(config: FreeCloudConfig) {
    if (!config.apiKey.trim()) {
      throw new Error("A user-supplied API key is required for Tier 2 FreeCloudProvider.");
    }
    this.backend = config.backend;
    this.apiKey = config.apiKey.trim();
    this.model = config.model ?? null;
    this.name = `free-cloud:${config.backend}`;
    // Wrap the global fetch: calling it as `this.fetchFn(...)` would bind `this` to
    // the provider, which browsers reject with "Illegal invocation" (PWA/web build).
    this.fetchFn = config.fetchFn ?? ((input, init) => fetch(input, init));
  }

  /** The model in use, found from the service's live list the first time. */
  async resolveModel(): Promise<string> {
    if (this.model) return this.model;
    let ids: string[] = [];
    try {
      if (this.backend === "gemini") {
        // The key goes in a header: web addresses end up in logs, proxies and crash reports.
        const res = await this.fetchFn(
          "https://generativelanguage.googleapis.com/v1beta/models?pageSize=200",
          { headers: { "x-goog-api-key": this.apiKey } },
        );
        if (res.ok) {
          const body = (await res.json()) as {
            models?: Array<{ name: string; supportedGenerationMethods?: string[] }>;
          };
          ids = (body.models ?? [])
            .filter((m) => m.supportedGenerationMethods?.includes("generateContent") ?? true)
            .map((m) => m.name);
        } else if (res.status === 400 || res.status === 401 || res.status === 403) {
          throw new CloudKeyError(await readError(res), res.status, this.backend);
        }
      } else {
        const url =
          this.backend === "groq"
            ? "https://api.groq.com/openai/v1/models"
            : "https://openrouter.ai/api/v1/models";
        const res = await this.fetchFn(url, {
          headers: { Authorization: `Bearer ${this.apiKey}` },
        });
        if (res.ok) {
          const body = (await res.json()) as { data?: Array<{ id: string }> };
          ids = (body.data ?? []).map((m) => m.id);
        } else if (res.status === 401 || res.status === 403) {
          throw new CloudKeyError(await readError(res), res.status, this.backend);
        }
      }
    } catch (err) {
      if (err instanceof CloudKeyError) throw err;
      // Offline or a blocked list call: fall through to the fallback name.
    }
    this.model = pickModel(this.backend, ids) ?? FALLBACK_MODELS[this.backend];
    return this.model;
  }

  async synthesize(request: SynthesisRequest): Promise<string> {
    const { systemPrompt, userPrompt } = buildGroundedPrompt(
      request.query,
      request.chunks,
      request.targetLanguage,
    );
    const model = await this.resolveModel();

    let text: string;
    if (this.backend === "gemini") {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const res = await this.fetchFn(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": this.apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: { temperature: 0.1 },
        }),
      });
      if (!res.ok) throw new CloudKeyError(await readError(res), res.status, this.backend);
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      text = (json.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? "")
        .join("")
        .trim();
    } else {
      const endpoint =
        this.backend === "groq"
          ? "https://api.groq.com/openai/v1/chat/completions"
          : "https://openrouter.ai/api/v1/chat/completions";
      const res = await this.fetchFn(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          temperature: 0.1,
        }),
      });
      if (!res.ok) throw new CloudKeyError(await readError(res), res.status, this.backend);
      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      text = json.choices?.[0]?.message?.content?.trim() ?? "";
    }

    if (!text) {
      throw new CloudKeyError(`${model} sent back an empty answer.`, null, this.backend);
    }
    return text;
  }
}
