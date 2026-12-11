import { describe, expect, it } from "vitest";
import { selectDeviceTier } from "../src/core/deviceTier";
import { buildOfflineDraft } from "../src/generation/offlineDraft";
import {
  buildSampleNotes,
  SAMPLE_QUESTIONS,
  SAMPLE_SOURCE_ID,
} from "../src/samples/photosynthesis";
import { MemoryLibraryStore } from "../src/storage/memoryStore";
import { describeDevice, explainRefusal } from "../src/ui/plain";
import { CitationVerifier } from "../src/verification/verifier";

const JARGON = /tier|fts5|bm25|sqlite|ocr|chunk|gguf|llm|score/i;

describe("beginner flow on the web preview", () => {
  it("sample notes carry full provenance on every chunk", () => {
    const { source, chunks } = buildSampleNotes("2026-12-11T00:00:00Z");
    expect(source.chunk_count).toBe(chunks.length);
    expect(chunks.length).toBeGreaterThan(5);
    for (const c of chunks) {
      expect(c.source_id).toBe(SAMPLE_SOURCE_ID);
      expect(c.file_name).toBeTruthy();
      expect(c.page_number).toBeGreaterThanOrEqual(1);
      expect(c.paragraph_index).toBeGreaterThanOrEqual(0);
    }
    expect(new Set(chunks.map((c) => c.chunk_id)).size).toBe(chunks.length);
  });

  it("every suggested sample question gets a verified, cited offline answer", async () => {
    const store = new MemoryLibraryStore();
    await store.init();
    const { source, chunks } = buildSampleNotes();
    await store.indexSourceAndChunks(source, chunks);
    expect((await store.listSources())[0].source_id).toBe(SAMPLE_SOURCE_ID);

    const verifier = new CitationVerifier({ minScore: 0.2, minOverlap: 0.2 });
    for (const question of SAMPLE_QUESTIONS) {
      const hits = await store.searchBM25(question, { topK: 5 });
      expect(hits.length).toBeGreaterThan(0);
      const result = verifier.verify(buildOfflineDraft(hits), hits);
      expect(result.verified).toBe(true);
      expect(Object.keys(result.citations)).toContain("c1");
    }
    const chlorophyll = await store.searchBM25("What is chlorophyll?");
    expect(chlorophyll[0].text).toMatch(/chlorophyll/i);
  });

  it("memory store refuses unrelated questions and respects source filters", async () => {
    const store = new MemoryLibraryStore();
    const { source, chunks } = buildSampleNotes();
    await store.indexSourceAndChunks(source, chunks);
    expect(await store.searchBM25("What is the capital of France?")).toEqual([]);
    expect(await store.searchBM25("what is it?")).toEqual([]);
    expect(await store.searchBM25("chlorophyll", { sourceId: "other" })).toEqual([]);
    const ranked = await store.searchBM25("oxygen", { topK: 2 });
    expect(ranked.map((r) => r.bm25_rank)).toEqual([1, 2]);
    expect(ranked[0].score).toBe(1);
  });

  it("device and refusal messages use everyday words", () => {
    const profiles = [
      null,
      selectDeviceTier({ totalMemoryBytes: 8 * 1024 ** 3, hasLocalModel: true }),
      selectDeviceTier({ totalMemoryBytes: 3 * 1024 ** 3, isOnline: true }),
      selectDeviceTier({ isOnline: false }),
    ];
    for (const p of profiles) expect(describeDevice(p)).not.toMatch(JARGON);
    for (const reason of [
      null,
      "No chunks retrieved.",
      "Top retrieval score 0.100 is below grounding floor 0.200.",
      "Model reported insufficient evidence.",
      "Uncited sentence detected: 'x'",
    ]) {
      expect(explainRefusal(reason)).not.toMatch(JARGON);
    }
  });
});
