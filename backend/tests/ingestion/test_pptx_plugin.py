"""Tests for PPTXPlugin."""

from pathlib import Path

from pptx import Presentation

from app.ingestion.plugins.pptx_plugin import PPTXPlugin


def test_pptx_plugin_extracts_slides_tables_and_notes(tmp_path: Path) -> None:
    """PPTXPlugin should map slide_index to page_number and extract bullets, tables, and notes."""
    pptx_path = tmp_path / "deck.pptx"
    prs = Presentation()

    slide1 = prs.slides.add_slide(prs.slide_layouts[1])
    slide1.shapes.title.text = "Linear Algebra"
    slide1.placeholders[1].text = "Eigenvalues and eigenvectors\nSpectral theorem"
    slide1.notes_slide.notes_text_frame.text = "Emphasize symmetric matrices."

    slide2 = prs.slides.add_slide(prs.slide_layouts[5])
    slide2.shapes.title.text = "Summary Table"
    table = slide2.shapes.add_table(2, 2, 100, 100, 400, 200).table
    table.cell(0, 0).text = "Concept"
    table.cell(0, 1).text = "Property"
    table.cell(1, 0).text = "Determinant"
    table.cell(1, 1).text = "Product of eigenvalues"

    prs.save(pptx_path)

    plugin = PPTXPlugin()
    chunks = plugin.extract(pptx_path, source_id="src-pptx-1")

    assert all(c.source_id == "src-pptx-1" for c in chunks)
    assert all(c.file_type == "pptx" for c in chunks)

    slide1_chunks = [c for c in chunks if c.page_number == 1]
    slide2_chunks = [c for c in chunks if c.page_number == 2]

    assert any("Linear Algebra" in c.text for c in slide1_chunks)
    assert any("Spectral theorem" in c.text for c in slide1_chunks)
    assert any("[Speaker Notes] Emphasize symmetric matrices." in c.text for c in slide1_chunks)
    assert any("Determinant | Product of eigenvalues" in c.text for c in slide2_chunks)

    assert [c.paragraph_index for c in slide1_chunks] == list(range(len(slide1_chunks)))
    assert [c.paragraph_index for c in slide2_chunks] == list(range(len(slide2_chunks)))


def test_pptx_plugin_extracts_text_inside_grouped_shapes(tmp_path: Path) -> None:
    """Diagrams built from grouped text boxes are common in lecture decks."""
    from pptx.util import Inches

    pptx_path = tmp_path / "grouped.pptx"
    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    group = slide.shapes.add_group_shape()
    box = group.shapes.add_textbox(Inches(1), Inches(1), Inches(3), Inches(1))
    box.text_frame.text = "Krebs cycle produces NADH"
    prs.save(pptx_path)

    chunks = PPTXPlugin().extract(pptx_path)

    assert any("Krebs cycle produces NADH" in c.text for c in chunks)
