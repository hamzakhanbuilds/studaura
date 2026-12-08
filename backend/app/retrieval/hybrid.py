"""Hybrid retrieval combining BM25 and dense vectors via Reciprocal Rank Fusion."""

import logging

from app.retrieval.bm25_store import BM25Store
from app.retrieval.models import RetrievedChunk
from app.retrieval.vector_store import VectorStore

logger = logging.getLogger(__name__)


def reciprocal_rank_fusion(
    bm25_results: list[RetrievedChunk],
    vector_results: list[RetrievedChunk],
    *,
    top_k: int = 5,
    rrf_k: int = 60,
) -> list[RetrievedChunk]:
    """Merge BM25 and vector rankings using Reciprocal Rank Fusion (RRF).

    Scores are normalized to (0.0, 1.0] by dividing by the theoretical maximum
    score when a chunk ranks #1 in both stores: 2 / (rrf_k + 1).
    """
    max_possible = 2.0 / (rrf_k + 1.0)
    merged: dict[str, RetrievedChunk] = {}
    raw_scores: dict[str, float] = {}

    for rank, chunk in enumerate(bm25_results, start=1):
        merged[chunk.chunk_id] = chunk.model_copy(update={"bm25_rank": rank})
        raw_scores[chunk.chunk_id] = raw_scores.get(chunk.chunk_id, 0.0) + 1.0 / (rrf_k + rank)

    for rank, chunk in enumerate(vector_results, start=1):
        if chunk.chunk_id in merged:
            existing = merged[chunk.chunk_id]
            merged[chunk.chunk_id] = existing.model_copy(update={"vector_rank": rank})
        else:
            merged[chunk.chunk_id] = chunk.model_copy(update={"vector_rank": rank})
        raw_scores[chunk.chunk_id] = raw_scores.get(chunk.chunk_id, 0.0) + 1.0 / (rrf_k + rank)

    fused = [
        chunk.model_copy(update={"rrf_score": round(raw_scores[chunk_id] / max_possible, 6)})
        for chunk_id, chunk in merged.items()
    ]
    fused.sort(key=lambda c: (-c.rrf_score, c.chunk_id))
    return fused[:top_k]


class HybridRetriever:
    """Runs BM25 + dense vector search and fuses results with RRF."""

    def __init__(
        self,
        bm25_store: BM25Store,
        vector_store: VectorStore | None = None,
        *,
        rrf_k: int = 60,
    ) -> None:
        self._bm25_store = bm25_store
        self._vector_store = vector_store
        self._rrf_k = rrf_k

    def retrieve(
        self,
        query: str,
        *,
        top_k: int = 5,
        source_id: str | None = None,
    ) -> list[RetrievedChunk]:
        """Retrieve top-k chunks using BM25 and dense vectors fused via RRF."""
        candidate_k = max(top_k * 2, 10)
        bm25_hits = self._bm25_store.search(query, top_k=candidate_k, source_id=source_id)

        vector_hits: list[RetrievedChunk] = []
        if self._vector_store is not None:
            try:
                vector_hits = self._vector_store.search(
                    query, top_k=candidate_k, source_id=source_id
                )
            except Exception as exc:
                logger.warning("Vector search unavailable, falling back to BM25: %s", exc)

        return reciprocal_rank_fusion(
            bm25_hits,
            vector_hits,
            top_k=top_k,
            rrf_k=self._rrf_k,
        )
