import {
  buildGroundedPrompt,
  type SynthesisProvider,
  type SynthesisRequest,
} from "./base";

export interface CampusRelayConfig {
  relayBaseUrl: string;
  fetchFn?: typeof fetch;
}

/**
 * Tier 2 Adapter for an optional self-hosted campus or NGO StudAura relay.
 */
export class CampusRelayProvider implements SynthesisProvider {
  readonly tier = 2 as const;
  readonly name = "campus-relay";
  private readonly relayBaseUrl: string;
  private readonly fetchFn: typeof fetch;

  constructor(config: CampusRelayConfig) {
    this.relayBaseUrl = config.relayBaseUrl.replace(/\/+$/, "");
    // Wrap the global fetch: calling it as `this.fetchFn(...)` would bind `this` to
    // the provider, which browsers reject with "Illegal invocation" (PWA/web build).
    this.fetchFn = config.fetchFn ?? ((input, init) => fetch(input, init));
  }

  async synthesize(request: SynthesisRequest): Promise<string> {
    const { systemPrompt, userPrompt, usedChunks } = buildGroundedPrompt(
      request.query,
      request.chunks,
      request.targetLanguage,
    );

    const res = await this.fetchFn(`${this.relayBaseUrl}/api/synthesize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: request.query,
        system_prompt: systemPrompt,
        user_prompt: userPrompt,
        chunks: usedChunks,
        target_language: request.targetLanguage ?? null,
      }),
    });
    if (!res.ok) {
      throw new Error(`Campus relay returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as { answer?: string };
    return json.answer?.trim() ?? "";
  }
}
