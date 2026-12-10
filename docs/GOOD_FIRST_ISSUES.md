# Good First Issues — StudAura

Ready-to-post GitHub issue specifications for contributors. Each issue lists exact file paths, scope, and acceptance criteria. Issues marked ✅ Done have shipped; the rest are open for contributors.

---

## 1. Add Markdown & Jupyter Notebook (`.ipynb`) Ingestion Plugin ✅ Done
- **Labels:** `good first issue`, `ingestion`, `backend`
- **Target Files:**
  - `backend/app/ingestion/plugins/notebook_plugin.py`
  - `backend/tests/ingestion/test_notebook_plugin.py`
- **Description:** Subclass `IngestionPlugin` to parse `.md` and `.ipynb` files, mapping each notebook cell (markdown + code cell docstrings/comments) to `page_number = cell_index + 1` and `paragraph_index`.
- **Acceptance Criteria:**
  - `PluginRegistry.discover()` auto-loads `NotebookPlugin`.
  - Unit tests verify cell provenance and empty-cell skipping.

## 2. Add YouTube / Lecture Transcript (`.vtt` / `.srt`) Ingestion Plugin ✅ Done
- **Labels:** `good first issue`, `ingestion`, `backend`
- **Target Files:**
  - `backend/app/ingestion/plugins/subtitle_plugin.py`
  - `backend/tests/ingestion/test_subtitle_plugin.py`
- **Description:** Parse `.vtt` and `.srt` subtitle files into `DocumentChunk` records, mapping cue index to `paragraph_index` and timestamp buckets (e.g., 1-minute windows) to `page_number`.
- **Acceptance Criteria:**
  - Strips WebVTT/SRT timing metadata cleanly.
  - Unit tests cover `.vtt` and `.srt` fixtures.

## 3. Add DOCX (`.docx`) Ingestion Plugin
- **Labels:** `good first issue`, `ingestion`, `backend`
- **Target Files:**
  - `backend/app/ingestion/plugins/docx_plugin.py`
  - `backend/tests/ingestion/test_docx_plugin.py`
- **Description:** Use `python-docx` to extract paragraphs and tables from Word documents into `DocumentChunk` records with sequential `paragraph_index`.
- **Acceptance Criteria:**
  - Handles headings, body paragraphs, and tables.
  - Unit tests pass with a generated `.docx` fixture.

## 4. Add Tamil, Bengali, and Marathi Bilingual Concept-Bridge Glossaries
- **Labels:** `good first issue`, `i18n`, `backend`, `frontend`
- **Target Files:**
  - `backend/app/generation/prompt.py`
  - `frontend/src/components/ChatPane.tsx`
- **Description:** Expand the Bilingual Concept Bridge language selector (`ta`, `bn`, `mr`) and add optional STEM glossary hints so English technical terms stay intact while intuition is explained in the student's regional language.
- **Acceptance Criteria:**
  - `ChatPane.tsx` includes Tamil (`ta`), Bengali (`bn`), and Marathi (`mr`).
  - Unit tests verify prompt instructions preserve `[cN]` citation rules.

## 5. WCAG AA Accessibility Audit on Split-Pane Workspace
- **Labels:** `good first issue`, `accessibility`, `frontend`
- **Target Files:**
  - `frontend/src/components/SourceViewer.tsx`
  - `frontend/src/components/ChatPane.tsx`
  - `frontend/src/app/workspace/page.tsx`
- **Description:** Audit keyboard navigation (`Tab`, `Enter`, `Escape`), ARIA labels on `[cN]` citation pills and PDF pagination buttons, and color contrast in dark mode against WCAG 2.1 AA.
- **Acceptance Criteria:**
  - All interactive controls have descriptive `aria-label` attributes and visible focus rings.
  - `npm run typecheck` and `npm run lint` pass.

## 6. Multi-Card Batch Anki Export from Chat History ✅ Done
- **Labels:** `good first issue`, `export`, `frontend`
- **Target Files:**
  - `frontend/src/components/ChatPane.tsx`
- **Description:** Add an **"Export All Verified Cards (.apkg)"** button in the `ChatPane` header that bundles every verified Q&A turn in the current session into a single `.apkg` deck via `POST /api/export/anki`.
- **Acceptance Criteria:**
  - Disabled when zero verified answers exist in the session.
  - Downloads a single `.apkg` containing all verified cards with source/page provenance.

## 7. Add Source Deletion Endpoint & UI Button ✅ Done
- **Labels:** `good first issue`, `api`, `backend`, `frontend`
- **Target Files:**
  - `backend/app/api/sources.py`
  - `backend/app/retrieval/vector_store.py`
  - `frontend/src/app/workspace/page.tsx`
- **Description:** Implement `DELETE /api/sources/{source_id}` to remove records from SQLite (`sources`, `chunks`, `chunks_fts`), delete points from Qdrant, and remove the uploaded file from `DATA_DIR/uploads`.
- **Acceptance Criteria:**
  - Integration test verifies deleted source chunks no longer appear in `/api/query` or `/api/sources`.

## 8. Add Adversarial & Multi-Hop Eval Cases to Golden Dataset
- **Labels:** `good first issue`, `evals`, `backend`
- **Target Files:**
  - `backend/evals/dataset.jsonl`
  - `backend/evals/corpus.json`
- **Description:** Add 10+ tricky edge cases (e.g., partial-truth questions, numerical unit swaps, and cross-document synthesis) to harden `CitationVerifier`.
- **Acceptance Criteria:**
  - `python -m evals.run_evals` passes all CI thresholds (`Citation Precision >= 90%`, `Refusal Accuracy >= 90%`).

## 9. Display Live `/api/metrics` Observability Drawer in Workspace ✅ Done
- **Labels:** `good first issue`, `observability`, `frontend`
- **Target Files:**
  - `frontend/src/app/api/metrics/route.ts`
  - `frontend/src/app/workspace/page.tsx`
- **Description:** Add a lightweight collapsible drawer in `/workspace` showing live `p50`/`p95` retrieval, generation, and verification latencies plus refusal rate from `GET /api/metrics`.
- **Acceptance Criteria:**
  - Updates cleanly after each query without blocking chat streaming.

## 10. LaTeX / Math Formula Rendering in Verified Answers
- **Labels:** `good first issue`, `ui`, `frontend`
- **Target Files:**
  - `frontend/src/components/ChatPane.tsx`
- **Description:** Render inline `$...$` and block `$$...$$` formulas in verified assistant responses while preserving clickable `[cN]` citation pills.
- **Acceptance Criteria:**
  - Formulas render cleanly offline without breaking `[cN]` pill click handlers.
