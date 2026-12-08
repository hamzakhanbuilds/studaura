export interface SourceSummary {
  source_id: string;
  file_name: string;
  file_type: string;
  file_size_bytes: number;
  chunk_count: number;
  created_at: string;
}

export interface ChunkSummary {
  chunk_id: string;
  source_id: string;
  file_name: string;
  file_type: string;
  page_number: number;
  paragraph_index: number;
  bbox: [number, number, number, number] | null;
  text: string;
  ocr_confidence: number | null;
}

export interface CitationDetail {
  chunk_id: string;
  source_id: string;
  file_name: string;
  page_number: number;
  paragraph_index: number;
  bbox: [number, number, number, number] | null;
  verbatim_quote: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  question?: string;
  content: string;
  verification_status?: "verified" | "refused" | "streaming";
  citations?: Record<string, CitationDetail>;
  reason?: string | null;
}

export interface ActiveHighlight {
  source_id: string;
  page_number: number;
  paragraph_index: number;
  bbox: [number, number, number, number] | null;
  verbatim_quote: string;
}
