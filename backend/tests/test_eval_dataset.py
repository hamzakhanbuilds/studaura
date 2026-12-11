"""Shape checks for the golden eval dataset (M0.3: 200+ exam-style cases)."""

import json
from collections import Counter
from pathlib import Path

_EVAL_DIR = Path(__file__).resolve().parents[1] / "evals"


def _load_cases() -> list[dict]:
    lines = (_EVAL_DIR / "dataset.jsonl").read_text(encoding="utf-8").splitlines()
    return [json.loads(line) for line in lines if line.strip()]


def _load_corpus() -> list[dict]:
    return json.loads((_EVAL_DIR / "corpus.json").read_text(encoding="utf-8"))


def test_dataset_has_at_least_200_cases() -> None:
    assert len(_load_cases()) >= 200


def test_at_least_30_percent_are_unanswerable_traps() -> None:
    cases = _load_cases()
    refusals = [c for c in cases if c["should_refuse"]]
    assert len(refusals) / len(cases) >= 0.30
    assert all(not c["expected_sources"] for c in refusals)


def test_case_ids_are_unique() -> None:
    ids = [c["id"] for c in _load_cases()]
    assert len(ids) == len(set(ids))


def test_every_expected_source_exists_in_corpus() -> None:
    pages = {(c["file_name"], c["page_number"]) for c in _load_corpus()}
    for case in _load_cases():
        for src in case["expected_sources"]:
            assert (src["file_name"], src["page_number"]) in pages, case["id"]


def test_answerable_cases_name_a_source() -> None:
    for case in _load_cases():
        if not case["should_refuse"]:
            assert case["expected_sources"], case["id"]


def test_corpus_chunks_are_unique_and_fully_cited() -> None:
    corpus = _load_corpus()
    ids = [c["chunk_id"] for c in corpus]
    assert len(ids) == len(set(ids))
    for chunk in corpus:
        for field in ("source_id", "file_name", "page_number", "paragraph_index", "text"):
            assert chunk[field] not in (None, ""), (chunk["chunk_id"], field)


def test_dataset_covers_exam_science_and_regional_queries() -> None:
    categories = Counter(c["category"] for c in _load_cases())
    assert categories["regional_language"] >= 10
    assert categories["in_domain_trap"] >= 20
    files = {s["file_name"] for c in _load_cases() for s in c["expected_sources"]}
    for name in ("physics_class10.pdf", "chemistry_class10.pdf", "biology_class10.pdf"):
        assert name in files
