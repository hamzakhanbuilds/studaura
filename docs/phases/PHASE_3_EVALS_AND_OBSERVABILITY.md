# Phase 3: Automated RAG Evals & Observability

## Goal
Build an FDE-grade evaluation harness and lightweight telemetry so every prompt, chunking, or retrieval change is measured against faithfulness, citation precision, and refusal accuracy.

## Tasks

1. **Golden Evaluation Dataset (`backend/evals/dataset.jsonl`):**
   - Create 20+ test cases spanning three categories:
     - *Direct factual lookup* (exact formula/definition in a specific page).
     - *Multi-chunk synthesis* (combining two pages).
     - *Unanswerable / adversarial* (questions not in the source material—must refuse).
2. **Eval Runner (`backend/evals/run_evals.py`):**
   - Compute three core metrics:
     - **Citation Precision:** `%` of emitted `[cN]` citations that actually support the attached sentence.
     - **Refusal Accuracy:** `%` of unanswerable questions correctly refused.
     - **Retrieval Recall@5:** `%` of expected `(file_name, page_number)` pairs present in top-5 RRF results.
   - Output a Markdown summary table and exit non-zero if any metric drops below configured CI thresholds (e.g., Refusal Accuracy `< 90%`).
3. **Query Telemetry (`backend/app/core/telemetry.py`):**
   - Log per-query `retrieval_ms`, `generation_ms`, `verification_ms`, `top_rrf_score`, and `verification_status` to a local SQLite `query_logs` table (no external tracking).
   - Expose `GET /api/metrics` for local debugging and benchmarking.

## Acceptance Criteria

- Running `python -m evals.run_evals` produces a reproducible metrics report across all golden test cases.
- CI workflow runs retrieval + verifier unit evals on every PR.
- `GET /api/metrics` returns p50/p95 latency and refusal-rate stats from local SQLite logs.
