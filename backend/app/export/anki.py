"""Anki (.apkg) flashcard deck generator using genanki."""

import hashlib
import html
import tempfile
from pathlib import Path

import genanki
from pydantic import BaseModel, Field

_MODEL_ID = 1607392319

_STUDAURA_MODEL = genanki.Model(
    _MODEL_ID,
    "StudAura Citation Card",
    fields=[
        {"name": "Question"},
        {"name": "Answer"},
        {"name": "Provenance"},
    ],
    templates=[
        {
            "name": "Card 1",
            "qfmt": "<div style='font-size:18px;font-weight:600;'>{{Question}}</div>",
            "afmt": (
                "{{FrontSide}}<hr id='answer'>"
                "<div style='font-size:16px;'>{{Answer}}</div>"
                "<div style='margin-top:12px;font-size:12px;color:#64748b;'>{{Provenance}}</div>"
            ),
        }
    ],
)


class AnkiCardInput(BaseModel):
    """Single verified Q&A or concept card with source provenance."""

    question: str = Field(min_length=1)
    answer: str = Field(min_length=1)
    file_name: str = Field(min_length=1)
    page_number: int = Field(ge=1)
    paragraph_index: int | None = Field(default=None, ge=0)


class AnkiExportRequest(BaseModel):
    """Request payload for POST /api/export/anki."""

    deck_name: str = Field(default="StudAura Study Deck", min_length=1)
    cards: list[AnkiCardInput] = Field(min_length=1)


def _stable_deck_id(deck_name: str) -> int:
    digest = hashlib.sha256(deck_name.encode("utf-8")).hexdigest()[:8]
    return int(digest, 16)


def build_anki_deck_bytes(deck_name: str, cards: list[AnkiCardInput]) -> bytes:
    """Build an Anki .apkg archive in memory-backed temp storage and return its bytes."""
    deck = genanki.Deck(_stable_deck_id(deck_name), deck_name)
    for card in cards:
        provenance = f"Source: {card.file_name} — Page {card.page_number}"
        if card.paragraph_index is not None:
            provenance += f", Paragraph {card.paragraph_index}"

        note = genanki.Note(
            model=_STUDAURA_MODEL,
            fields=[
                html.escape(card.question),
                html.escape(card.answer),
                html.escape(provenance),
            ],
        )
        deck.add_note(note)

    # A temp *directory* is used because an open NamedTemporaryFile cannot be
    # re-opened by name on Windows, which made export fail for local Windows users.
    with tempfile.TemporaryDirectory() as tmp_dir:
        apkg_path = Path(tmp_dir) / "deck.apkg"
        genanki.Package(deck).write_to_file(str(apkg_path))
        return apkg_path.read_bytes()
