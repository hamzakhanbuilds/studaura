# Antigravity Agent Instructions (`AGENTS.md`)

You are building **VeriScholar**, an open-source, 100% local-first, citation-verified study and research copilot.

## Execution Protocol

1. **Work Phase-by-Phase:** Read and execute `docs/phases/PHASE_0_FOUNDATION.md` through `PHASE_5_LAUNCH_AND_COMMUNITY.md` in order. Do not skip ahead until the current phase's **Acceptance Criteria** and tests pass.
2. **Tech Stack:**
   - **Backend:** Python 3.12, FastAPI, Pydantic v2, SQLite (`FTS5` for BM25), Qdrant (local mode) or LanceDB, `ollama` Python client, `pytest`.
   - **Frontend:** Next.js 15 (App Router), TypeScript (strict), Tailwind CSS, `pdfjs-dist` for split-pane PDF highlighting.
   - **Infra:** Docker Compose (`backend`, `frontend`, `ollama`), GitHub Actions CI.
3. **Non-Negotiable Engineering Rules:**
   - Every ingested chunk MUST carry `source_id`, `file_name`, `page_number`, and `paragraph_index`.
   - Never allow the LLM to emit uncited factual claims. The verification layer must deterministically reject or flag unsupported statements.
   - Keep ingestion loaders behind the `IngestionPlugin` abstract base class so external contributors can add new formats cleanly.
   - Write unit and integration tests for every module before marking a phase complete.
4. **Code Quality:**
   - Use `ruff` for Python linting/formatting and `tsc --noEmit` + `eslint` for TypeScript.
   - Never hardcode API keys or cloud endpoints; everything must run offline with local Ollama models.
