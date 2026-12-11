import type {
  DocumentChunk,
  RetrievedChunk,
  SourceRecord,
} from "@/ingestion/models";
import type { ReviewCard } from "@/review/deck";

import { rankByCoverage, STOPWORDS, stem, TOKEN_RE } from "@/retrieval/terms";

// Question words match almost every paragraph, so they never decide a ranking.
function terms(text: string): string[] {
  return (text.toLowerCase().match(TOKEN_RE) ?? [])
    .filter((t) => !STOPWORDS.has(t))
    .map(stem);
}

/**
 * In-memory library used when on-device SQLite is unavailable (the web preview,
 * or a browser without the SQLite worker). Same interface and the same
 * rank-based score as MobileSqliteStore, so the citation gate behaves the same.
 * Nothing is persisted: reloading the page starts with an empty library.
 */
export class MemoryLibraryStore {
  private sources = new Map<string, SourceRecord>();
  private chunks = new Map<string, DocumentChunk[]>();
  private cards = new Map<string, ReviewCard>();

  async saveCard(card: ReviewCard): Promise<void> {
    this.cards.set(card.id, { ...card });
  }

  async listCards(): Promise<ReviewCard[]> {
    return [...this.cards.values()].map((c) => ({ ...c }));
  }

  async init(): Promise<void> {
    // Nothing to open.
  }

  async indexSourceAndChunks(
    source: SourceRecord,
    chunks: DocumentChunk[],
  ): Promise<void> {
    this.sources.set(source.source_id, { ...source, chunk_count: chunks.length });
    this.chunks.set(source.source_id, [...chunks]);
  }

  async deleteSource(sourceId: string): Promise<void> {
    this.sources.delete(sourceId);
    this.chunks.delete(sourceId);
  }

  async listSources(): Promise<SourceRecord[]> {
    return [...this.sources.values()].sort((a, b) =>
      b.created_at.localeCompare(a.created_at),
    );
  }

  async getSourceChunks(sourceId: string): Promise<DocumentChunk[]> {
    return [...(this.chunks.get(sourceId) ?? [])].sort(
      (a, b) => a.page_number - b.page_number || a.paragraph_index - b.paragraph_index,
    );
  }

  async searchBM25(
    query: string,
    options: { topK?: number; sourceId?: string | null } = {},
  ): Promise<RetrievedChunk[]> {
    const queryTerms = [...new Set(terms(query))];
    if (queryTerms.length === 0) return [];

    const pool = options.sourceId
      ? (this.chunks.get(options.sourceId) ?? [])
      : [...this.chunks.values()].flat();
    if (pool.length === 0) return [];

    const docTerms = pool.map((c) => terms(c.text));
    const avgLen = docTerms.reduce((n, t) => n + t.length, 0) / pool.length || 1;
    const docFreq = new Map<string, number>();
    for (const term of queryTerms) {
      docFreq.set(term, docTerms.filter((t) => t.includes(term)).length);
    }

    const k1 = 1.2;
    const b = 0.75;
    const scored = pool
      .map((chunk, i) => {
        const tokens = docTerms[i];
        let score = 0;
        for (const term of queryTerms) {
          const tf = tokens.filter((t) => t === term).length;
          if (tf === 0) continue;
          const df = docFreq.get(term) ?? 0;
          const idf = Math.log(1 + (pool.length - df + 0.5) / (df + 0.5));
          score += (idf * tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * tokens.length) / avgLen));
        }
        return { chunk, score };
      })
      .filter((s) => s.score > 0)
      .sort((x, y) => y.score - x.score)
      .slice(0, Math.max((options.topK ?? 5) * 4, 20));

    const hits = scored.map(({ chunk }, idx) => {
      const rank = idx + 1;
      return {
        chunk_id: chunk.chunk_id,
        source_id: chunk.source_id,
        file_name: chunk.file_name,
        file_type: chunk.file_type,
        page_number: chunk.page_number,
        paragraph_index: chunk.paragraph_index,
        bbox: chunk.bbox ?? null,
        text: chunk.text,
        score: Math.round((1 / (1 + (rank - 1) * 0.25)) * 1000) / 1000,
        bm25_rank: rank,
      };
    });
    return rankByCoverage(query, hits).slice(0, options.topK ?? 5);
  }
}
