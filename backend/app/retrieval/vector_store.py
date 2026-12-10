"""Local dense vector store backed by Qdrant and Ollama embeddings."""

from collections.abc import Callable
from uuid import NAMESPACE_URL, uuid5

import ollama
from qdrant_client import QdrantClient
from qdrant_client.models import (
    Distance,
    FieldCondition,
    Filter,
    FilterSelector,
    MatchValue,
    PointStruct,
    VectorParams,
)

from app.ingestion.models import DocumentChunk
from app.retrieval.models import RetrievedChunk

EmbedFn = Callable[[list[str]], list[list[float]]]

DEFAULT_EMBED_BATCH_SIZE = 32


def _qdrant_point_id(chunk_id: str) -> str:
    """Convert an arbitrary chunk_id into a deterministic UUID string for Qdrant."""
    return str(uuid5(NAMESPACE_URL, chunk_id))


class VectorStore:
    """Dense vector retriever using Ollama embeddings and local Qdrant storage."""

    def __init__(
        self,
        client: QdrantClient,
        *,
        collection_name: str = "studaura_chunks",
        ollama_base_url: str = "http://localhost:11434",
        embedding_model: str = "nomic-embed-text",
        embed_fn: EmbedFn | None = None,
        embed_batch_size: int = DEFAULT_EMBED_BATCH_SIZE,
    ) -> None:
        if embed_batch_size < 1:
            raise ValueError("embed_batch_size must be >= 1")
        self._client = client
        self._embed_batch_size = embed_batch_size
        self._collection_name = collection_name
        self._ollama_base_url = ollama_base_url
        self._embedding_model = embedding_model
        self._embed_fn = embed_fn

    def _embed(self, texts: list[str]) -> list[list[float]]:
        if self._embed_fn is not None:
            return self._embed_fn(texts)
        client = ollama.Client(host=self._ollama_base_url, timeout=15.0)
        response = client.embed(model=self._embedding_model, input=texts)
        return [list(vec) for vec in response.embeddings]

    def _ensure_collection(self, vector_size: int) -> None:
        if not self._client.collection_exists(self._collection_name):
            self._client.create_collection(
                collection_name=self._collection_name,
                vectors_config=VectorParams(size=vector_size, distance=Distance.COSINE),
            )

    def index_chunks(self, chunks: list[DocumentChunk]) -> int:
        """Embed and upsert DocumentChunks into Qdrant with full provenance payload."""
        if not chunks:
            return 0
        indexed = 0
        for start in range(0, len(chunks), self._embed_batch_size):
            indexed += self._index_batch(chunks[start : start + self._embed_batch_size])
        return indexed

    def _index_batch(self, chunks: list[DocumentChunk]) -> int:
        """Embed one batch so large documents never hit a single long Ollama request."""
        vectors = self._embed([chunk.text for chunk in chunks])
        if not vectors:
            return 0

        self._ensure_collection(len(vectors[0]))
        points = [
            PointStruct(
                id=_qdrant_point_id(chunk.chunk_id),
                vector=vector,
                payload={
                    "chunk_id": chunk.chunk_id,
                    "source_id": chunk.source_id,
                    "file_name": chunk.file_name,
                    "file_type": chunk.file_type,
                    "page_number": chunk.page_number,
                    "paragraph_index": chunk.paragraph_index,
                    "bbox": list(chunk.bbox) if chunk.bbox is not None else None,
                    "text": chunk.text,
                },
            )
            for chunk, vector in zip(chunks, vectors, strict=True)
        ]
        self._client.upsert(collection_name=self._collection_name, points=points)
        return len(points)

    def delete_source(self, source_id: str) -> None:
        """Remove every vector point that belongs to source_id."""
        if not self._client.collection_exists(self._collection_name):
            return
        self._client.delete(
            collection_name=self._collection_name,
            points_selector=FilterSelector(
                filter=Filter(
                    must=[FieldCondition(key="source_id", match=MatchValue(value=source_id))]
                )
            ),
        )

    def search(
        self,
        query: str,
        *,
        top_k: int = 10,
        source_id: str | None = None,
    ) -> list[RetrievedChunk]:
        """Search Qdrant by cosine similarity and return provenance-rich chunks."""
        if not query.strip() or not self._client.collection_exists(self._collection_name):
            return []

        query_vectors = self._embed([query])
        if not query_vectors:
            return []

        query_filter = None
        if source_id is not None:
            query_filter = Filter(
                must=[FieldCondition(key="source_id", match=MatchValue(value=source_id))]
            )

        response = self._client.query_points(
            collection_name=self._collection_name,
            query=query_vectors[0],
            query_filter=query_filter,
            limit=top_k,
        )

        results: list[RetrievedChunk] = []
        for idx, point in enumerate(response.points, start=1):
            payload = point.payload or {}
            raw_bbox = payload.get("bbox")
            bbox = (
                (float(raw_bbox[0]), float(raw_bbox[1]), float(raw_bbox[2]), float(raw_bbox[3]))
                if isinstance(raw_bbox, list) and len(raw_bbox) == 4
                else None
            )
            results.append(
                RetrievedChunk(
                    chunk_id=str(payload["chunk_id"]),
                    source_id=str(payload["source_id"]),
                    file_name=str(payload["file_name"]),
                    file_type=str(payload.get("file_type", "unknown")),
                    page_number=int(payload["page_number"]),
                    paragraph_index=int(payload["paragraph_index"]),
                    bbox=bbox,
                    text=str(payload["text"]),
                    vector_rank=idx,
                )
            )
        return results
