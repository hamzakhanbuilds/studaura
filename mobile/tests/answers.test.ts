import { describe, expect, it } from "vitest";
import { answerFromNotes, MIN_COVERAGE } from "../src/answer/ask";
import { coverage, queryTerms } from "../src/retrieval/terms";
import { buildSampleNotes } from "../src/samples/photosynthesis";
import { MemoryLibraryStore } from "../src/storage/memoryStore";
import { toFts5Query } from "../src/storage/sqliteStore";
import type { SynthesisProvider } from "../src/generation/providers/base";

async function sampleStore() {
  const store = new MemoryLibraryStore();
  await store.init();
  const { source, chunks } = buildSampleNotes("2026-12-11T00:00:00Z");
  await store.indexSourceAndChunks(source, chunks);
  return store;
}

describe("note search ignores filler words", () => {
  it("keeps only the words that carry meaning", () => {
    expect(queryTerms("What is chlorophyll?")).toEqual(["chlorophyll"]);
    expect(queryTerms("Can you explain why the leaves are green")).toEqual(["leaves", "green"]);
  });

  it("the phone's search query leaves out question and filler words", () => {
    const q = toFts5Query("What is the role of chlorophyll in leaves?");
    expect(q).not.toMatch(/"what"|"is"|"the"|"of"|"in"/i);
    expect(q).toMatch(/chlorophyl/);
    expect(q).toMatch(/lea/);
  });

  it("matches plurals and simple word endings", () => {
    expect(coverage("What are stomata and pores?", "Leaves have tiny pores called stomata")).toBe(1);
    expect(coverage("absorbing light", "Chlorophyll absorbs red and blue light")).toBe(1);
  });
});

describe("answers never pass off a weak match as found", () => {
  it("refuses a question whose main words aren't in the notes", async () => {
    const store = await sampleStore();
    const result = await answerFromNotes({ query: "What is the boiling point of water?", store });
    expect(result.verification.verified).toBe(false);
  });

  it("refuses a question with nothing in common with the notes", async () => {
    const store = await sampleStore();
    const result = await answerFromNotes({ query: "Who won the football world cup?", store });
    expect(result.verification.verified).toBe(false);
  });

  it("answers with the sentences that mention the question, not the whole passage", async () => {
    const store = await sampleStore();
    const result = await answerFromNotes({ query: "What are stomata?", store });
    expect(result.verification.verified).toBe(true);
    expect(result.verification.answer).toMatch(/stomata/i);
    expect(result.verification.answer).not.toMatch(/xylem/i);
    expect(Object.values(result.verification.citations)[0].page_number).toBe(2);
  });

  it("every sample question still gets a cited answer", async () => {
    const store = await sampleStore();
    for (const q of [
      "What is chlorophyll?",
      "Where does photosynthesis happen?",
      "Why does temperature matter?",
      "What are stomata?",
    ]) {
      const r = await answerFromNotes({ query: q, store });
      expect(r.verification.verified, q).toBe(true);
    }
    expect(MIN_COVERAGE).toBeGreaterThanOrEqual(0.5);
  });

  it("uses the AI's written answer when it checks out, and says why when the AI fails", async () => {
    const store = await sampleStore();
    const good: SynthesisProvider = {
      tier: 2,
      name: "fake",
      synthesize: async () => "Stomata are tiny pores on the surface of leaves [c1].",
    };
    const ok = await answerFromNotes({ query: "What are stomata?", store, provider: good });
    expect(ok.verification.verified).toBe(true);
    expect(ok.usedAi).toBe(true);

    const broken: SynthesisProvider = {
      tier: 2,
      name: "fake",
      synthesize: async () => {
        throw new Error("API key not valid.");
      },
    };
    const fallback = await answerFromNotes({ query: "What are stomata?", store, provider: broken });
    expect(fallback.verification.verified).toBe(true);
    expect(fallback.usedAi).toBe(false);
    expect(fallback.notice).toMatch(/API key not valid/);
  });
});
