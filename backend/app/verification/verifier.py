"""Deterministic citation-verification gate for StudAura responses."""

import re
from typing import Literal

from pydantic import BaseModel

from app.generation.prompt import INSUFFICIENT_EVIDENCE_TOKEN
from app.retrieval.models import RetrievedChunk

REFUSAL_MESSAGE = "I couldn't find verified support for this in your uploaded materials."

_CITATION_RE = re.compile(r"\[(c\d+)\]")
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+")
_LEADING_MARKERS_RE = re.compile(r"^((?:\s*\[c\d+\])+)\s*")
_WORD_RE = re.compile(r"[a-z0-9]+")

_STOPWORDS = {
    "a",
    "an",
    "and",
    "are",
    "as",
    "at",
    "be",
    "by",
    "for",
    "from",
    "has",
    "in",
    "is",
    "it",
    "of",
    "on",
    "or",
    "that",
    "the",
    "this",
    "to",
    "was",
    "were",
    "with",
}


class CitationDetail(BaseModel):
    """Provenance metadata for a verified [cN] citation marker."""

    marker: str
    chunk_id: str
    source_id: str
    file_name: str
    page_number: int
    paragraph_index: int
    bbox: tuple[float, float, float, float] | None = None
    verbatim_quote: str


class VerificationResult(BaseModel):
    """Outcome of the deterministic citation verification gate."""

    verified: bool
    verification_status: Literal["verified", "refused"]
    answer: str
    citations: dict[str, CitationDetail]
    reason: str | None = None
    grounded_sentences: int = 0
    total_sentences: int = 0


def split_sentences(answer_text: str) -> list[str]:
    """Split an answer into sentences, re-attaching citations written after the period.

    Models frequently emit ``"Claim one. [c1] Claim two. [c2]"``. A naive split on
    sentence punctuation would leave ``"Claim one."`` uncited and move ``[c1]`` onto
    the next sentence, so leading markers are moved back to the sentence they follow.
    """
    raw = [s.strip() for s in _SENTENCE_SPLIT_RE.split(answer_text) if s.strip()]
    sentences: list[str] = []
    for part in raw:
        match = _LEADING_MARKERS_RE.match(part)
        if match and sentences:
            sentences[-1] = f"{sentences[-1]} {match.group(1).strip()}"
            part = part[match.end() :].strip()
        if part:
            sentences.append(part)
    return sentences


def _content_tokens(text: str) -> set[str]:
    tokens = set(_WORD_RE.findall(text.lower()))
    return {t for t in tokens if len(t) > 1 and t not in _STOPWORDS}


def _lexical_overlap(sentence: str, cited_texts: list[str]) -> float:
    """Compute fraction of sentence content tokens supported by the cited chunk(s)."""
    clean_sentence = _CITATION_RE.sub("", sentence).strip()
    sent_tokens = _content_tokens(clean_sentence)
    if not sent_tokens:
        return 0.0
    chunk_tokens: set[str] = set()
    for text in cited_texts:
        chunk_tokens.update(_content_tokens(text))
    if not chunk_tokens:
        return 0.0
    return len(sent_tokens & chunk_tokens) / len(sent_tokens)


class CitationVerifier:
    """Validates every sentence's [cN] markers, retrieval floor, and lexical grounding."""

    def __init__(
        self,
        *,
        min_rrf_score: float = 0.20,
        min_overlap: float = 0.20,
    ) -> None:
        self._min_rrf_score = min_rrf_score
        self._min_overlap = min_overlap

    def _refuse(self, reason: str, total_sentences: int = 0) -> VerificationResult:
        return VerificationResult(
            verified=False,
            verification_status="refused",
            answer=REFUSAL_MESSAGE,
            citations={},
            reason=reason,
            grounded_sentences=0,
            total_sentences=total_sentences,
        )

    def verify(
        self,
        answer_text: str,
        retrieved_chunks: list[RetrievedChunk],
    ) -> VerificationResult:
        """Deterministically verify that all sentences in answer_text are grounded."""
        if not retrieved_chunks:
            return self._refuse("No chunks retrieved.")

        if retrieved_chunks[0].rrf_score < self._min_rrf_score:
            return self._refuse(
                f"Top RRF score {retrieved_chunks[0].rrf_score:.4f} is below "
                f"grounding floor {self._min_rrf_score:.4f}."
            )

        cleaned_answer = answer_text.strip()
        if not cleaned_answer or INSUFFICIENT_EVIDENCE_TOKEN in cleaned_answer:
            return self._refuse("Model reported insufficient evidence.")

        chunk_map = {f"c{idx}": chunk for idx, chunk in enumerate(retrieved_chunks, start=1)}
        sentences = split_sentences(cleaned_answer)
        if not sentences:
            return self._refuse("Empty response.")

        used_citations: dict[str, CitationDetail] = {}
        grounded_count = 0

        for sentence in sentences:
            markers = _CITATION_RE.findall(sentence)
            if not markers:
                return self._refuse(
                    f"Uncited sentence detected: '{sentence[:80]}'",
                    total_sentences=len(sentences),
                )

            cited_texts: list[str] = []
            for marker in markers:
                if marker not in chunk_map:
                    return self._refuse(
                        f"Unknown citation marker [{marker}].",
                        total_sentences=len(sentences),
                    )
                chunk = chunk_map[marker]
                cited_texts.append(chunk.text)
                if marker not in used_citations:
                    used_citations[marker] = CitationDetail(
                        marker=marker,
                        chunk_id=chunk.chunk_id,
                        source_id=chunk.source_id,
                        file_name=chunk.file_name,
                        page_number=chunk.page_number,
                        paragraph_index=chunk.paragraph_index,
                        bbox=chunk.bbox,
                        verbatim_quote=chunk.text,
                    )

            overlap = _lexical_overlap(sentence, cited_texts)
            if overlap < self._min_overlap:
                return self._refuse(
                    f"Sentence lexical overlap {overlap:.2f} below threshold "
                    f"{self._min_overlap:.2f}.",
                    total_sentences=len(sentences),
                )
            grounded_count += 1

        return VerificationResult(
            verified=True,
            verification_status="verified",
            answer=cleaned_answer,
            citations=used_citations,
            reason=None,
            grounded_sentences=grounded_count,
            total_sentences=len(sentences),
        )
