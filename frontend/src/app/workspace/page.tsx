"use client";

import Link from "next/link";
import { useEffect, useState, type ChangeEvent } from "react";
import { ChatPane } from "@/components/ChatPane";
import { SourceViewer } from "@/components/SourceViewer";
import type {
  ActiveHighlight,
  ChunkSummary,
  CitationDetail,
  SourceSummary,
} from "@/lib/types";

export default function WorkspacePage() {
  const [sources, setSources] = useState<SourceSummary[]>([]);
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [chunks, setChunks] = useState<ChunkSummary[]>([]);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [highlight, setHighlight] = useState<ActiveHighlight | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  async function refreshSources(selectId?: string) {
    const res = await fetch("/api/sources", { cache: "no-store" });
    if (!res.ok) return;
    const list = (await res.json()) as SourceSummary[];
    setSources(list);
    if (selectId) {
      setSelectedSourceId(selectId);
    } else if (!selectedSourceId && list.length > 0) {
      setSelectedSourceId(list[0].source_id);
    }
  }

  useEffect(() => {
    void refreshSources();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedSourceId) {
      setChunks([]);
      return;
    }
    let active = true;
    async function loadChunks() {
      const res = await fetch(`/api/sources/${selectedSourceId}/chunks`, {
        cache: "no-store",
      });
      if (!res.ok || !active) return;
      const data = (await res.json()) as ChunkSummary[];
      if (active) {
        setChunks(data);
      }
    }
    void loadChunks();
    return () => {
      active = false;
    };
  }, [selectedSourceId]);

  async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadStatus(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/ingest", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as {
        source_id?: string;
        chunk_count?: number;
        warnings?: string[];
        detail?: string;
      };
      if (!res.ok || !data.source_id) {
        setUploadStatus(data.detail ?? "Upload failed");
        return;
      }
      setCurrentPage(1);
      setHighlight(null);
      await refreshSources(data.source_id);
      const warningText =
        data.warnings && data.warnings.length > 0
          ? ` (${data.warnings.join(" ")})`
          : "";
      setUploadStatus(
        `Ingested ${file.name} — ${data.chunk_count ?? 0} chunks${warningText}`,
      );
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  function handleSelectCitation(citation: CitationDetail) {
    setSelectedSourceId(citation.source_id);
    setCurrentPage(citation.page_number);
    setHighlight({
      source_id: citation.source_id,
      page_number: citation.page_number,
      paragraph_index: citation.paragraph_index,
      bbox: citation.bbox,
      verbatim_quote: citation.verbatim_quote,
    });
  }

  const activeSource =
    sources.find((s) => s.source_id === selectedSourceId) ?? null;

  return (
    <div className="flex h-screen flex-col bg-[#FAF8F5] text-[#18181B]">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E0D5] bg-white px-5 py-2.5">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="font-editorial text-lg font-semibold tracking-tight text-[#18181B] hover:text-[#14532D]"
          >
            VeriScholar
          </Link>
          <span className="text-[#D6D0C4]">/</span>
          <select
            aria-label="Select uploaded source"
            value={selectedSourceId ?? ""}
            onChange={(e) => {
              setSelectedSourceId(e.target.value || null);
              setCurrentPage(1);
              setHighlight(null);
            }}
            className="rounded border border-[#E5E0D5] bg-[#FAF8F5] px-2.5 py-1 text-xs text-[#18181B]"
          >
            {sources.length === 0 ? (
              <option value="">No sources uploaded</option>
            ) : (
              sources.map((src) => (
                <option key={src.source_id} value={src.source_id}>
                  {src.file_name} ({src.chunk_count} spans)
                </option>
              ))
            )}
          </select>
        </div>

        <div className="flex items-center gap-3">
          {uploadStatus && (
            <span className="max-w-md truncate font-mono-code text-[11px] text-[#57534E]">
              {uploadStatus}
            </span>
          )}
          <label className="cursor-pointer rounded-md bg-[#18181B] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-zinc-800">
            {uploading ? "Ingesting…" : "Upload Source"}
            <input
              type="file"
              accept=".pdf,.pptx,.png,.jpg,.jpeg,.webp"
              onChange={(e) => void handleFileUpload(e)}
              disabled={uploading}
              className="hidden"
            />
          </label>
        </div>
      </header>

      <main className="grid flex-1 grid-cols-1 gap-4 overflow-hidden p-4 lg:grid-cols-2">
        <div className="h-full overflow-hidden">
          <SourceViewer
            source={activeSource}
            chunks={chunks}
            currentPage={currentPage}
            onPageChange={setCurrentPage}
            highlight={highlight}
          />
        </div>
        <div className="h-full overflow-hidden">
          <ChatPane
            selectedSourceId={selectedSourceId}
            onSelectCitation={handleSelectCitation}
          />
        </div>
      </main>
    </div>
  );
}
