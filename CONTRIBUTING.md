# Contributing to VeriScholar

Thank you for helping make citation-verified, offline AI study tools accessible to students everywhere.

## Easy Ways to Contribute

1. **Add an Ingestion Plugin (`backend/app/ingestion/plugins/`):**
   Subclass `IngestionPlugin`, implement `supports(mime_type)` and `extract(file_path) -> list[DocumentChunk]`, and add a fixture test in `backend/tests/ingestion/`.
2. **Add a Bilingual Glossary / Language Pack:**
   Contribute technical term mappings (e.g., English ↔ Hindi, Tamil, Bengali, Spanish) for STEM and humanities subjects.
3. **Improve Eval Cases (`backend/evals/dataset.jsonl`):**
   Add tricky unanswerable questions or multi-page citation test cases to harden the refusal gate.

## Local Development

```bash
# Backend tests
cd backend && pytest

# Frontend typecheck
cd frontend && npm run typecheck
```
