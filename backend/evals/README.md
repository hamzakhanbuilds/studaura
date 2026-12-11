# Golden eval set

`corpus.json` holds the study notes the eval searches; `dataset.jsonl` holds the questions.

- The Class 10 and Class 12 physics, chemistry and biology notes are written in original wording
  to match NCERT and NEET/JEE topics. No text is copied from textbooks or past papers.
- Categories: `direct_factual`, `exam_direct`, `exam_paraphrase`, `multi_chunk_synthesis`,
  `regional_language` (Tamil, Bengali, Marathi with English technical terms), `in_domain_trap`
  (same subjects, answer not in the notes) and `unanswerable` (off-topic). At least 30% must refuse.
- `tests/test_eval_dataset.py` checks the shape: 200+ cases, unique ids, every expected page exists.

Offline CI simulates answers from retrieved text and returns the refusal token for cases marked
`should_refuse`, so offline refusal accuracy only proves the refusal path works. Run
`python -m evals.run_evals --live` with Ollama to measure real refusals.
