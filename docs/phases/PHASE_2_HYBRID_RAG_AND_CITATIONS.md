# Phase 2: Hybrid RAG & Deterministic Citation Gate

## Goal
Implement hybrid retrieval (BM25 + local dense vectors) with Reciprocal Rank Fusion and a **deterministic citation-verification gate** that refuses to answer unless claims are grounded in verbatim retrieved spans.

## Tasks

1. **Dual Indexing (`backend/app/retrieval/`):**
   - `bm25_store.py`: Store chunks in SQLite `FTS5` virtual table for exact keyword, formula, and acronym matching.
   - `vector_store.py`: Embed chunks locally via Ollama (`nomic-embed-text`) and store in local Qdrant/LanceDB with `source_id` and `page_number` metadata.
   - `hybrid.py`: Query both stores, merge results with **Reciprocal Rank Fusion (RRF)**, and return top-$k$ `RetrievedChunk` items with normalized scores.
2. **Grounded Generation (`backend/app/generation/prompt.py`):**
   - Instruct the local LLM to answer *only* from numbered context blocks (`[c1]`, `[c2]`, ...) and attach inline `[cN]` markers to every sentence.
   - If context is insufficient, output a structured `INSUFFICIENT_EVIDENCE` token.
3. **Deterministic Citation Verifier (`backend/app/verification/verifier.py`):**
   - Parse each sentence and its `[cN]` markers from the model output.
   - Verify: (a) every cited `[cN]` exists in the retrieved set, (b) lexical/semantic overlap between the sentence and chunk `cN` exceeds a configurable threshold, and (c) retrieval top RRF score meets the minimum grounding floor.
   - If verification fails or zero sentences are grounded, override the response with an explicit refusal: *"I couldn't find verified support for this in your uploaded materials."*
4. **Streaming Query Endpoint (`backend/app/api/query.py`):**
   - `POST /api/query` streams tokens via Server-Sent Events (SSE), followed by a final `citations` payload mapping `[cN]` to `{source_id, file_name, page_number, paragraph_index, bbox, verbatim_quote}` and a `verification_status` flag.

## Acceptance Criteria

- Asking a question present in an uploaded PDF returns an answer with clickable `[cN]` citations pointing to the exact page and paragraph.
- Asking an out-of-scope question (e.g., general trivia not in the uploaded PDF) deterministically triggers the refusal response.
- Unit tests verify RRF ranking, citation-ID validation, and refusal behavior when evidence is missing.
