import { describe, expect, it } from "vitest";
import {
  CloudKeyError,
  FreeCloudProvider,
  pickModel,
} from "../src/generation/providers/freeCloudProvider";
import type { RetrievedChunk } from "../src/ingestion/models";

const chunk: RetrievedChunk = {
  chunk_id: "c-1",
  source_id: "s",
  file_name: "notes.pdf",
  file_type: "pdf",
  page_number: 2,
  paragraph_index: 0,
  text: "Chlorophyll absorbs light.",
  score: 1,
  bm25_rank: 1,
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("free AI keys keep working when providers retire models", () => {
  it("picks a current Gemini flash model from the live list, skipping retired and special ones", () => {
    const picked = pickModel("gemini", [
      "models/gemini-2.0-flash",
      "models/gemini-2.5-flash-image",
      "models/gemini-2.5-flash-preview-tts",
      "models/gemini-3.6-flash",
      "models/gemini-3.5-flash-lite",
      "models/text-embedding-004",
    ]);
    expect(picked).toBe("gemini-3.6-flash");
  });

  it("picks gpt-oss-20b on Groq and a :free chat model on OpenRouter", () => {
    expect(
      pickModel("groq", ["whisper-large-v3", "openai/gpt-oss-120b", "openai/gpt-oss-20b"]),
    ).toBe("openai/gpt-oss-20b");
    expect(
      pickModel("openrouter", ["openai/gpt-5", "meta-llama/llama-4-scout:free", "x/y"]),
    ).toBe("meta-llama/llama-4-scout:free");
  });

  it("asks Gemini which models exist, then uses one that does", async () => {
    const urls: string[] = [];
    const fetchFn: typeof fetch = async (input) => {
      const url = String(input);
      urls.push(url);
      if (url.includes("/models?")) {
        return json({
          models: [
            { name: "models/gemini-2.0-flash", supportedGenerationMethods: ["generateContent"] },
            { name: "models/gemini-3.6-flash", supportedGenerationMethods: ["generateContent"] },
          ],
        });
      }
      return json({ candidates: [{ content: { parts: [{ text: "Chlorophyll absorbs light [c1]." }] } }] });
    };
    const provider = new FreeCloudProvider({ backend: "gemini", apiKey: "k", fetchFn });
    const answer = await provider.synthesize({ query: "What does chlorophyll do?", chunks: [chunk] });
    expect(answer).toContain("[c1]");
    expect(urls.some((u) => u.includes("models/gemini-3.6-flash:generateContent"))).toBe(true);
  });

  it("shows the provider's own error message when a key is wrong", async () => {
    const fetchFn: typeof fetch = async () =>
      json({ error: { message: "API key not valid. Please pass a valid API key." } }, 400);
    const provider = new FreeCloudProvider({ backend: "gemini", apiKey: "bad", fetchFn });
    const err = await provider
      .synthesize({ query: "q", chunks: [chunk] })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CloudKeyError);
    expect((err as CloudKeyError).message).toMatch(/API key not valid/);
    expect((err as CloudKeyError).status).toBe(400);
  });

  it("reports an empty answer instead of passing it on silently", async () => {
    const fetchFn: typeof fetch = async (input) =>
      String(input).includes("/models")
        ? json({ data: [{ id: "openai/gpt-oss-20b" }] })
        : json({ choices: [{ message: { content: "" } }] });
    const provider = new FreeCloudProvider({ backend: "groq", apiKey: "k", fetchFn });
    await expect(provider.synthesize({ query: "q", chunks: [chunk] })).rejects.toThrow(/empty/i);
  });
});
