import type {
  DocumentChunk,
  RetrievedChunk,
  SourceRecord,
} from "@/ingestion/models";
import type { ReviewCard } from "@/review/deck";
import { queryTerms, rankByCoverage, stem } from "@/retrieval/terms";

interface SqliteDbLike {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params?: unknown[]): Promise<unknown>;
  getAllAsync<T>(sql: string, params?: unknown[]): Promise<T[]>;
}

/**
 * Full-text query from the meaningful words only. Filler words like "what" and "the"
 * used to be searched too, so nearly any paragraph matched any question.
 * Each word is searched by its stem as a prefix, so "leaves" also finds "leaf..." forms.
 */
export function toFts5Query(rawQuery: string): string {
  const terms = queryTerms(rawQuery);
  if (terms.length === 0) return "";
  return terms
    .map((t) => {
      // English endings only: other scripts are searched word for word.
      if (!/^[a-z0-9]+$/.test(t)) return `"${t.replace(/"/g, "")}"`;
      const s = stem(t);
      return s.length >= 3 ? `"${s}"*` : `"${s}"`;
    })
    .join(" OR ");
}

function parseBbox(raw: string | null): [number, number, number, number] | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length === 4) {
      return [
        Number(parsed[0]),
        Number(parsed[1]),
        Number(parsed[2]),
        Number(parsed[3]),
      ];
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Offline SQLite + FTS5 store backed by expo-sqlite.
 */
export class MobileSqliteStore {
  private db: SqliteDbLike | null = null;

  constructor(private readonly dbName = "studaura.db") {}

  async init(customDb?: SqliteDbLike): Promise<void> {
    if (customDb) {
      this.db = customDb;
    } else if (!this.db) {
      const SQLite = await import("expo-sqlite");
      this.db = (await SQLite.openDatabaseAsync(
        this.dbName,
      )) as unknown as SqliteDbLike;
    }

    await this.db.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS sources (
        source_id TEXT PRIMARY KEY,
        file_name TEXT NOT NULL,
        file_type TEXT NOT NULL,
        chunk_count INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS chunks (
        chunk_id TEXT PRIMARY KEY,
        source_id TEXT NOT NULL,
        file_name TEXT NOT NULL,
        file_type TEXT NOT NULL,
        page_number INTEGER NOT NULL,
        paragraph_index INTEGER NOT NULL,
        bbox_json TEXT,
        text TEXT NOT NULL,
        ocr_confidence REAL,
        created_at TEXT NOT NULL
      );
      CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
        chunk_id UNINDEXED,
        source_id UNINDEXED,
        file_name,
        text
      );
      CREATE TABLE IF NOT EXISTS cards (
        card_id TEXT PRIMARY KEY,
        card_json TEXT NOT NULL
      );
    `);
  }

  private requireDb(): SqliteDbLike {
    if (!this.db) {
      throw new Error("MobileSqliteStore.init() must be called before querying.");
    }
    return this.db;
  }

  async indexSourceAndChunks(
    source: SourceRecord,
    chunks: DocumentChunk[],
  ): Promise<void> {
    const db = this.requireDb();
    await db.runAsync(
      `INSERT OR REPLACE INTO sources (source_id, file_name, file_type, chunk_count, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [
        source.source_id,
        source.file_name,
        source.file_type,
        chunks.length,
        source.created_at,
      ],
    );

    for (const chunk of chunks) {
      const bboxJson = chunk.bbox ? JSON.stringify(chunk.bbox) : null;
      await db.runAsync(
        `INSERT OR REPLACE INTO chunks (
          chunk_id, source_id, file_name, file_type, page_number,
          paragraph_index, bbox_json, text, ocr_confidence, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          chunk.chunk_id,
          chunk.source_id,
          chunk.file_name,
          chunk.file_type,
          chunk.page_number,
          chunk.paragraph_index,
          bboxJson,
          chunk.text,
          chunk.ocr_confidence ?? null,
          chunk.created_at,
        ],
      );
      await db.runAsync(`DELETE FROM chunks_fts WHERE chunk_id = ?`, [
        chunk.chunk_id,
      ]);
      await db.runAsync(
        `INSERT INTO chunks_fts (chunk_id, source_id, file_name, text)
         VALUES (?, ?, ?, ?)`,
        [chunk.chunk_id, chunk.source_id, chunk.file_name, chunk.text],
      );
    }
  }

  async deleteSource(sourceId: string): Promise<void> {
    const db = this.requireDb();
    await db.runAsync(`DELETE FROM chunks_fts WHERE source_id = ?`, [sourceId]);
    await db.runAsync(`DELETE FROM chunks WHERE source_id = ?`, [sourceId]);
    await db.runAsync(`DELETE FROM sources WHERE source_id = ?`, [sourceId]);
  }

  async saveCard(card: ReviewCard): Promise<void> {
    await this.requireDb().runAsync(
      `INSERT OR REPLACE INTO cards (card_id, card_json) VALUES (?, ?)`,
      [card.id, JSON.stringify(card)],
    );
  }

  async listCards(): Promise<ReviewCard[]> {
    const rows = await this.requireDb().getAllAsync<{ card_json: string }>(
      `SELECT card_json FROM cards`,
    );
    return rows.map((r) => JSON.parse(r.card_json) as ReviewCard);
  }

  async listSources(): Promise<SourceRecord[]> {
    const db = this.requireDb();
    return db.getAllAsync<SourceRecord>(
      `SELECT source_id, file_name, file_type, chunk_count, created_at
       FROM sources ORDER BY created_at DESC`,
    );
  }

  async getSourceChunks(sourceId: string): Promise<DocumentChunk[]> {
    const db = this.requireDb();
    const rows = await db.getAllAsync<{
      chunk_id: string;
      source_id: string;
      file_name: string;
      file_type: string;
      page_number: number;
      paragraph_index: number;
      bbox_json: string | null;
      text: string;
      ocr_confidence: number | null;
      created_at: string;
    }>(
      `SELECT chunk_id, source_id, file_name, file_type, page_number,
              paragraph_index, bbox_json, text, ocr_confidence, created_at
       FROM chunks
       WHERE source_id = ?
       ORDER BY page_number ASC, paragraph_index ASC`,
      [sourceId],
    );

    return rows.map((r) => ({
      chunk_id: r.chunk_id,
      source_id: r.source_id,
      file_name: r.file_name,
      file_type: r.file_type,
      page_number: r.page_number,
      paragraph_index: r.paragraph_index,
      bbox: parseBbox(r.bbox_json),
      text: r.text,
      ocr_confidence: r.ocr_confidence,
      created_at: r.created_at,
    }));
  }

  async searchBM25(
    query: string,
    options: { topK?: number; sourceId?: string | null } = {},
  ): Promise<RetrievedChunk[]> {
    const db = this.requireDb();
    const ftsQuery = toFts5Query(query);
    if (!ftsQuery) return [];

    const topK = options.topK ?? 5;
    // Fetch a wider pool, then keep the passages that cover the most of the question.
    const params: unknown[] = [ftsQuery];
    let sql = `
      SELECT c.chunk_id, c.source_id, c.file_name, c.file_type,
             c.page_number, c.paragraph_index, c.bbox_json, c.text
      FROM chunks_fts f
      JOIN chunks c ON c.chunk_id = f.chunk_id
      WHERE chunks_fts MATCH ?
    `;

    if (options.sourceId) {
      sql += ` AND c.source_id = ?`;
      params.push(options.sourceId);
    }
    sql += ` ORDER BY bm25(chunks_fts) ASC LIMIT ?`;
    params.push(Math.max(topK * 4, 20));

    const rows = await db.getAllAsync<{
      chunk_id: string;
      source_id: string;
      file_name: string;
      file_type: string;
      page_number: number;
      paragraph_index: number;
      bbox_json: string | null;
      text: string;
    }>(sql, params);

    const hits = rows.map((row, idx) => {
      const rank = idx + 1;
      const score = Math.round((1 / (1 + (rank - 1) * 0.25)) * 1000) / 1000;
      return {
        chunk_id: row.chunk_id,
        source_id: row.source_id,
        file_name: row.file_name,
        file_type: row.file_type,
        page_number: row.page_number,
        paragraph_index: row.paragraph_index,
        bbox: parseBbox(row.bbox_json),
        text: row.text,
        score,
        bm25_rank: rank,
      };
    });
    return rankByCoverage(query, hits).slice(0, topK);
  }
}
