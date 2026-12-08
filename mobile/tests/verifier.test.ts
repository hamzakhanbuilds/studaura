import { describe, expect, it } from "vitest";
import type { RetrievedChunk } from "../src/ingestion/models";
import {
  CitationVerifier,
  INSUFFICIENT_EVIDENCE_TOKEN,
  REFUSAL_MESSAGE,
} from "../src/verification/verifier";

const sampleChunks: RetrievedChunk[] = [
  {
    chunk_id: "c-1",
    source_id: "src-1",
    file_name: "physics.pdf",
    file_type: "pdf",
    page_number: 4,
    paragraph_index: 2,
    bbox: [10, 20, 400, 80],
    text: "Newton's second law states that net force equals mass times acceleration (F = ma).",
    score: 0.92,
    bm25_rank: 1,
  },
  {
    chunk_id: "c-2",
    source_id: "src-1",
    file_name: "physics.pdf",
    file_type: "pdf",
    page_number: 5,
    paragraph_index: 0,
    bbox: [10, 20, 400, 80],
    text: "Momentum is conserved in an isolated system with no external net force.",
    score: 0.68,
    bm25_rank: 2,
  },
];

describe("CitationVerifier (Mobile Deterministic Gate)", () => {
  it("accepts grounded multi-sentence answers with valid [cN] markers", () => {
    const verifier = new CitationVerifier({ minScore: 0.2, minOverlap: 0.2 });
    const answer =
      "Newton's second law defines net force as mass times acceleration [c1]. " +
      "In an isolated system, momentum is conserved [c2].";

    const result = verifier.verify(answer, sampleChunks);
    expect(result.verified).toBe(true);
    expect(result.verificationStatus).toBe("verified");
    expect(result.groundedSentences).toBe(2);
    expect(result.citations.c1.page_number).toBe(4);
    expect(result.citations.c2.page_number).toBe(5);
  });

  it("refuses when an unknown [c99] citation marker is emitted", () => {
    const verifier = new CitationVerifier();
    const result = verifier.verify(
      "Net force equals mass times acceleration [c99].",
      sampleChunks,
    );

    expect(result.verified).toBe(false);
    expect(result.verificationStatus).toBe("refused");
    expect(result.answer).toBe(REFUSAL_MESSAGE);
  });

  it("refuses uncited sentences", () => {
    const verifier = new CitationVerifier();
    const result = verifier.verify(
      "Net force equals mass times acceleration.",
      sampleChunks,
    );

    expect(result.verified).toBe(false);
    expect(result.verificationStatus).toBe("refused");
  });

  it("refuses fabricated claims that fail lexical overlap", () => {
    const verifier = new CitationVerifier({ minOverlap: 0.25 });
    const result = verifier.verify(
      "Quantum chromodynamics describes quark gluon plasma thermodynamics [c1].",
      sampleChunks,
    );

    expect(result.verified).toBe(false);
    expect(result.verificationStatus).toBe("refused");
  });

  it("refuses when top retrieval score falls below grounding floor", () => {
    const verifier = new CitationVerifier({ minScore: 0.5 });
    const weakChunks = sampleChunks.map((c) => ({ ...c, score: 0.15 }));
    const result = verifier.verify(
      "Force equals mass times acceleration [c1].",
      weakChunks,
    );

    expect(result.verified).toBe(false);
    expect(result.verificationStatus).toBe("refused");
  });

  it("refuses INSUFFICIENT_EVIDENCE token", () => {
    const verifier = new CitationVerifier();
    const result = verifier.verify(INSUFFICIENT_EVIDENCE_TOKEN, sampleChunks);

    expect(result.verified).toBe(false);
    expect(result.verificationStatus).toBe("refused");
    expect(result.answer).toBe(REFUSAL_MESSAGE);
  });
});
