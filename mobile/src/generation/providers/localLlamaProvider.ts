import { TIER_3_MIN_RAM_BYTES } from "@/core/deviceTier";
import {
  buildGroundedPrompt,
  type SynthesisProvider,
  type SynthesisRequest,
} from "./base";

export interface LlamaContextLike {
  completion(params: {
    messages: Array<{ role: string; content: string }>;
    n_predict?: number;
    temperature?: number;
  }): Promise<{ text?: string }>;
  release?(): Promise<void>;
}

export interface LocalLlamaConfig {
  modelPath: string;
  deviceMemoryBytes: number | null;
  initLlamaFn?: (params: {
    model: string;
    n_ctx?: number;
    n_threads?: number;
    n_gpu_layers?: number;
  }) => Promise<LlamaContextLike>;
}

/**
 * Tier 3 100% Offline Micro-LLM adapter via llama.rn (Qwen2.5-0.5B / Llama-3.2-1B GGUF).
 * Enforces a hard >= 6 GB RAM guard so budget devices never OOM.
 */
export class LocalLlamaProvider implements SynthesisProvider {
  readonly tier = 3 as const;
  readonly name = "llama.rn-offline";
  private readonly modelPath: string;
  private readonly deviceMemoryBytes: number | null;
  private readonly initLlamaFn?: LocalLlamaConfig["initLlamaFn"];
  private context: LlamaContextLike | null = null;

  constructor(config: LocalLlamaConfig) {
    if (
      config.deviceMemoryBytes === null ||
      config.deviceMemoryBytes < TIER_3_MIN_RAM_BYTES
    ) {
      throw new Error(
        "Tier 3 local GGUF inference requires at least 6 GB RAM; use Tier 1/Tier 2 on this device.",
      );
    }
    this.modelPath = config.modelPath;
    this.deviceMemoryBytes = config.deviceMemoryBytes;
    this.initLlamaFn = config.initLlamaFn;
  }

  private async getContext(): Promise<LlamaContextLike> {
    if (this.context) return this.context;

    if (this.initLlamaFn) {
      this.context = await this.initLlamaFn({
        model: this.modelPath,
        n_ctx: 2048,
        n_threads: 4,
        n_gpu_layers: 99,
      });
      return this.context;
    }

    type LlamaRnModule = {
      initLlama?: (params: {
        model: string;
        n_ctx?: number;
        n_threads?: number;
        n_gpu_layers?: number;
      }) => Promise<LlamaContextLike>;
    };
    // Optional native module (see ocr.ts): keeps Tier 1/2-only builds bundling.
    let llamaRn: LlamaRnModule | null = null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      llamaRn = require("llama.rn") as LlamaRnModule;
    } catch {
      llamaRn = null;
    }
    if (!llamaRn?.initLlama) {
      throw new Error("llama.rn native module is not linked in this build.");
    }
    this.context = await llamaRn.initLlama({
      model: this.modelPath,
      n_ctx: 2048,
      n_threads: 4,
      // Run the whole model on the iPhone's GPU (Metal); much faster than the CPU.
      n_gpu_layers: 99,
    });
    return this.context;
  }

  async synthesize(request: SynthesisRequest): Promise<string> {
    if (
      this.deviceMemoryBytes === null ||
      this.deviceMemoryBytes < TIER_3_MIN_RAM_BYTES
    ) {
      throw new Error("Insufficient device RAM for Tier 3 inference.");
    }
    const ctx = await this.getContext();
    const { systemPrompt, userPrompt } = buildGroundedPrompt(
      request.query,
      request.chunks,
      request.targetLanguage,
    );
    const result = await ctx.completion({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      n_predict: 256,
      temperature: 0.1,
    });
    return result.text?.trim() ?? "";
  }
}
