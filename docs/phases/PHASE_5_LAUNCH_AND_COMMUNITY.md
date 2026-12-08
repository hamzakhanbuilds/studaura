# Phase 5: Open-Source Launch & Contributor Readiness

## Goal
Package VeriScholar so developers immediately star, understand, and contribute to the repository—and FDE hiring managers see production rigor within 30 seconds.

## Tasks

1. **20-Second Demo Assets:**
   - Record a crisp GIF showing: (a) dropping a textbook PDF, (b) asking a question and clicking `[c1]` to jump to the highlighted page, (c) asking an out-of-scope question and watching the deterministic refusal trigger, and (d) exporting to `.apkg`.
   - Embed the GIF at the top of `README.md`.
2. **Seed 8–12 `good first issue` Specs (`docs/GOOD_FIRST_ISSUES.md`):**
   - Draft ready-to-post GitHub issues with exact file paths and acceptance criteria, such as:
     - Add Markdown / Jupyter Notebook (`.ipynb`) ingestion plugin.
     - Add YouTube local transcript (`.vtt` / `.srt`) ingestion plugin.
     - Add Tamil / Bengali / Marathi bilingual concept-bridge glossary.
     - Add dark-mode high-contrast accessibility audit (WCAG AA) on the split-pane viewer.
3. **Architecture & Benchmark Proof:**
   - Update `README.md` and `ARCHITECTURE.md` with actual measured numbers from Phase 3 (`Citation Precision`, `Refusal Accuracy`, `p95 Latency` on local hardware).
4. **FDE Resume & Portfolio Framing:**
   - Document 3 concise resume bullets highlighting: messy multimodal ingestion + OCR confidence triage, deterministic zero-hallucination citation gate, and automated CI eval harness.

## Acceptance Criteria

- `README.md` includes the demo GIF, 1-command `docker compose up` quick start, and measured eval benchmarks.
- `docs/GOOD_FIRST_ISSUES.md` contains at least 8 scoped contributor issues ready to copy into GitHub Issues.
