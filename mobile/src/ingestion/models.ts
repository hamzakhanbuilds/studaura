export interface DocumentChunk {
  chunk_id: string;
  source_id: string;
  file_name: string;
  file_type: string;
  page_number: number;
  paragraph_index: number;
  bbox?: [number, number, number, number] | null;
  text: string;
  ocr_confidence?: number | null;
  created_at: string;
}

export interface RetrievedChunk {
  chunk_id: string;
  source_id: string;
  file_name: string;
  file_type: string;
  page_number: number;
  paragraph_index: number;
  bbox?: [number, number, number, number] | null;
  text: string;
  score: number;
  bm25_rank: number;
}

export interface SourceRecord {
  source_id: string;
  file_name: string;
  file_type: string;
  chunk_count: number;
  created_at: string;
}
