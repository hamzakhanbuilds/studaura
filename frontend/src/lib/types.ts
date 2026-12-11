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
  /** "error" means the request failed (backend down, bad request), not a refusal. */
  verification_status?: "verified" | "refused" | "streaming" | "error";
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

export interface LatencyStats {
  p50_ms: number;
  p95_ms: number;
}

export interface MetricsSummary {
  total_queries: number;
  verified_count: number;
  refused_count: number;
  refusal_rate: number;
  avg_top_rrf_score: number;
  retrieval_latency: LatencyStats;
  generation_latency: LatencyStats;
  verification_latency: LatencyStats;
}

export interface SetupStep {
  id: string;
  title: string;
  state: "done" | "todo";
  help: string;
  command: string | null;
}

export interface SetupStatus {
  ready: boolean;
  can_answer: boolean;
  headline: string;
  detail: string;
  steps: SetupStep[];
}
