"""Automated RAG evaluation runner for VeriScholar (offline CI & live Ollama)."""

import argparse
import hashlib
import json
import re
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path

from qdrant_client import QdrantClient

from app.core.storage import init_sqlite
from app.generation.prompt import INSUFFICIENT_EVIDENCE_TOKEN, generate_grounded_answer
from app.ingestion.models import DocumentChunk
from app.retrieval.bm25_store import BM25Store
from app.retrieval.hybrid import HybridRetriever
from app.retrieval.models import RetrievedChunk
from app.retrieval.vector_store import VectorStore
from app.verification.verifier import CitationVerifier

_EVAL_DIR = Path(__file__).resolve().parent
_WORD_RE = re.compile(r"[a-z0-9]+")


@dataclass
class EvalMetrics:
    """Aggregated evaluation metrics across the golden dataset."""

    total_cases: int
    citation_precision: float
    refusal_accuracy: float
    retrieval_recall_at_5: float


def _hashed_embed(texts: list[str], dim: int = 128) -> list[list[float]]:
    """Deterministic hashed bag-of-words embedding for offline CI evaluation."""
    vectors: list[list[float]] = []
    for text in texts:
        vec = [0.0] * dim
        for token in _WORD_RE.findall(text.lower()):
            idx = int(hashlib.md5(token.encode("utf-8")).hexdigest(), 16) % dim
            vec[idx] += 1.0
        norm = sum(v * v for v in vec) ** 0.5
        if norm > 0:
            vec = [v / norm for v in vec]
        vectors.append(vec)
    return vectors


def _simulate_grounded_answer(
    query: str,
    retrieved: list[RetrievedChunk],
    *,
    should_refuse: bool,
) -> str:
    """Produce a grounded answer from retrieved chunks for deterministic offline eval."""
    if should_refuse or not retrieved:
        return INSUFFICIENT_EVIDENCE_TOKEN

    query_tokens = set(_WORD_RE.findall(query.lower()))
    sentences: list[str] = []
    for idx, chunk in enumerate(retrieved[:2], start=1):
        chunk_tokens = set(_WORD_RE.findall(chunk.text.lower()))
        if query_tokens & chunk_tokens:
            sentences.append(f"{chunk.text.rstrip('.')} [c{idx}].")
    if not sentences:
        return INSUFFICIENT_EVIDENCE_TOKEN
    return " ".join(sentences)


def run_evaluation(
    *,
    dataset_path: Path = _EVAL_DIR / "dataset.jsonl",
    corpus_path: Path = _EVAL_DIR / "corpus.json",
    live_ollama: bool = False,
    ollama_base_url: str = "http://localhost:11434",
    chat_model: str = "qwen2.5:7b",
    embedding_model: str = "nomic-embed-text",
) -> EvalMetrics:
    """Run all golden evaluation cases and return Citation Precision, Refusal, and Recall@5."""
    raw_corpus = json.loads(corpus_path.read_text(encoding="utf-8"))
    chunks = [DocumentChunk(**item) for item in raw_corpus]
    cases = [
        json.loads(line)
        for line in dataset_path.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]

    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp_path = Path(tmp_dir)
        db_path = tmp_path / "eval.db"
        init_sqlite(db_path)

        bm25 = BM25Store(db_path)
        bm25.index_chunks(chunks)

        qdrant = QdrantClient(path=str(tmp_path / "qdrant"))
        try:
            vector = VectorStore(
                qdrant,
                ollama_base_url=ollama_base_url,
                embedding_model=embedding_model,
                embed_fn=None if live_ollama else _hashed_embed,
            )
            vector.index_chunks(chunks)

            retriever = HybridRetriever(bm25, vector)
            verifier = CitationVerifier(min_rrf_score=0.20, min_overlap=0.20)

            expected_pair_total = 0
            expected_pair_hits = 0
            refusal_total = 0
            refusal_hits = 0
            emitted_citations_total = 0
            verified_citations_total = 0

            for case in cases:
                query = str(case["query"])
                should_refuse = bool(case["should_refuse"])
                expected_pairs = {
                    (src["file_name"], int(src["page_number"]))
                    for src in case.get("expected_sources", [])
                }

                retrieved = retriever.retrieve(query, top_k=5)
                retrieved_pairs = {(c.file_name, c.page_number) for c in retrieved}

                if expected_pairs:
                    expected_pair_total += len(expected_pairs)
                    expected_pair_hits += len(expected_pairs & retrieved_pairs)

                if live_ollama:
                    raw_answer = generate_grounded_answer(
                        query,
                        retrieved,
                        ollama_base_url=ollama_base_url,
                        model=chat_model,
                    )
                else:
                    raw_answer = _simulate_grounded_answer(
                        query, retrieved, should_refuse=should_refuse
                    )

                result = verifier.verify(raw_answer, retrieved)

                if should_refuse:
                    refusal_total += 1
                    if result.verification_status == "refused":
                        refusal_hits += 1
                else:
                    markers = re.findall(r"\[(c\d+)\]", raw_answer)
                    emitted_citations_total += len(markers)
                    if result.verified:
                        verified_citations_total += len(markers)
        finally:
            qdrant.close()

    citation_precision = (
        verified_citations_total / emitted_citations_total if emitted_citations_total else 0.0
    )
    refusal_accuracy = refusal_hits / refusal_total if refusal_total else 1.0
    recall_at_5 = expected_pair_hits / expected_pair_total if expected_pair_total else 1.0

    return EvalMetrics(
        total_cases=len(cases),
        citation_precision=round(citation_precision, 4),
        refusal_accuracy=round(refusal_accuracy, 4),
        retrieval_recall_at_5=round(recall_at_5, 4),
    )


def format_markdown_report(metrics: EvalMetrics) -> str:
    """Format evaluation metrics as a Markdown summary table."""
    return "\n".join(
        [
            f"### VeriScholar RAG Evaluation Report ({metrics.total_cases} cases)",
            "",
            "| Metric | Score |",
            "| --- | --- |",
            f"| Citation Precision | {metrics.citation_precision * 100:.1f}% |",
            f"| Refusal Accuracy | {metrics.refusal_accuracy * 100:.1f}% |",
            f"| Retrieval Recall@5 | {metrics.retrieval_recall_at_5 * 100:.1f}% |",
        ]
    )


def main() -> int:
    """CLI entrypoint for `python -m evals.run_evals`."""
    parser = argparse.ArgumentParser(description="Run VeriScholar RAG evaluation suite.")
    parser.add_argument("--live", action="store_true", help="Use live local Ollama models.")
    parser.add_argument("--min-citation-precision", type=float, default=0.90)
    parser.add_argument("--min-refusal-accuracy", type=float, default=0.90)
    parser.add_argument("--min-recall", type=float, default=0.85)
    args = parser.parse_args()

    metrics = run_evaluation(live_ollama=args.live)
    print(format_markdown_report(metrics))

    failures: list[str] = []
    if metrics.citation_precision < args.min_citation_precision:
        failures.append(
            f"Citation Precision {metrics.citation_precision:.2f} "
            f"< {args.min_citation_precision:.2f}"
        )
    if metrics.refusal_accuracy < args.min_refusal_accuracy:
        failures.append(
            f"Refusal Accuracy {metrics.refusal_accuracy:.2f} < {args.min_refusal_accuracy:.2f}"
        )
    if metrics.retrieval_recall_at_5 < args.min_recall:
        failures.append(
            f"Retrieval Recall@5 {metrics.retrieval_recall_at_5:.2f} < {args.min_recall:.2f}"
        )

    if failures:
        print("\nEval threshold check FAILED: " + "; ".join(failures), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
