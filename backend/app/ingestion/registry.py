"""Auto-discovering registry for IngestionPlugin implementations."""

import importlib
import inspect
import pkgutil
from collections.abc import Iterable

import app.ingestion.plugins as plugins_pkg
from app.ingestion.base import IngestionPlugin


class UnsupportedFileTypeError(ValueError):
    """Raised when no registered IngestionPlugin supports the given file."""


class PluginRegistry:
    """Discovers and dispatches IngestionPlugin instances."""

    def __init__(self, plugins: Iterable[IngestionPlugin] | None = None) -> None:
        self._plugins: list[IngestionPlugin] = list(plugins) if plugins is not None else []

    @classmethod
    def discover(cls) -> "PluginRegistry":
        """Auto-discover all concrete IngestionPlugin subclasses in app.ingestion.plugins."""
        discovered: list[IngestionPlugin] = []
        for module_info in pkgutil.iter_modules(plugins_pkg.__path__):
            if module_info.name.startswith("_"):
                continue
            module = importlib.import_module(f"{plugins_pkg.__name__}.{module_info.name}")
            for _, obj in inspect.getmembers(module, inspect.isclass):
                if (
                    issubclass(obj, IngestionPlugin)
                    and obj is not IngestionPlugin
                    and not inspect.isabstract(obj)
                ):
                    discovered.append(obj())
        return cls(discovered)

    def register(self, plugin: IngestionPlugin) -> None:
        """Register an IngestionPlugin instance."""
        self._plugins.append(plugin)

    def list_plugins(self) -> list[IngestionPlugin]:
        """Return all registered plugins."""
        return list(self._plugins)

    def get_plugin(self, mime_type: str, extension: str) -> IngestionPlugin:
        """Return the first plugin supporting the given MIME type or extension."""
        norm_mime = (mime_type or "").lower().strip()
        norm_ext = (extension or "").lower().strip()
        if norm_ext and not norm_ext.startswith("."):
            norm_ext = f".{norm_ext}"

        for plugin in self._plugins:
            if plugin.supports(norm_mime, norm_ext):
                return plugin

        raise UnsupportedFileTypeError(
            f"No ingestion plugin supports mime_type='{norm_mime}', extension='{norm_ext}'"
        )
