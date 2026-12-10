import type { RetrievedChunk } from "@/ingestion/models";

export const REFUSAL_MESSAGE =
  "I couldn't find verified support for this in your uploaded materials.";
export const INSUFFICIENT_EVIDENCE_TOKEN = "INSUFFICIENT_EVIDENCE";

export interface CitationDetail {
  marker: string;
  chunk_id: string;
  source_id: string;
  file_name: string;
  page_number: number;
  paragraph_index: number;
  bbox?: [number, number, number, number] | null;
  verbatim_quote: string;
}

export interface VerificationResult {
  verified: boolean;
  verificationStatus: "verified" | "refused";
  answer: string;
  citations: Record<string, CitationDetail>;
  reason: string | null;
  groundedSentences: number;
  totalSentences: number;
}

const CITATION_RE = /\[(c\d+)\]/g;
const SENTENCE_SPLIT_RE = /(?<=[.!?])\s+/;
const LEADING_MARKERS_RE = /^((?:\s*\[c\d+\])+)\s*/;
const WORD_RE = /[a-z0-9]+/g;

const STOPWORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "for",
  "from",
  "has",
  "in",
  "is",
  "it",
  "of",
  "on",
  "or",
  "that",
  "the",
  "this",
  "to",
  "was",
  "were",
  "with",
]);

/**
 * Split an answer into sentences, moving citation markers written after a period
 * ("Claim one. [c1] Claim two. [c2]") back onto the sentence they belong to.
 */
export function splitSentences(answerText: string): string[] {
  const raw = answerText
    .split(SENTENCE_SPLIT_RE)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const sentences: string[] = [];
  for (let part of raw) {
    const match = LEADING_MARKERS_RE.exec(part);
    if (match && sentences.length > 0) {
      sentences[sentences.length - 1] += ` ${match[1].trim()}`;
      part = part.slice(match[0].length).trim();
    }
    if (part) sentences.push(part);
  }
  return sentences;
}

function contentTokens(text: string): Set<string> {
  const matches = text.toLowerCase().match(WORD_RE) ?? [];
  return new Set(
    matches.filter((token) => token.length > 1 && !STOPWORDS.has(token)),
  );
}

function lexicalOverlap(sentence: string, citedTexts: string[]): number {
  const cleanSentence = sentence.replace(CITATION_RE, "").trim();
  const sentTokens = contentTokens(cleanSentence);
  if (sentTokens.size === 0) return 0;

  const chunkTokens = new Set<string>();
  for (const text of citedTexts) {
    for (const token of contentTokens(text)) {
      chunkTokens.add(token);
    }
  }
  if (chunkTokens.size === 0) return 0;

  let overlapCount = 0;
  for (const tok of sentTokens) {
    if (chunkTokens.has(tok)) overlapCount += 1;
  }
  return overlapCount / sentTokens.size;
}

export interface VerifierOptions {
  minScore?: number;
  minOverlap?: number;
}

/**
 * On-phone Deterministic Citation Gate.
 * Validates [cN] markers, retrieval grounding floor, and lexical overlap
 * regardless of whether Tier 2 (free cloud) or Tier 3 (llama.rn) generated the text.
 */
export class CitationVerifier {
  private readonly minScore: number;
  private readonly minOverlap: number;

  constructor(options: VerifierOptions = {}) {
    this.minScore = options.minScore ?? 0.2;
    this.minOverlap = options.minOverlap ?? 0.2;
  }

  private refuse(reason: string, totalSentences = 0): VerificationResult {
    return {
      verified: false,
      verificationStatus: "refused",
      answer: REFUSAL_MESSAGE,
      citations: {},
      reason,
      groundedSentences: 0,
      totalSentences,
    };
  }

  verify(
    answerText: string,
    retrievedChunks: RetrievedChunk[],
  ): VerificationResult {
    if (retrievedChunks.length === 0) {
      return this.refuse("No chunks retrieved.");
    }

    if (retrievedChunks[0].score < this.minScore) {
      return this.refuse(
        `Top retrieval score ${retrievedChunks[0].score.toFixed(3)} is below grounding floor ${this.minScore.toFixed(3)}.`,
      );
    }

    const cleanedAnswer = answerText.trim();
    if (!cleanedAnswer || cleanedAnswer.includes(INSUFFICIENT_EVIDENCE_TOKEN)) {
      return this.refuse("Model reported insufficient evidence.");
    }

    const chunkMap = new Map<string, RetrievedChunk>();
    retrievedChunks.forEach((chunk, idx) => {
      chunkMap.set(`c${idx + 1}`, chunk);
    });

    const sentences = splitSentences(cleanedAnswer);

    if (sentences.length === 0) {
      return this.refuse("Empty response.");
    }

    const usedCitations: Record<string, CitationDetail> = {};
    let groundedCount = 0;

    for (const sentence of sentences) {
      const markers = Array.from(sentence.matchAll(CITATION_RE), (m) => m[1]);
      if (markers.length === 0) {
        return this.refuse(
          `Uncited sentence detected: '${sentence.slice(0, 80)}'`,
          sentences.length,
        );
      }

      const citedTexts: string[] = [];
      for (const marker of markers) {
        const chunk = chunkMap.get(marker);
        if (!chunk) {
          return this.refuse(
            `Unknown citation marker [${marker}].`,
            sentences.length,
          );
        }
        citedTexts.push(chunk.text);
        if (!usedCitations[marker]) {
          usedCitations[marker] = {
            marker,
            chunk_id: chunk.chunk_id,
            source_id: chunk.source_id,
            file_name: chunk.file_name,
            page_number: chunk.page_number,
            paragraph_index: chunk.paragraph_index,
            bbox: chunk.bbox ?? null,
            verbatim_quote: chunk.text,
          };
        }
      }

      const overlap = lexicalOverlap(sentence, citedTexts);
      if (overlap < this.minOverlap) {
        return this.refuse(
          `Sentence lexical overlap ${overlap.toFixed(2)} below threshold ${this.minOverlap.toFixed(2)}.`,
          sentences.length,
        );
      }
      groundedCount += 1;
    }

    return {
      verified: true,
      verificationStatus: "verified",
      answer: cleanedAnswer,
      citations: usedCitations,
      reason: null,
      groundedSentences: groundedCount,
      totalSentences: sentences.length,
    };
  }
}
