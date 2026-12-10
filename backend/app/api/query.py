"""Streaming citation-verified query API endpoint (SSE)."""

import json
import logging
import time
from collections.abc import Iterator

from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.core.config import Settings, get_settings
from app.core.telemetry import log_query_telemetry
from app.generation.prompt import generate_grounded_answer
from app.retrieval.bm25_store import BM25Store
from app.retrieval.hybrid import HybridRetriever
from app.retrieval.vector_store import VectorStore
from app.verification.verifier import REFUSAL_MESSAGE, CitationVerifier, VerificationResult

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["query"])


class QueryRequest(BaseModel):
    """Request payload for /api/query."""

    query: str = Field(min_length=1)
    top_k: int = Field(default=5, ge=1, le=20)
    source_id: str | None = None
    target_language: str | None = None


def _sse_event(event: str, data: dict[str, object]) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


def _stream_verified_response(result: VerificationResult) -> Iterator[str]:
    for token in result.answer.split(" "):
        yield _sse_event("token", {"token": f"{token} "})

    citations_payload = {
        marker: {
            "chunk_id": detail.chunk_id,
            "source_id": detail.source_id,
            "file_name": detail.file_name,
            "page_number": detail.page_number,
            "paragraph_index": detail.paragraph_index,
            "bbox": list(detail.bbox) if detail.bbox is not None else None,
            "verbatim_quote": detail.verbatim_quote,
        }
        for marker, detail in result.citations.items()
    }
    yield _sse_event(
        "citations",
        {
            "verification_status": result.verification_status,
            "verified": result.verified,
            "answer": result.answer,
            "citations": citations_payload,
            "reason": result.reason,
        },
    )


@router.post("/query")
def query_documents(request: Request, body: QueryRequest) -> StreamingResponse:
    """Retrieve hybrid chunks, generate grounded answer, verify citations, and stream SSE."""
    settings: Settings = getattr(request.app.state, "settings", get_settings())
    qdrant_client = getattr(request.app.state, "qdrant_client", None)

    bm25_store = BM25Store(settings.sqlite_path)
    vector_store: VectorStore | None = getattr(request.app.state, "vector_store", None)
    if vector_store is None and qdrant_client is not None:
        vector_store = VectorStore(
            qdrant_client,
            ollama_base_url=settings.OLLAMA_BASE_URL,
            embedding_model=settings.EMBEDDING_MODEL,
        )
    retriever = HybridRetriever(bm25_store, vector_store)
    verifier = CitationVerifier(
        min_rrf_score=settings.MIN_RRF_SCORE,
        min_overlap=settings.MIN_CITATION_OVERLAP,
    )

    t_ret_start = time.perf_counter()
    retrieved = retriever.retrieve(body.query, top_k=body.top_k, source_id=body.source_id)
    retrieval_ms = (time.perf_counter() - t_ret_start) * 1000.0
    top_rrf_score = retrieved[0].rrf_score if retrieved else 0.0

    if not retrieved or top_rrf_score < settings.MIN_RRF_SCORE:
        reason = (
            "No matching chunks found."
            if not retrieved
            else f"Top RRF score {top_rrf_score:.4f} below {settings.MIN_RRF_SCORE:.4f}."
        )
        refusal = VerificationResult(
            verified=False,
            verification_status="refused",
            answer=REFUSAL_MESSAGE,
            citations={},
            reason=reason,
        )
        log_query_telemetry(
            settings.sqlite_path,
            query=body.query,
            retrieval_ms=retrieval_ms,
            generation_ms=0.0,
            verification_ms=0.0,
            top_rrf_score=top_rrf_score,
            verification_status=refusal.verification_status,
        )
        return StreamingResponse(
            _stream_verified_response(refusal),
            media_type="text/event-stream",
        )

    generator_fn = getattr(request.app.state, "generator_fn", None)
    t_gen_start = time.perf_counter()
    try:
        if generator_fn is not None:
            raw_answer = generator_fn(body.query, retrieved)
        else:
            raw_answer = generate_grounded_answer(
                body.query,
                retrieved,
                ollama_base_url=settings.OLLAMA_BASE_URL,
                model=settings.CHAT_MODEL,
                target_language=body.target_language,
            )
    except Exception as exc:
        generation_ms = (time.perf_counter() - t_gen_start) * 1000.0
        logger.error("LLM generation failed: %s", exc)
        refusal = VerificationResult(
            verified=False,
            verification_status="refused",
            answer=REFUSAL_MESSAGE,
            citations={},
            reason=(
                f"The local model '{settings.CHAT_MODEL}' could not generate an answer. "
                f"Check that Ollama is running and the model is pulled. ({exc})"
            ),
        )
        log_query_telemetry(
            settings.sqlite_path,
            query=body.query,
            retrieval_ms=retrieval_ms,
            generation_ms=generation_ms,
            verification_ms=0.0,
            top_rrf_score=top_rrf_score,
            verification_status=refusal.verification_status,
        )
        return StreamingResponse(
            _stream_verified_response(refusal),
            media_type="text/event-stream",
        )
    generation_ms = (time.perf_counter() - t_gen_start) * 1000.0

    t_ver_start = time.perf_counter()
    result = verifier.verify(raw_answer, retrieved)
    verification_ms = (time.perf_counter() - t_ver_start) * 1000.0

    log_query_telemetry(
        settings.sqlite_path,
        query=body.query,
        retrieval_ms=retrieval_ms,
        generation_ms=generation_ms,
        verification_ms=verification_ms,
        top_rrf_score=top_rrf_score,
        verification_status=result.verification_status,
    )
    return StreamingResponse(
        _stream_verified_response(result),
        media_type="text/event-stream",
    )
