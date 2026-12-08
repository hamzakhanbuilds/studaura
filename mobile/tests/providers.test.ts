import { describe, expect, it } from "vitest";
import { TIER_3_MIN_RAM_BYTES } from "../src/core/deviceTier";
import { buildGroundedPrompt } from "../src/generation/providers/base";
import { FreeCloudProvider } from "../src/generation/providers/freeCloudProvider";
import { LocalLlamaProvider } from "../src/generation/providers/localLlamaProvider";
import type { RetrievedChunk } from "../src/ingestion/models";

function makeChunk(i: number): RetrievedChunk {
  return {
    chunk_id: `c-${i}`,
    source_id: "src-1",
    file_name: "notes.pdf",
    file_type: "pdf",
    page_number: i,
    paragraph_index: 0,
    text: `Fact number ${i} from page ${i}.`,
    score: 0.9 - i * 0.1,
    bm25_rank: i,
  };
}

describe("Tier 2 & Tier 3 SynthesisProviders", () => {
  it("buildGroundedPrompt sends only top-3 retrieved chunks", () => {
    const chunks = [1, 2, 3, 4, 5].map(makeChunk);
    const { usedChunks, userPrompt } = buildGroundedPrompt("Summarize", chunks);

    expect(usedChunks).toHaveLength(3);
    expect(userPrompt).toContain("[c1]");
    expect(userPrompt).toContain("[c3]");
    expect(userPrompt).not.toContain("[c4]");
  });

  it("FreeCloudProvider calls Gemini endpoint with top-3 chunks only", async () => {
    let capturedBody = "";
    const mockFetch: typeof fetch = async (_url, init) => {
      capturedBody = String(init?.body ?? "");
      return new Response(
        JSON.stringify({
          candidates: [
            { content: { parts: [{ text: "Fact number 1 from page 1 [c1]." }] } },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const provider = new FreeCloudProvider({
      backend: "gemini",
      apiKey: "test-free-key",
      fetchFn: mockFetch,
    });
    const answer = await provider.synthesize({
      query: "What is fact 1?",
      chunks: [1, 2, 3, 4].map(makeChunk),
    });

    expect(answer).toContain("[c1]");
    expect(capturedBody).not.toContain("Fact number 4");
  });

  it("LocalLlamaProvider rejects devices with < 6 GB RAM", () => {
    expect(
      () =>
        new LocalLlamaProvider({
          modelPath: "/models/qwen2.5-0.5b.gguf",
          deviceMemoryBytes: 3 * 1024 * 1024 * 1024,
        }),
    ).toThrow(/at least 6 GB RAM/);
  });

  it("LocalLlamaProvider runs offline completion on >= 6 GB RAM devices", async () => {
    const provider = new LocalLlamaProvider({
      modelPath: "/models/qwen2.5-0.5b.gguf",
      deviceMemoryBytes: TIER_3_MIN_RAM_BYTES,
      initLlamaFn: async () => ({
        completion: async () => ({ text: "Fact number 1 from page 1 [c1]." }),
      }),
    });

    const answer = await provider.synthesize({
      query: "Fact 1?",
      chunks: [makeChunk(1)],
    });
    expect(answer).toBe("Fact number 1 from page 1 [c1].");
  });
});
