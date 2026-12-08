# Phase 0: Foundation & Local-First Stack

## Goal
Stand up a reproducible, 1-command local development environment (`backend`, `frontend`, `ollama`) with health checks, structured logging, SQLite + FTS5 initialization, and CI linting/testing.

## Tasks

1. **Backend Scaffold (`backend/`):**
   - Initialize `pyproject.toml` with Python 3.12, `fastapi`, `uvicorn[standard]`, `pydantic-settings`, `ollama`, `qdrant-client`, `pytest`, and `ruff`.
   - Create `backend/app/core/config.py` using `pydantic-settings` for `OLLAMA_BASE_URL`, `EMBEDDING_MODEL` (e.g., `nomic-embed-text`), `CHAT_MODEL` (e.g., `qwen2.5:7b` or `llama3.2:3b`), and `DATA_DIR`.
   - Create `backend/app/main.py` with `/health` returning status of SQLite, Qdrant local store, and Ollama reachability.
2. **Frontend Scaffold (`frontend/`):**
   - Initialize Next.js 15 (App Router, TypeScript strict, Tailwind CSS).
   - Add `/api/health` proxy or status badge on the home page showing local backend + Ollama readiness.
3. **Docker Compose (`docker-compose.yml`):**
   - Define services: `ollama` (with persistent volume for models), `backend` (port `8000`), and `frontend` (port `3000`).
   - Include a `Makefile` with `make dev`, `make test`, and `make lint`.
4. **CI Pipeline (`.github/workflows/ci.yml`):**
   - Run `ruff check`, `pytest`, and `npm run typecheck` on every push and PR.

## Acceptance Criteria

- `docker compose up --build` starts `ollama`, `backend`, and `frontend` cleanly.
- `GET http://localhost:8000/health` returns `200 OK` with database and Ollama status.
- `pytest` and `npm run typecheck` pass with zero errors.
