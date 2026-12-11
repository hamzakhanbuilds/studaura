"use client";

import Link from "next/link";
import { useEffect, useState, type ChangeEvent } from "react";
import { ChatPane } from "@/components/ChatPane";
import { MetricsDrawer } from "@/components/MetricsDrawer";
import { SourceViewer } from "@/components/SourceViewer";
import { readErrorDetail } from "@/lib/http";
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
  const [deleting, setDeleting] = useState(false);
  const [metricsVersion, setMetricsVersion] = useState(0);

  async function refreshSources(selectId?: string | null) {
    try {
      const res = await fetch("/api/sources", { cache: "no-store" });
      if (!res.ok) {
        setUploadStatus(await readErrorDetail(res, "Could not load sources."));
        return;
      }
      const list = (await res.json()) as SourceSummary[];
      setSources(list);
      if (selectId !== undefined) {
        setSelectedSourceId(selectId);
      } else if (!selectedSourceId && list.length > 0) {
        setSelectedSourceId(list[0].source_id);
      }
    } catch {
      setUploadStatus("Couldn't reach the StudAura backend.");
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
      // Clear right away so the previous document's spans never show under the new name.
      setChunks([]);
      try {
        const res = await fetch(
          `/api/sources/${encodeURIComponent(selectedSourceId ?? "")}/chunks`,
          { cache: "no-store" },
        );
        if (!res.ok || !active) return;
        const data = (await res.json()) as ChunkSummary[];
        if (active) setChunks(data);
      } catch {
        // Backend unreachable: leave the viewer empty rather than stale.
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
      if (!res.ok) {
        setUploadStatus(await readErrorDetail(res, "Upload failed."));
        return;
      }
      const data = (await res.json()) as {
        source_id?: string;
        chunk_count?: number;
        warnings?: string[];
      };
      if (!data.source_id) {
        setUploadStatus("Upload failed.");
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
    } catch {
      setUploadStatus("Upload failed: couldn't reach the StudAura backend.");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function handleDeleteSource() {
    const target = sources.find((s) => s.source_id === selectedSourceId);
    if (!target) return;
    const confirmed = window.confirm(
      `Delete "${target.file_name}" and all of its indexed spans? This cannot be undone.`,
    );
    if (!confirmed) return;

    setDeleting(true);
    try {
      const res = await fetch(
        `/api/sources/${encodeURIComponent(target.source_id)}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        setUploadStatus(await readErrorDetail(res, "Delete failed."));
        return;
      }
      setHighlight(null);
      setCurrentPage(1);
      const next = sources.find((s) => s.source_id !== target.source_id);
      await refreshSources(next ? next.source_id : null);
      setUploadStatus(`Deleted ${target.file_name}.`);
    } catch {
      setUploadStatus("Delete failed: couldn't reach the StudAura backend.");
    } finally {
      setDeleting(false);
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
            StudAura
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
          {activeSource && (
            <button
              type="button"
              onClick={() => void handleDeleteSource()}
              disabled={deleting || uploading}
              aria-label={`Delete ${activeSource.file_name}`}
              className="rounded border border-[#E5E0D5] bg-white px-2 py-1 text-xs text-[#9F1239] transition hover:border-[#9F1239] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#9F1239] disabled:opacity-40"
            >
              {deleting ? "Deleting…" : "Delete"}
            </button>
          )}
        </div>

        <div className="flex items-center gap-3">
          <MetricsDrawer refreshKey={metricsVersion} />
          {uploadStatus && (
            <span
              role="status"
              title={uploadStatus}
              className="max-w-md truncate font-mono-code text-[11px] text-[#57534E]"
            >
              {uploadStatus}
            </span>
          )}
          <label className="cursor-pointer rounded-md bg-[#18181B] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-zinc-800">
            {uploading ? "Ingesting…" : "Upload Source"}
            <input
              type="file"
              accept=".pdf,.pptx,.png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff,.md,.markdown,.ipynb,.srt,.vtt"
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
            onQueryComplete={() => setMetricsVersion((v) => v + 1)}
          />
        </div>
      </main>
    </div>
  );
}
