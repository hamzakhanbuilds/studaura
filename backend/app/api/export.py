"""Anki .apkg export API endpoint."""

from fastapi import APIRouter, Response

from app.export.anki import AnkiExportRequest, build_anki_deck_bytes

router = APIRouter(prefix="/api/export", tags=["export"])


@router.post("/anki")
def export_anki_deck(body: AnkiExportRequest) -> Response:
    """Convert verified Q&A cards into a downloadable Anki .apkg deck."""
    apkg_bytes = build_anki_deck_bytes(body.deck_name, body.cards)
    return Response(
        content=apkg_bytes,
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": 'attachment; filename="verischolar-deck.apkg"',
        },
    )
