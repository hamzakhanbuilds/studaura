"""Unit tests for BM25Store, VectorStore, Reciprocal Rank Fusion, and HybridRetriever."""

from pathlib import Path

from qdrant_client import QdrantClient

from app.core.storage import init_sqlite
from app.ingestion.models import DocumentChunk
from app.retrieval.bm25_store import BM25Store
from app.retrieval.hybrid import HybridRetriever, reciprocal_rank_fusion
from app.retrieval.models import RetrievedChunk
from app.retrieval.vector_store import VectorStore


def _make_chunks() -> list[DocumentChunk]:
    return [
        DocumentChunk(
            chunk_id="c-bayes",
            source_id="src-1",
            file_name="stats.pdf",
            file_type="pdf",
            page_number=2,
            paragraph_index=1,
            bbox=(10.0, 20.0, 300.0, 50.0),
            text="Bayes theorem relates conditional and marginal probabilities of random events.",
        ),
        DocumentChunk(
            chunk_id="c-sgd",
            source_id="src-1",
            file_name="stats.pdf",
            file_type="pdf",
            page_number=5,
            paragraph_index=0,
            bbox=(10.0, 60.0, 300.0, 90.0),
            text="Stochastic gradient descent updates parameters using mini-batch gradients.",
        ),
        DocumentChunk(
            chunk_id="c-other",
            source_id="src-2",
            file_name="bio.pdf",
            file_type="pdf",
            page_number=1,
            paragraph_index=0,
            text="Mitochondria generate ATP through oxidative phosphorylation.",
        ),
    ]


def _fake_embed(texts: list[str]) -> list[list[float]]:
    vectors: list[list[float]] = []
    for text in texts:
        low = text.lower()
        vectors.append(
            [
                1.0 if ("bayes" in low or "probability" in low or "probabilities" in low) else 0.0,
                1.0 if ("gradient" in low or "descent" in low) else 0.0,
                1.0 if ("atp" in low or "mitochondria" in low) else 0.0,
            ]
        )
    return vectors


def test_bm25_store_search_and_filter(tmp_path: Path) -> None:
    """BM25Store should return matching chunks with full provenance and source filtering."""
    db_path = tmp_path / "bm25.db"
    init_sqlite(db_path)
    store = BM25Store(db_path)
    store.index_chunks(_make_chunks())

    hits = store.search("Bayes theorem", top_k=5)
    assert len(hits) == 1
    assert hits[0].chunk_id == "c-bayes"
    assert hits[0].page_number == 2
    assert hits[0].paragraph_index == 1
    assert hits[0].bm25_rank == 1

    filtered = store.search("Bayes theorem", source_id="src-2")
    assert filtered == []


def test_vector_store_index_and_search(tmp_path: Path) -> None:
    """VectorStore should embed, index, and retrieve chunks from local Qdrant."""
    client = QdrantClient(path=str(tmp_path / "qdrant"))
    try:
        store = VectorStore(client, embed_fn=_fake_embed)
        count = store.index_chunks(_make_chunks())
        assert count == 3

        hits = store.search("What is Bayes probability?", top_k=2)
        assert hits[0].chunk_id == "c-bayes"
        assert hits[0].vector_rank == 1
    finally:
        client.close()


def test_reciprocal_rank_fusion_merges_and_ranks() -> None:
    """RRF should boost chunks appearing in both BM25 and vector rankings."""
    c1 = RetrievedChunk(
        chunk_id="c1",
        source_id="s1",
        file_name="a.pdf",
        page_number=1,
        paragraph_index=0,
        text="alpha",
    )
    c2 = RetrievedChunk(
        chunk_id="c2",
        source_id="s1",
        file_name="a.pdf",
        page_number=1,
        paragraph_index=1,
        text="beta",
    )
    c3 = RetrievedChunk(
        chunk_id="c3",
        source_id="s1",
        file_name="a.pdf",
        page_number=2,
        paragraph_index=0,
        text="gamma",
    )

    fused = reciprocal_rank_fusion([c2, c1], [c1, c3], top_k=3, rrf_k=60)
    assert [c.chunk_id for c in fused] == ["c1", "c2", "c3"]
    assert fused[0].bm25_rank == 2
    assert fused[0].vector_rank == 1
    assert 0.0 < fused[0].rrf_score <= 1.0


def test_hybrid_retriever_falls_back_to_bm25_if_vector_fails(tmp_path: Path) -> None:
    """HybridRetriever should still return BM25 hits if Ollama embeddings fail."""
    db_path = tmp_path / "hybrid.db"
    init_sqlite(db_path)
    bm25 = BM25Store(db_path)
    bm25.index_chunks(_make_chunks())

    client = QdrantClient(path=str(tmp_path / "qdrant"))
    try:
        def failing_embed(_: list[str]) -> list[list[float]]:
            raise ConnectionError("Ollama offline")

        vector = VectorStore(client, embed_fn=failing_embed)
        retriever = HybridRetriever(bm25, vector)
        hits = retriever.retrieve("Bayes theorem", top_k=3)
        assert len(hits) == 1
        assert hits[0].chunk_id == "c-bayes"
    finally:
        client.close()


def test_fts5_query_keeps_non_ascii_tokens() -> None:
    """Queries in Hindi, Spanish accents, etc. must not be silently dropped."""
    from app.retrieval.bm25_store import _to_fts5_query

    assert _to_fts5_query("प्रकाश संश्लेषण") == '"प्रकाश" OR "संश्लेषण"'
    assert _to_fts5_query("¿Qué es la fotosíntesis?") == '"Qué" OR "es" OR "la" OR "fotosíntesis"'


def test_vector_store_embeds_large_documents_in_batches(tmp_path: Path) -> None:
    """A 300-page textbook must not be sent to Ollama as one giant (timeout-prone) request."""
    calls: list[int] = []

    def counting_embed(texts: list[str]) -> list[list[float]]:
        calls.append(len(texts))
        return [[1.0, 0.0] for _ in texts]

    chunks = [
        DocumentChunk(
            chunk_id=f"c-{i}",
            source_id="src",
            file_name="book.pdf",
            file_type="pdf",
            page_number=i + 1,
            paragraph_index=0,
            text=f"paragraph {i}",
        )
        for i in range(70)
    ]
    client = QdrantClient(path=str(tmp_path / "q"))
    try:
        store = VectorStore(client, embed_fn=counting_embed, embed_batch_size=32)
        assert store.index_chunks(chunks) == 70
    finally:
        client.close()

    assert calls == [32, 32, 6]
