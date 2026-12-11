/**
 * Everyday wording for messages that come back from the engine.
 *
 * The backend keeps precise technical reasons (scores, model names) for developers;
 * students see a sentence that says what happened and what to try next. The
 * technical text is still available behind a "details" toggle.
 */

export interface FriendlyReason {
  /** Short label for the answer's badge. */
  badge: string;
  message: string;
  tip: string | null;
}

export function friendlyReason(reason: string | null | undefined): FriendlyReason {
  const raw = (reason ?? "").trim();
  const lower = raw.toLowerCase();
  if (!raw) {
    return {
      badge: "Not found in your notes",
      message: "Your notes don't seem to cover this.",
      tip: "Try different words, or add the chapter that covers it.",
    };
  }
  if (lower.includes("no matching chunks") || lower.includes("no chunks retrieved")) {
    return {
      badge: "Not found in your notes",
      message: "None of your notes mention this yet.",
      tip: "Check the spelling, use words from your notes, or add the file that covers it.",
    };
  }
  if (lower.includes("rrf score")) {
    return {
      badge: "Not found in your notes",
      message: "Your notes only touch on this loosely, so StudAura won't guess.",
      tip: "Ask about one specific idea, using the words your notes use.",
    };
  }
  if (lower.includes("ollama") || lower.includes("could not generate")) {
    return {
      badge: "Local AI not set up yet",
      message: "The local AI isn't ready, so StudAura can't write an answer yet.",
      tip: "Open the Ollama app and finish the setup steps on the home page.",
    };
  }
  if (lower.includes("insufficient evidence")) {
    return {
      badge: "Not found in your notes",
      message: "The AI read your notes and found nothing that answers this.",
      tip: "Add the chapter that covers it, or ask about something your notes discuss.",
    };
  }
  if (
    lower.includes("citation") ||
    lower.includes("uncited") ||
    lower.includes("unsupported") ||
    lower.includes("overlap")
  ) {
    return {
      badge: "Held back: not backed by your notes",
      message: "The draft answer said things your notes don't back up, so StudAura held it back.",
      tip: "Try a narrower question, like one fact or one definition.",
    };
  }
  return {
    badge: "Not found in your notes",
    message: "StudAura couldn't back this up from your notes.",
    tip: null,
  };
}

/** Turn the ingest result into one short, friendly status line. */
export function friendlyUploadStatus(
  fileName: string,
  sections: number,
  warnings: string[] = [],
): string {
  if (sections === 0) {
    return `We couldn't find any text in ${fileName}. If it's a photo, try a sharper, well-lit picture.`;
  }
  const notes: string[] = [];
  if (warnings.some((w) => w.toLowerCase().includes("ocr"))) {
    notes.push("some handwriting was hard to read, so double-check those parts");
  }
  if (warnings.some((w) => w.toLowerCase().includes("vector") || w.toLowerCase().includes("ollama"))) {
    notes.push("smart search will switch on once the local AI is set up");
  }
  const base = `Added ${fileName} (${sections} section${sections === 1 ? "" : "s"}).`;
  return notes.length ? `${base} Note: ${notes.join("; ")}.` : base;
}

export const LANGUAGE_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "", label: "English" },
  { value: "hi", label: "Hindi" },
  { value: "es", label: "Spanish" },
  { value: "fr", label: "French" },
];
