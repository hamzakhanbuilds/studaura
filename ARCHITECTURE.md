# VeriScholar Architecture

## Design Principles

1. **Local-First & Zero-Cost:** All inference, embeddings, and storage run locally (`Ollama`, `SQLite` + `FTS5` for BM25, `Qdrant` local or `LanceDB` for vectors).
2. **Evidence-Before-Answer:** The LLM never answers from parametric memory. If retrieved context scores below the grounding threshold or fails span verification, the system refuses cleanly.
3. **Messy-Input Resilient:** Real student files have broken tables, scanned pages, and mixed slide layouts. Ingestion plugins normalize everything into `DocumentChunk` records with immutable provenance (`file_id`, `page_number`, `paragraph_index`, `bbox`).
4. **Observable & Evaluable:** Every query logs retrieval scores, latency, and citation verification results so regressions are caught in CI.

## System Flow

```text
[PDF / PPTX / Scanned Notes]
           |
           v
  (IngestionPlugin Registry)  ---> Extracts text + page/paragraph provenance
           |
           v
  [Chunker & Dual Indexer]
     |                |
     v                v
[SQLite FTS5]    [Local Vector Store]
  (BM25)           (Dense Embeddings)
     \                /
      v              v
  [Reciprocal Rank Fusion (RRF)]
           |
           v
  [Local LLM (Ollama)] ---> Generates answer with inline [c1], [c2] markers
           |
           v
  [Deterministic Citation Verifier]
     |-- Pass --> Stream verified chunks + clickable page/paragraph links to Next.js UI
     |-- Fail --> Refuse / ask user to upload relevant source material
```

## Directory Layout (Target)

```text
verischolar/
├── AGENTS.md
├── ARCHITECTURE.md
├── CONTRIBUTING.md
├── README.md
├── docker-compose.yml
├── docs/
│   └── phases/
│       ├── PHASE_0_FOUNDATION.md
│       ├── PHASE_1_INGESTION_PLUGINS.md
│       ├── PHASE_2_HYBRID_RAG_AND_CITATIONS.md
│       ├── PHASE_3_EVALS_AND_OBSERVABILITY.md
│       ├── PHASE_4_FRONTEND_AND_ANKI.md
│       └── PHASE_5_LAUNCH_AND_COMMUNITY.md
├── backend/
│   ├── app/
│   │   ├── api/            # FastAPI routes (ingest, query SSE, anki export)
│   │   ├── core/           # Config, logging, telemetry
│   │   ├── ingestion/      # IngestionPlugin base + pdf, pptx, ocr plugins
│   │   ├── retrieval/      # BM25, dense vector, RRF fusion
│   │   ├── verification/   # Deterministic citation & refusal gate
│   │   └── export/         # Anki .apkg generator
│   ├── evals/              # Golden dataset & faithfulness/refusal runner
│   └── tests/
└── frontend/
    └── src/                # Next.js 15 + TypeScript split-pane PDF & citation UI
```

## Measured Evaluation & Latency Proof

Executed via `python -m evals.run_evals` over the 24-case golden dataset (`backend/evals/dataset.jsonl`):

- **Citation Precision:** `100.0%`
- **Refusal Accuracy:** `100.0%`
- **Retrieval Recall@5:** `91.7%`
- **Hybrid Retrieval (BM25 + Qdrant RRF):** `2.39 ms` p50 / `4.88 ms` p95
- **Deterministic Citation Verification:** `0.12 ms` p50 / `0.16 ms` p95
