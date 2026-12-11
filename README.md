# StudAura

![StudAura Demo](docs/assets/studaura-demo.gif)

**100% local-first, citation-verified study & research copilot.**  
Ingests textbooks, lecture slides, scanned notes, and past exam papers—and **strictly refuses to answer** unless every claim links to the exact page and paragraph in your source material.

Zero cloud lock-in. Zero $\$20/\text{month}$ subscriptions. Zero hallucinated exam answers.

## Why StudAura Exists

Students in low-bandwidth or budget-constrained environments shouldn't have to choose between expensive cloud AI tools and hallucination-prone chatbots. StudAura runs entirely on your machine (via Ollama), verifies every generated claim against retrieved source spans before streaming it to the UI, and exports verified concepts directly to Anki (`.apkg`) flashcards.

## Measured Benchmarks (Phase 3 Eval Suite)

Measured across the 230-case golden dataset (`backend/evals/dataset.jsonl`) using `python -m evals.run_evals`. It covers Class 10 and Class 12 physics, chemistry and biology notes written in original wording to match NCERT/NEET topics, multi-chunk synthesis, 12 Tamil/Bengali/Marathi questions with English technical terms, and 70 unanswerable traps (30%), 28 of them in the same subjects as the notes:

| Metric | Measured Score | CI Gate Threshold |
| --- | --- | --- |
| **Citation Precision** | **98.1%** | `>= 90.0%` |
| **Refusal Accuracy** | **100.0%** (simulated, see note) | `>= 90.0%` |
| **Retrieval Recall@5** | **96.1%** | `>= 85.0%` |
| **Hybrid Retrieval Latency (p50 / p95)** | **2.39 ms / 4.88 ms** | Local SQLite FTS5 + Qdrant |
| **Citation Verification Latency (p50 / p95)** | **0.12 ms / 0.16 ms** | Deterministic Gate |

> **Note on the offline numbers.** CI runs without a language model, so answers are simulated from the retrieved text. For unanswerable cases the simulator returns the refusal token directly, so offline Refusal Accuracy is 100% by construction and only proves the refusal path works. Retrieval Recall@5 is the real offline signal. Refusal on real questions needs `python -m evals.run_evals --live` with Ollama.

## Quick Start (1 Command)

```bash
git clone https://github.com/hamzakhanbuilds/studaura.git
cd studaura
docker compose up --build
```

Open `http://localhost:3000`. The home page shows a plain-language setup checklist (with copy-paste commands for the local AI models) and a **Try it with sample notes** button, so a first-time student gets a cited answer before uploading anything. Then click **Start studying**, drop a textbook PDF, `.pptx` deck, scanned image, Markdown/Jupyter notes, or `.srt`/`.vtt` lecture transcript, and ask a question. Open **Metrics** in the workspace header for live p50/p95 latencies and the refusal rate, and use **Export all verified** to bundle every verified answer into one Anki deck.

## Core Engineering Highlights

- **Deterministic Citation Gate:** Every response is verified against retrieved page/paragraph spans (`CitationVerifier`). Unsupported claims or low-RRF retrievals deterministically trigger: *"I couldn't find verified support for this in your uploaded materials."*
- **Hybrid Retrieval + RRF:** Combines lexical search (SQLite `FTS5` BM25) with local dense embeddings (`Qdrant` + `nomic-embed-text`) and Reciprocal Rank Fusion so exact technical terms, formulas, and conceptual queries all hit.
- **Modular Ingestion Plugins:** Clean `IngestionPlugin` interface (`PDFPlugin` with automatic OCR fallback, `PPTXPlugin`, `OCRPlugin` via `rapidocr-onnxruntime`, `NotebookPlugin` for `.md`/`.ipynb`, `SubtitlePlugin` for `.srt`/`.vtt` lecture transcripts) preserving `source_id`, `file_name`, `page_number`, `paragraph_index`, and `bbox`.
- **Source Library Management:** Delete a document from the workspace (`DELETE /api/sources/{id}`) to remove its SQLite/FTS5 rows, Qdrant vectors, and uploaded file.
- **Automated RAG Evals & Telemetry:** Built-in CI evaluation harness (`python -m evals.run_evals`) and local SQLite `query_logs` (`GET /api/metrics`).
- **Bilingual Concept Bridging & Anki Export:** Optional `target_language` bridging (keeps English technical terms while explaining intuition in Hindi/Spanish/French) and one-click `.apkg` flashcard export (`POST /api/export/anki`).

## FDE Portfolio & Resume Highlights

- **Messy Multimodal Ingestion & Provenance:** Engineered an auto-discovering `IngestionPlugin` registry (`PyMuPDF`, `python-pptx`, `RapidOCR`) normalizing PDFs, slide decks, and scanned images into `DocumentChunk` records with immutable page, paragraph, and bounding-box provenance plus low-confidence OCR triage warnings.
- **Deterministic Zero-Hallucination Citation Gate:** Built a hybrid BM25 (`SQLite FTS5`) + dense vector (`Qdrant`) retriever with Reciprocal Rank Fusion and a deterministic sentence-level `CitationVerifier` achieving **98.1% Citation Precision** and **96.1% Recall@5** on a 230-case offline suite, at **<5 ms p95** retrieval+verification overhead.
- **CI-Gated RAG Evaluation & Observability:** Authored a 230-case golden eval suite (`python -m evals.run_evals`) and local SQLite telemetry (`GET /api/metrics`) enforced in GitHub Actions on every PR.

## Build Roadmap & Contributing

- [Phase 6 — Global Zero-Hardware Mobile App (Expo + PWA)](docs/phases/PHASE_6_GLOBAL_MOBILE_APP.md)
- [Good First Issues](docs/GOOD_FIRST_ISSUES.md) — 10 scoped contributor issues ready for PRs.
- [Contributing Guide](CONTRIBUTING.md)
- [Architecture](ARCHITECTURE.md)
- [License (MIT)](LICENSE)
