import { afterEach, describe, expect, it, vi } from "vitest";
import { buildOfflineDraft } from "../src/generation/offlineDraft";
import { FreeCloudProvider } from "../src/generation/providers/freeCloudProvider";
import type { RetrievedChunk } from "../src/ingestion/models";
import { toFts5Query } from "../src/storage/sqliteStore";
import { CitationVerifier } from "../src/verification/verifier";

function chunk(text: string, score = 0.9): RetrievedChunk {
  return {
    chunk_id: "c-1",
    source_id: "src-1",
    file_name: "biology.jpg",
    file_type: "ocr",
    page_number: 1,
    paragraph_index: 0,
    text,
    score,
    bm25_rank: 1,
  };
}

describe("mobile regressions", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("verifier accepts citations written after the sentence's period", () => {
    const verifier = new CitationVerifier();
    const result = verifier.verify(
      "Mitochondria produce ATP through respiration. [c1]",
      [chunk("Mitochondria produce ATP through cellular respiration.")],
    );
    expect(result.verified).toBe(true);
  });

  it("Tier 1 offline answers verify for chunks that end with a period or have several sentences", () => {
    const verifier = new CitationVerifier();
    const retrieved = [
      chunk("Mitochondria produce ATP. They are called the powerhouse of the cell."),
    ];
    const result = verifier.verify(buildOfflineDraft(retrieved), retrieved);
    expect(result.verified).toBe(true);
    expect(result.totalSentences).toBe(2);
  });

  it("offline draft is empty when nothing was retrieved", () => {
    expect(buildOfflineDraft([])).toBe("");
  });

  it("FTS5 query keeps Hindi and accented words", () => {
    expect(toFts5Query("प्रकाश संश्लेषण")).toBe('"प्रकाश" OR "संश्लेषण"');
    expect(toFts5Query("fotosíntesis?")).toBe('"fotosíntesis"');
  });

  it("FreeCloudProvider calls the global fetch without rebinding `this` (browser Illegal invocation)", async () => {
    const strictFetch = vi.fn(function (this: unknown) {
      if (this !== undefined && this !== globalThis) {
        throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation");
      }
      return Promise.resolve(
        new Response(JSON.stringify({ choices: [{ message: { content: "ok [c1]." } }] }), {
          status: 200,
        }),
      );
    });
    vi.stubGlobal("fetch", strictFetch);

    const provider = new FreeCloudProvider({ backend: "groq", apiKey: "test-key" });
    await expect(
      provider.synthesize({ query: "q", chunks: [chunk("ok text")] }),
    ).resolves.toBe("ok [c1].");
  });
});
