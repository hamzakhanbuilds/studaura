import {
  buildGroundedPrompt,
  type SynthesisProvider,
  type SynthesisRequest,
} from "./base";

export type FreeCloudBackend = "gemini" | "groq" | "openrouter";

export interface FreeCloudConfig {
  backend: FreeCloudBackend;
  apiKey: string;
  model?: string;
  fetchFn?: typeof fetch;
}

const DEFAULT_MODELS: Record<FreeCloudBackend, string> = {
  gemini: "gemini-2.0-flash",
  groq: "llama-3.1-8b-instant",
  openrouter: "meta-llama/llama-3.2-3b-instruct:free",
};

/**
 * Tier 2 Low-Bandwidth Adapter for user-supplied free-tier cloud keys.
 * Sends ONLY top-3 retrieved chunks (~5 KB/query); never uploads full PDFs.
 */
export class FreeCloudProvider implements SynthesisProvider {
  readonly tier = 2 as const;
  readonly name: string;
  private readonly backend: FreeCloudBackend;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly fetchFn: typeof fetch;

  constructor(config: FreeCloudConfig) {
    if (!config.apiKey.trim()) {
      throw new Error("A user-supplied API key is required for Tier 2 FreeCloudProvider.");
    }
    this.backend = config.backend;
    this.apiKey = config.apiKey.trim();
    this.model = config.model ?? DEFAULT_MODELS[config.backend];
    this.name = `free-cloud:${config.backend}`;
    // Wrap the global fetch: calling it as `this.fetchFn(...)` would bind `this` to
    // the provider, which browsers reject with "Illegal invocation" (PWA/web build).
    this.fetchFn = config.fetchFn ?? ((input, init) => fetch(input, init));
  }

  async synthesize(request: SynthesisRequest): Promise<string> {
    const { systemPrompt, userPrompt } = buildGroundedPrompt(
      request.query,
      request.chunks,
      request.targetLanguage,
    );

    if (this.backend === "gemini") {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
      const res = await this.fetchFn(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        }),
      });
      if (!res.ok) {
        throw new Error(`Gemini API returned HTTP ${res.status}`);
      }
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      return json.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? "";
    }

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
        model: this.model,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        temperature: 0.1,
      }),
    });
    if (!res.ok) {
      throw new Error(`${this.backend} API returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return json.choices?.[0]?.message?.content?.trim() ?? "";
  }
}
