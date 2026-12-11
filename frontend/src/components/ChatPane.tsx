"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { readErrorDetail } from "@/lib/http";
import { friendlyReason, LANGUAGE_OPTIONS } from "@/lib/plain";
import { parseSseBuffer } from "@/lib/sse";
import type { ChatMessage, CitationDetail } from "@/lib/types";

interface ChatPaneProps {
  selectedSourceId: string | null;
  onSelectCitation: (citation: CitationDetail) => void;
  /** Called after every finished query (verified, refused or failed). */
  onQueryComplete?: () => void;
}

interface AnkiCardPayload {
  question: string;
  answer: string;
  file_name: string;
  page_number: number;
  paragraph_index: number;
}

interface StreamPayload {
  token?: string;
  answer?: string;
  verification_status?: "verified" | "refused";
  citations?: Record<string, CitationDetail>;
  reason?: string | null;
}

function toAnkiCard(message: ChatMessage): AnkiCardPayload | null {
  if (message.verification_status !== "verified" || !message.citations) {
    return null;
  }
  const firstCitation = Object.values(message.citations)[0];
  if (!firstCitation) return null;
  return {
    question: message.question ?? "Verified Concept",
    answer: message.content,
    file_name: firstCitation.file_name,
    page_number: firstCitation.page_number,
    paragraph_index: firstCitation.paragraph_index,
  };
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Revoke on the next tick so every browser has started the download.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function renderMessageWithCitations(
  content: string,
  citations: Record<string, CitationDetail> | undefined,
  onSelectCitation: (citation: CitationDetail) => void,
): ReactNode {
  const parts = content.split(/(\[c\d+\])/g);
  return parts.map((part, idx) => {
    const match = /^\[(c\d+)\]$/.exec(part);
    if (match && citations && citations[match[1]]) {
      const citation = citations[match[1]];
      return (
        <button
          key={`${part}-${idx}`}
          type="button"
          onClick={() => onSelectCitation(citation)}
          title={`Show where this came from: ${citation.file_name}, page ${citation.page_number}`}
          aria-label={`Citation ${match[1]}: ${citation.file_name}, page ${citation.page_number}, paragraph ${citation.paragraph_index}`}
          className="font-mono-code mx-0.5 inline-flex items-center rounded border border-[#14532D]/30 bg-[#14532D]/10 px-1.5 py-0.5 text-[11px] font-semibold text-[#14532D] transition hover:bg-[#14532D] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] focus-visible:ring-offset-1"
        >
          [{match[1]}]
        </button>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function ChatPane({
  selectedSourceId,
  onSelectCitation,
  onQueryComplete,
}: ChatPaneProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [query, setQuery] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [targetLanguage, setTargetLanguage] = useState<string>("");
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSuggestions([]);
    if (!selectedSourceId) return;
    let active = true;
    fetch(`/api/sources/${encodeURIComponent(selectedSourceId)}/suggestions`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? (res.json() as Promise<string[]>) : []))
      .then((list) => {
        if (active) setSuggestions(list);
      })
      .catch(() => {
        // Suggestions are a nice-to-have; the question box still works without them.
      });
    return () => {
      active = false;
    };
  }, [selectedSourceId]);

  const verifiedCards = messages
    .map(toAnkiCard)
    .filter((card): card is AnkiCardPayload => card !== null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  function updateAssistant(id: string, patch: Partial<ChatMessage>) {
    setMessages((prev) =>
      prev.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    );
  }

  async function exportDeck(exportKey: string, cards: AnkiCardPayload[]) {
    if (cards.length === 0) return;
    setExportingId(exportKey);
    setExportError(null);
    try {
      const res = await fetch("/api/export/anki", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deck_name: "StudAura Study Deck", cards }),
      });
      if (!res.ok) {
        setExportError(await readErrorDetail(res, "Couldn't save the flashcards."));
        return;
      }
      downloadBlob(await res.blob(), "studaura-deck.apkg");
    } catch {
      setExportError(
        "Couldn't save the flashcards: StudAura's engine isn't running.",
      );
    } finally {
      setExportingId(null);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void askQuestion(query);
  }

  async function askQuestion(raw: string) {
    const trimmed = raw.trim();
    if (!trimmed || isStreaming) return;

    const stamp = Date.now();
    const userMsg: ChatMessage = {
      id: `user-${stamp}`,
      role: "user",
      content: trimmed,
    };
    const assistantId = `assistant-${stamp}`;
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: "assistant",
      question: trimmed,
      content: "",
      verification_status: "streaming",
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setQuery("");
    setIsStreaming(true);

    let receivedVerdict = false;
    const applyEvent = (eventName: string, rawData: string) => {
      let payload: StreamPayload;
      try {
        payload = JSON.parse(rawData) as StreamPayload;
      } catch {
        return;
      }
      if (eventName === "token" && payload.token) {
        const token = payload.token;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, content: `${m.content}${token}` }
              : m,
          ),
        );
      } else if (eventName === "citations") {
        receivedVerdict = true;
        updateAssistant(assistantId, {
          content: payload.answer ?? "",
          verification_status: payload.verification_status ?? "refused",
          citations: payload.citations ?? {},
          reason: payload.reason ?? null,
        });
      }
    };

    try {
      const response = await fetch("/api/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: trimmed,
          top_k: 5,
          source_id: selectedSourceId,
          target_language: targetLanguage || null,
        }),
      });

      if (!response.ok) {
        updateAssistant(assistantId, {
          content: await readErrorDetail(
            response,
            `The question could not be processed (HTTP ${response.status}).`,
          ),
          verification_status: "error",
        });
        return;
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error("Streaming reader unavailable");
      }

      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        const { events, rest } = parseSseBuffer(
          done ? `${buffer}\n\n` : buffer,
        );
        buffer = rest;
        for (const evt of events) applyEvent(evt.event, evt.data);
        if (done) break;
      }

      if (!receivedVerdict) {
        updateAssistant(assistantId, {
          content:
            "The answer stream ended before verification finished. Please try again.",
          verification_status: "error",
          citations: {},
        });
      }
    } catch {
      updateAssistant(assistantId, {
        content:
          "StudAura's engine isn't running. Open the home page for help, then try again.",
        verification_status: "error",
        citations: {},
      });
    } finally {
      setIsStreaming(false);
      onQueryComplete?.();
    }
  }

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-lg border border-[#E5E0D5] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E0D5] bg-[#FAF8F5] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#57534E]">
            Ask your notes
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={verifiedCards.length === 0 || exportingId !== null}
            onClick={() => void exportDeck("all", verifiedCards)}
            title="Download every checked answer as flashcards for the free Anki app (.apkg)"
            className="rounded border border-[#E5E0D5] bg-white px-2.5 py-1 text-xs font-medium text-[#18181B] transition hover:border-[#14532D] hover:text-[#14532D] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] disabled:opacity-40"
          >
            {exportingId === "all"
              ? "Saving…"
              : `Save all as flashcards (${verifiedCards.length})`}
          </button>
          <label className="flex items-center gap-2 text-xs text-[#57534E]">
            <span>Explain in</span>
            <select
              aria-label="Language for explanations"
              value={targetLanguage}
              onChange={(e) => setTargetLanguage(e.target.value)}
              className="rounded border border-[#E5E0D5] bg-white px-2 py-1 text-xs text-[#18181B]"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {exportError && (
        <p
          role="alert"
          className="border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs text-amber-900"
        >
          {exportError}
        </p>
      )}

      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        {messages.length === 0 && (
          <div className="mx-auto max-w-md py-12 text-center">
            <p className="font-editorial text-xl text-[#18181B]">
              Ask anything about your notes
            </p>
            <p className="mt-2 text-sm leading-relaxed text-[#6E685F]">
              Every sentence in an answer is checked against your notes and
              gets a number you can click to see the page. If your notes
              don&apos;t cover it, StudAura says so instead of guessing.
            </p>
            {suggestions.length > 0 && (
              <div className="mt-6">
                <p className="text-xs font-medium uppercase tracking-wider text-[#78716C]">
                  Try asking
                </p>
                <ul className="mt-2 flex flex-col gap-2">
                  {suggestions.map((s) => (
                    <li key={s}>
                      <button
                        type="button"
                        disabled={isStreaming}
                        onClick={() => void askQuestion(s)}
                        className="w-full rounded-lg border border-[#E5E0D5] bg-[#FAF8F5] px-3 py-2 text-left text-sm text-[#18181B] transition hover:border-[#14532D] hover:text-[#14532D] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#14532D] disabled:opacity-50"
                      >
                        {s}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`rounded-lg border p-4 text-sm leading-relaxed ${
              msg.role === "user"
                ? "ml-10 border-[#E5E0D5] bg-[#FAF8F5] text-[#18181B]"
                : msg.verification_status === "refused"
                  ? "mr-6 border-rose-200 bg-rose-50/60 text-rose-950"
                  : msg.verification_status === "error"
                    ? "mr-6 border-amber-300 bg-amber-50/70 text-amber-950"
                    : "mr-6 border-[#E5E0D5] bg-white text-[#18181B]"
            }`}
          >
            {msg.role === "assistant" && (
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span
                  className={`font-mono-code inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-[11px] font-medium ${
                    msg.verification_status === "verified"
                      ? "bg-emerald-50 text-[#14532D]"
                      : msg.verification_status === "refused"
                        ? "bg-rose-100 text-[#9F1239]"
                        : msg.verification_status === "error"
                          ? "bg-amber-100 text-amber-900"
                          : "bg-stone-100 text-[#57534E]"
                  }`}
                >
                  {msg.verification_status === "verified"
                    ? "✓ Checked against your notes"
                    : msg.verification_status === "refused"
                      ? friendlyReason(msg.reason).badge
                      : msg.verification_status === "error"
                        ? "Something went wrong"
                        : "Checking your notes…"}
                </span>

                {msg.verification_status === "verified" &&
                  msg.citations &&
                  Object.keys(msg.citations).length > 0 && (
                    <button
                      type="button"
                      disabled={exportingId !== null}
                      onClick={() => {
                        const card = toAnkiCard(msg);
                        if (card) void exportDeck(msg.id, [card]);
                      }}
                      className="rounded border border-[#E5E0D5] bg-[#FAF8F5] px-2.5 py-1 text-xs font-medium text-[#18181B] transition hover:border-[#14532D] hover:text-[#14532D] disabled:opacity-50"
                    >
                      {exportingId === msg.id ? "Saving…" : "Save as flashcard"}
                    </button>
                  )}
              </div>
            )}

            <div>
              {msg.role === "assistant"
                ? renderMessageWithCitations(
                    msg.content,
                    msg.citations,
                    onSelectCitation,
                  )
                : msg.content}
            </div>

            {msg.role === "assistant" &&
              msg.verification_status === "refused" &&
              msg.reason && (
                <div className="mt-2 text-xs leading-snug text-rose-900/80">
                  <p>{friendlyReason(msg.reason).message}</p>
                  {friendlyReason(msg.reason).tip && (
                    <p className="mt-1">Tip: {friendlyReason(msg.reason).tip}</p>
                  )}
                  <details className="mt-1.5">
                    <summary className="cursor-pointer text-[11px] text-rose-900/60">
                      Technical details
                    </summary>
                    <p className="font-mono-code mt-1 text-[11px] text-rose-900/60">
                      {msg.reason}
                    </p>
                  </details>
                </div>
              )}

            {msg.role === "assistant" &&
              msg.citations &&
              Object.keys(msg.citations).length > 0 && (
                <div className="mt-3 space-y-1.5 border-t border-[#E5E0D5] pt-2.5">
                  {Object.entries(msg.citations).map(([marker, detail]) => (
                    <button
                      key={marker}
                      type="button"
                      onClick={() => onSelectCitation(detail)}
                      className="flex w-full items-start gap-2 rounded border border-transparent px-2 py-1 text-left text-xs text-[#57534E] transition hover:border-[#E5E0D5] hover:bg-[#FAF8F5]"
                    >
                      <span className="font-mono-code font-semibold text-[#14532D]">
                        [{marker}]
                      </span>
                      <span className="truncate">
                        {detail.file_name}, page {detail.page_number}: &ldquo;
                        {detail.verbatim_quote}&rdquo;
                      </span>
                    </button>
                  ))}
                </div>
              )}
          </div>
        ))}
        <div ref={scrollEndRef} />
      </div>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="flex gap-2 border-t border-[#E5E0D5] bg-[#FAF8F5] p-3"
      >
        <input
          type="text"
          aria-label="Question about your sources"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Ask a question about your notes…"
          className="flex-1 rounded-md border border-[#D6D0C4] bg-white px-3 py-2 text-sm text-[#18181B] placeholder-[#A8A29E] focus:border-[#14532D] focus:outline-none"
        />
        <button
          type="submit"
          disabled={isStreaming || !query.trim()}
          className="rounded-md bg-[#14532D] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#166534] disabled:opacity-40"
        >
          {isStreaming ? "Checking…" : "Ask"}
        </button>
      </form>
    </div>
  );
}
