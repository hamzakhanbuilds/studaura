"""Plain-language first-run checklist built from the local runtime health checks.

Students who have never used a terminal need to know *what to do next*, not that
"Qdrant is ok". This module turns the raw health dictionaries into short steps with
everyday wording and, where a step needs one, the single command to paste.
"""

from typing import Any, Literal

from pydantic import BaseModel

StepState = Literal["done", "todo"]


class SetupStep(BaseModel):
    """One item of the first-run checklist."""

    id: str
    title: str
    state: StepState
    help: str
    command: str | None = None


class SetupStatus(BaseModel):
    """Everything the welcome screen needs to guide a first-time student."""

    ready: bool
    can_answer: bool
    headline: str
    detail: str
    steps: list[SetupStep]


def has_model(available: list[str], wanted: str) -> bool:
    """Return True when Ollama lists ``wanted`` (a bare name matches any tag of it)."""
    wanted = wanted.strip()
    if not wanted:
        return False
    for name in available:
        if name == wanted:
            return True
        if ":" not in wanted and name.split(":", 1)[0] == wanted:
            return True
        if wanted.endswith(":latest") and name == wanted.removesuffix(":latest"):
            return True
    return False


def build_setup_status(
    *,
    backend_ok: bool,
    ollama: dict[str, Any],
    chat_model: str,
    embedding_model: str,
    source_count: int,
) -> SetupStatus:
    """Combine runtime checks into an ordered, plain-language checklist."""
    ollama_ok = ollama.get("status") == "ok"
    models = [str(m) for m in ollama.get("models", []) or []]
    chat_ok = ollama_ok and has_model(models, chat_model)
    embed_ok = ollama_ok and has_model(models, embedding_model)

    steps = [
        SetupStep(
            id="app",
            title="StudAura is running",
            state="done" if backend_ok else "todo",
            help=(
                "The study app itself is up."
                if backend_ok
                else "Start StudAura again (for example with `docker compose up`), "
                "then reload this page."
            ),
        ),
        SetupStep(
            id="ollama",
            title="Open the free local AI app (Ollama)",
            state="done" if ollama_ok else "todo",
            help=(
                "Ollama is open. It runs the AI on your own computer, so your notes never leave it."
                if ollama_ok
                else "Install Ollama from ollama.com and open it, like any other app. "
                "It runs the AI on your own computer, so your notes never leave it."
            ),
        ),
        SetupStep(
            id="chat_model",
            title="Download the answer model (one time, about 4.7 GB)",
            state="done" if chat_ok else "todo",
            help=(
                "Downloaded. This is the model that writes your answers."
                if chat_ok
                else "Open Terminal (Mac) or Command Prompt (Windows), paste this "
                "line, and press Enter. Leave it running until it says success."
            ),
            command=None if chat_ok else f"ollama pull {chat_model}",
        ),
        SetupStep(
            id="embedding_model",
            title="Download the search helper (one time, about 270 MB)",
            state="done" if embed_ok else "todo",
            help=(
                "Downloaded. This helps StudAura find the right page even when you "
                "use different words than your notes."
                if embed_ok
                else "Paste this line the same way. It helps StudAura find the right "
                "page even when you use different words than your notes."
            ),
            command=None if embed_ok else f"ollama pull {embedding_model}",
        ),
        SetupStep(
            id="notes",
            title="Add your first notes",
            state="done" if source_count > 0 else "todo",
            help=(
                f"You have {source_count} file{'s' if source_count != 1 else ''} ready to study."
                if source_count > 0
                else "Drop in a PDF, slides, a photo of handwritten notes, or try the "
                "sample notes first."
            ),
        ),
    ]

    remaining = sum(1 for step in steps if step.state == "todo")
    can_answer = backend_ok and chat_ok
    ready = remaining == 0
    if ready:
        headline = "You're all set"
        detail = "Ask a question and every answer will point to the page it came from."
    elif can_answer:
        headline = f"Almost there: {remaining} step{'s' if remaining != 1 else ''} left"
        detail = "StudAura can already answer. The steps below make it even better."
    else:
        headline = f"{remaining} quick step{'s' if remaining != 1 else ''} before your first answer"
        detail = (
            "You can already add notes and read them. Answers need the free local AI, "
            "which takes a few minutes to set up once."
        )
    return SetupStatus(
        ready=ready, can_answer=can_answer, headline=headline, detail=detail, steps=steps
    )
