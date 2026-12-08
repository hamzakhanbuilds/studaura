"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import type { ChatMessage, CitationDetail } from "@/lib/types";

interface ChatPaneProps {
  selectedSourceId: string | null;
  onSelectCitation: (citation: CitationDetail) => void;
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
          title={`${citation.file_name} — Page ${citation.page_number}, Para ${citation.paragraph_index}`}
          className="font-mono-code mx-0.5 inline-flex items-center rounded border border-[#14532D]/30 bg-[#14532D]/10 px-1.5 py-0.5 text-[11px] font-semibold text-[#14532D] transition hover:bg-[#14532D] hover:text-white"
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
}: ChatPaneProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [query, setQuery] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [targetLanguage, setTargetLanguage] = useState<string>("");
  const [exportingId, setExportingId] = useState<string | null>(null);

  async function handleExportAnki(message: ChatMessage) {
    if (!message.citations) return;
    const firstCitation = Object.values(message.citations)[0];
    if (!firstCitation) return;

    setExportingId(message.id);
    try {
      const res = await fetch("/api/export/anki", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deck_name: "VeriScholar Study Deck",
          cards: [
            {
              question: message.question ?? "Verified Concept",
              answer: message.content,
              file_name: firstCitation.file_name,
              page_number: firstCitation.page_number,
              paragraph_index: firstCitation.paragraph_index,
            },
          ],
        }),
      });
      if (!res.ok) return;

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "verischolar-deck.apkg";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } finally {
      setExportingId(null);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed || isStreaming) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: trimmed,
    };
    const assistantId = `assistant-${Date.now()}`;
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

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error("Streaming reader unavailable");
      }

      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const blocks = buffer.split("\n\n");
        buffer = blocks.pop() ?? "";

        for (const block of blocks) {
          if (!block.trim()) continue;
          let eventName = "message";
          let dataLine = "";
          for (const line of block.split("\n")) {
            if (line.startsWith("event: ")) {
              eventName = line.slice(7).trim();
            } else if (line.startsWith("data: ")) {
              dataLine = line.slice(6).trim();
            }
          }
          if (!dataLine) continue;
          const payload = JSON.parse(dataLine) as {
            token?: string;
            answer?: string;
            verification_status?: "verified" | "refused";
            citations?: Record<string, CitationDetail>;
            reason?: string | null;
          };

          if (eventName === "token" && payload.token) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: `${m.content}${payload.token}` }
                  : m,
              ),
            );
          } else if (eventName === "citations") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      content: payload.answer ?? m.content,
                      verification_status: payload.verification_status,
                      citations: payload.citations ?? {},
                      reason: payload.reason ?? null,
                    }
                  : m,
              ),
            );
          }
        }
      }
    } catch {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content:
                  "I couldn't find verified support for this in your uploaded materials.",
                verification_status: "refused",
              }
            : m,
        ),
      );
    } finally {
      setIsStreaming(false);
    }
  }

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-lg border border-[#E5E0D5] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E0D5] bg-[#FAF8F5] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#57534E]">
            Citation-Verified Q&amp;A
          </h2>
        </div>

        <label className="flex items-center gap-2 text-xs text-[#57534E]">
          <span>Bridge:</span>
          <select
            value={targetLanguage}
            onChange={(e) => setTargetLanguage(e.target.value)}
            className="rounded border border-[#E5E0D5] bg-white px-2 py-1 text-xs text-[#18181B]"
          >
            <option value="">English</option>
            <option value="hi">Hindi (hi)</option>
            <option value="es">Spanish (es)</option>
            <option value="fr">French (fr)</option>
          </select>
        </label>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        {messages.length === 0 && (
          <div className="mx-auto max-w-md py-12 text-center">
            <p className="font-editorial text-xl text-[#18181B]">
              Ask anything in your sources
            </p>
            <p className="mt-2 text-xs leading-relaxed text-[#6E685F]">
              Every claim is checked against retrieved page and paragraph spans.
              If your uploaded materials do not support an answer, VeriScholar
              refuses instead of guessing.
            </p>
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
                        : "bg-stone-100 text-[#57534E]"
                  }`}
                >
                  {msg.verification_status === "verified"
                    ? "Verified in Sources"
                    : msg.verification_status === "refused"
                      ? "Unverified / Not in Sources"
                      : "Verifying…"}
                </span>

                {msg.verification_status === "verified" &&
                  msg.citations &&
                  Object.keys(msg.citations).length > 0 && (
                    <button
                      type="button"
                      disabled={exportingId === msg.id}
                      onClick={() => void handleExportAnki(msg)}
                      className="rounded border border-[#E5E0D5] bg-[#FAF8F5] px-2.5 py-1 text-xs font-medium text-[#18181B] transition hover:border-[#14532D] hover:text-[#14532D] disabled:opacity-50"
                    >
                      {exportingId === msg.id
                        ? "Exporting…"
                        : "Export to Anki"}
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
                        {detail.file_name} (p.{detail.page_number}, ¶
                        {detail.paragraph_index}): &ldquo;
                        {detail.verbatim_quote}&rdquo;
                      </span>
                    </button>
                  ))}
                </div>
              )}
          </div>
        ))}
      </div>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="flex gap-2 border-t border-[#E5E0D5] bg-[#FAF8F5] p-3"
      >
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Ask a question grounded in your uploaded sources…"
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
