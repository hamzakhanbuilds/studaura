import type { SynthesisProvider } from "@/generation/providers/base";
import type { RetrievedChunk } from "@/ingestion/models";
import { coverage } from "@/retrieval/terms";
import {
  CitationVerifier,
  splitSentences,
  type VerificationResult,
} from "@/verification/verifier";

/**
 * At least half of the question's meaningful words must appear in the best passage.
 * Below that, StudAura says it can't find it rather than quote something loosely related.
 */
export const MIN_COVERAGE = 0.5;

const verifier = new CitationVerifier({ minScore: MIN_COVERAGE, minOverlap: 0.3 });

export interface NoteSearcher {
  searchBM25(query: string, options?: { topK?: number }): Promise<RetrievedChunk[]>;
}

export interface AnswerResult {
  verification: VerificationResult;
  hits: RetrievedChunk[];
  /** True when the shown answer was written by an AI and passed the check. */
  usedAi: boolean;
  /** Something the student should know, such as why the AI wasn't used. */
  notice: string | null;
}

/**
 * Offline answer: the sentences from the best passages that mention the question, each
 * tagged with the passage it came from, instead of a whole paragraph.
 */
export function buildFocusedDraft(query: string, hits: RetrievedChunk[]): string {
  const useful = hits.slice(0, 3).filter((h) => h.score >= MIN_COVERAGE);
  const picked: { text: string; marker: number; score: number; order: number }[] = [];
  useful.forEach((hit) => {
    const marker = hits.indexOf(hit) + 1;
    splitSentences(hit.text.replace(/\s+/g, " ")).forEach((sentence, i) => {
      const s = coverage(query, sentence);
      if (s > 0) picked.push({ text: sentence, marker, score: s, order: marker * 1000 + i });
    });
  });
  if (picked.length === 0) {
    const top = hits[0];
    if (!top) return "";
    return splitSentences(top.text.replace(/\s+/g, " "))
      .map((s) => `${s} [c1]`)
      .join(" ");
  }
  return picked
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, 3)
    .sort((a, b) => a.order - b.order)
    .map((p) => `${p.text.replace(/\s*$/, "")} [c${p.marker}]`)
    .join(" ");
}

/** Search the student's notes, write or quote an answer, and check every sentence. */
export async function answerFromNotes(options: {
  query: string;
  store: NoteSearcher;
  provider?: SynthesisProvider | null;
}): Promise<AnswerResult> {
  const query = options.query.trim();
  const hits = query ? await options.store.searchBM25(query, { topK: 5 }) : [];

  if (hits.length === 0 || hits[0].score < MIN_COVERAGE) {
    return { verification: verifier.verify("", hits), hits, usedAi: false, notice: null };
  }

  const offline = verifier.verify(buildFocusedDraft(query, hits), hits);
  if (!options.provider) {
    return { verification: offline, hits, usedAi: false, notice: null };
  }

  try {
    const raw = await options.provider.synthesize({ query, chunks: hits.slice(0, 3) });
    const checked = verifier.verify(raw, hits);
    if (checked.verified) {
      return { verification: checked, hits, usedAi: true, notice: null };
    }
    return {
      verification: offline,
      hits,
      usedAi: false,
      notice: "The AI's answer said things your notes don't back up, so here are your notes' own words instead.",
    };
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    return {
      verification: offline,
      hits,
      usedAi: false,
      notice: `The AI couldn't answer (${why}). Here are your notes' own words instead.`,
    };
  }
}
