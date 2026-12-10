"""Unit tests for deterministic CitationVerifier."""

from app.generation.prompt import INSUFFICIENT_EVIDENCE_TOKEN
from app.retrieval.models import RetrievedChunk
from app.verification.verifier import REFUSAL_MESSAGE, CitationVerifier


def _sample_chunks() -> list[RetrievedChunk]:
    return [
        RetrievedChunk(
            chunk_id="chunk-1",
            source_id="src-1",
            file_name="physics.pdf",
            file_type="pdf",
            page_number=4,
            paragraph_index=2,
            bbox=(10.0, 20.0, 400.0, 80.0),
            text=(
                "Newton's second law states that net force equals mass times acceleration "
                "(F = ma) in an inertial reference frame."
            ),
            rrf_score=0.95,
        ),
        RetrievedChunk(
            chunk_id="chunk-2",
            source_id="src-1",
            file_name="physics.pdf",
            file_type="pdf",
            page_number=5,
            paragraph_index=0,
            bbox=(10.0, 20.0, 400.0, 80.0),
            text="Momentum is conserved in an isolated system with no external net force.",
            rrf_score=0.50,
        ),
    ]


def test_verifier_accepts_grounded_answer() -> None:
    """Grounded sentences with valid [cN] markers should pass and return provenance."""
    verifier = CitationVerifier(min_rrf_score=0.20, min_overlap=0.20)
    answer = (
        "Newton's second law defines net force as mass times acceleration [c1]. "
        "In an isolated system, momentum is conserved [c2]."
    )
    result = verifier.verify(answer, _sample_chunks())

    assert result.verified is True
    assert result.verification_status == "verified"
    assert result.grounded_sentences == 2
    assert set(result.citations.keys()) == {"c1", "c2"}
    assert result.citations["c1"].page_number == 4
    assert result.citations["c1"].paragraph_index == 2
    assert result.citations["c2"].page_number == 5


def test_verifier_rejects_unknown_citation_id() -> None:
    """Citing a non-existent [c99] marker must trigger deterministic refusal."""
    verifier = CitationVerifier()
    answer = "Net force equals mass times acceleration [c99]."
    result = verifier.verify(answer, _sample_chunks())

    assert result.verified is False
    assert result.verification_status == "refused"
    assert result.answer == REFUSAL_MESSAGE
    assert result.citations == {}


def test_verifier_rejects_uncited_sentence() -> None:
    """Any sentence missing a [cN] marker must trigger refusal."""
    verifier = CitationVerifier()
    answer = "Net force equals mass times acceleration."
    result = verifier.verify(answer, _sample_chunks())

    assert result.verified is False
    assert result.verification_status == "refused"
    assert result.answer == REFUSAL_MESSAGE


def test_verifier_rejects_low_lexical_overlap() -> None:
    """A fabricated claim wearing a valid [c1] marker must fail overlap verification."""
    verifier = CitationVerifier(min_overlap=0.25)
    answer = "Quantum chromodynamics describes quark gluon plasma thermodynamics [c1]."
    result = verifier.verify(answer, _sample_chunks())

    assert result.verified is False
    assert result.verification_status == "refused"
    assert result.answer == REFUSAL_MESSAGE


def test_verifier_rejects_below_rrf_floor() -> None:
    """Retrieval scores below min_rrf_score must trigger refusal."""
    verifier = CitationVerifier(min_rrf_score=0.40)
    weak_chunks = [c.model_copy(update={"rrf_score": 0.15}) for c in _sample_chunks()]
    result = verifier.verify("Force equals mass times acceleration [c1].", weak_chunks)

    assert result.verified is False
    assert result.verification_status == "refused"
    assert result.answer == REFUSAL_MESSAGE


def test_verifier_rejects_insufficient_evidence_token() -> None:
    """INSUFFICIENT_EVIDENCE token must trigger clean refusal."""
    verifier = CitationVerifier()
    result = verifier.verify(INSUFFICIENT_EVIDENCE_TOKEN, _sample_chunks())

    assert result.verified is False
    assert result.verification_status == "refused"
    assert result.answer == REFUSAL_MESSAGE


def test_verifier_accepts_markers_placed_after_sentence_punctuation() -> None:
    """LLMs often write 'claim. [c1]'; the trailing marker belongs to the previous sentence."""
    verifier = CitationVerifier(min_rrf_score=0.20, min_overlap=0.20)
    answer = (
        "Newton's second law defines net force as mass times acceleration. [c1] "
        "In an isolated system, momentum is conserved. [c2]"
    )
    result = verifier.verify(answer, _sample_chunks())

    assert result.verified is True, result.reason
    assert result.grounded_sentences == 2
    assert set(result.citations.keys()) == {"c1", "c2"}


def test_verifier_still_rejects_leading_marker_without_previous_sentence() -> None:
    """A marker can only be re-attached backwards; an uncited final sentence still refuses."""
    verifier = CitationVerifier(min_rrf_score=0.20, min_overlap=0.20)
    answer = "Net force equals mass times acceleration. [c1] Momentum is always conserved."
    result = verifier.verify(answer, _sample_chunks())

    assert result.verified is False
    assert result.reason is not None and "Uncited sentence" in result.reason
