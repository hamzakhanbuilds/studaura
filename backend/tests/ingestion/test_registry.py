"""Tests for IngestionPlugin auto-discovery and dispatch registry."""

import pytest

from app.ingestion.plugins.ocr_plugin import OCRPlugin
from app.ingestion.plugins.pdf_plugin import PDFPlugin
from app.ingestion.plugins.pptx_plugin import PPTXPlugin
from app.ingestion.registry import PluginRegistry, UnsupportedFileTypeError


def test_registry_discovers_builtin_plugins() -> None:
    """PluginRegistry.discover() should load PDF, PPTX, and OCR plugins."""
    registry = PluginRegistry.discover()
    plugin_types = {type(p) for p in registry.list_plugins()}
    assert {PDFPlugin, PPTXPlugin, OCRPlugin}.issubset(plugin_types)


def test_registry_dispatches_by_extension_and_mime() -> None:
    """Registry should resolve plugins by MIME type or extension."""
    registry = PluginRegistry.discover()

    assert isinstance(registry.get_plugin("application/pdf", ".pdf"), PDFPlugin)
    assert isinstance(
        registry.get_plugin(
            "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            ".pptx",
        ),
        PPTXPlugin,
    )
    assert isinstance(registry.get_plugin("image/png", ".png"), OCRPlugin)
    assert isinstance(registry.get_plugin("", "jpg"), OCRPlugin)


def test_registry_raises_for_unsupported_type() -> None:
    """Unsupported extensions and MIME types should raise UnsupportedFileTypeError."""
    registry = PluginRegistry.discover()
    with pytest.raises(UnsupportedFileTypeError):
        registry.get_plugin("application/octet-stream", ".exe")
