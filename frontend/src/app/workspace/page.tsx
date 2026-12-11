"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { ChatPane } from "@/components/ChatPane";
import { MetricsDrawer } from "@/components/MetricsDrawer";
import { SetupGuide } from "@/components/SetupGuide";
import { SourceViewer } from "@/components/SourceViewer";
import { readErrorDetail } from "@/lib/http";
import { friendlyUploadStatus } from "@/lib/plain";
import { useSetupStatus } from "@/lib/useSetupStatus";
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
  const [loaded, setLoaded] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const sampleRequested = useRef(false);
  const setup = useSetupStatus();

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
      setUploadStatus("StudAura's engine isn't running. Open the home page for help.");
    } finally {
      setLoaded(true);
    }
  }

  useEffect(() => {
    void refreshSources();
    // "Try it with sample notes" on the home page links here with ?sample=<id>.
    const sample = new URLSearchParams(window.location.search).get("sample");
    if (sample && !sampleRequested.current) {
      sampleRequested.current = true;
      window.history.replaceState(null, "", "/workspace");
      void loadSample(sample);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadSample(sampleId: string) {
    setLoadingSample(true);
    setUploadStatus(null);
    try {
      const res = await fetch(`/api/samples/${encodeURIComponent(sampleId)}`, {
        method: "POST",
      });
      if (!res.ok) {
        setUploadStatus(await readErrorDetail(res, "Couldn't add the sample notes."));
        return;
      }
      const data = (await res.json()) as { source_id: string; chunk_count: number };
      setCurrentPage(1);
      setHighlight(null);
      await refreshSources(data.source_id);
      void setup.refresh();
      setUploadStatus("Sample notes added. Try one of the suggested questions.");
    } catch {
      setUploadStatus("StudAura's engine isn't running. Open the home page for help.");
    } finally {
      setLoadingSample(false);
    }
  }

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
    e.target.value = "";
    if (file) await uploadFile(file);
  }

  function handleDrop(e: DragEvent<HTMLElement>) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && !uploading) void uploadFile(file);
  }

  async function uploadFile(file: File) {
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
      void setup.refresh();
      setUploadStatus(
        friendlyUploadStatus(file.name, data.chunk_count ?? 0, data.warnings ?? []),
      );
    } catch {
      setUploadStatus("Couldn't add the file: StudAura's engine isn't running.");
    } finally {
      setUploading(false);
    }
  }

  async function handleDeleteSource() {
    const target = sources.find((s) => s.source_id === selectedSourceId);
    if (!target) return;
    const confirmed = window.confirm(
      `Remove "${target.file_name}" from StudAura? You can add it again later.`,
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
      setUploadStatus(`Removed ${target.file_name}.`);
    } catch {
      setUploadStatus("Couldn't remove the file: StudAura's engine isn't running.");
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

  const ACCEPT =
    ".pdf,.pptx,.png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff,.md,.markdown,.ipynb,.srt,.vtt";
  const showWelcome = loaded && sources.length === 0;
  const needsAiSetup = setup.status !== null && !setup.status.can_answer;

  return (
    <div
      className="relative flex h-screen flex-col bg-[#FAF8F5] text-[#18181B]"
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragging) setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={handleDrop}
    >
      {dragging && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-3 z-50 flex items-center justify-center rounded-2xl border-2 border-dashed border-[#14532D] bg-[#14532D]/10 text-lg font-medium text-[#14532D]"
        >
          Drop your file to add it
        </div>
      )}

      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E0D5] bg-white px-5 py-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/"
            className="font-editorial text-lg font-semibold tracking-tight text-[#18181B] hover:text-[#14532D]"
          >
            StudAura
          </Link>
          {sources.length > 0 && (
            <>
              <span className="text-[#D6D0C4]">/</span>
              <label className="flex items-center gap-2 text-xs text-[#57534E]">
                <span>Studying</span>
                <select
                  aria-label="Choose which notes to study"
                  value={selectedSourceId ?? ""}
                  onChange={(e) => {
                    setSelectedSourceId(e.target.value || null);
                    setCurrentPage(1);
                    setHighlight(null);
                  }}
                  className="max-w-[16rem] rounded border border-[#E5E0D5] bg-[#FAF8F5] px-2.5 py-1 text-xs text-[#18181B]"
                >
                  {sources.map((src) => (
                    <option key={src.source_id} value={src.source_id}>
                      {src.file_name} ({src.chunk_count} section{src.chunk_count === 1 ? "" : "s"})
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          {activeSource && (
            <button
              type="button"
              onClick={() => void handleDeleteSource()}
              disabled={deleting || uploading}
              aria-label={`Remove ${activeSource.file_name}`}
              className="rounded border border-[#E5E0D5] bg-white px-2 py-1 text-xs text-[#9F1239] transition hover:border-[#9F1239] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#9F1239] disabled:opacity-40"
            >
              {deleting ? "Removing…" : "Remove"}
            </button>
          )}
        </div>

        <div className="flex items-center gap-3">
          <MetricsDrawer refreshKey={metricsVersion} />
          {uploadStatus && (
            <span
              role="status"
              title={uploadStatus}
              className="max-w-md truncate text-xs text-[#57534E]"
            >
              {uploadStatus}
            </span>
          )}
          <label className="cursor-pointer rounded-md bg-[#18181B] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-zinc-800 focus-within:ring-2 focus-within:ring-[#14532D]">
            {uploading ? "Reading your file…" : "+ Add notes"}
            <input
              type="file"
              accept={ACCEPT}
              onChange={(e) => void handleFileUpload(e)}
              disabled={uploading}
              className="sr-only"
            />
          </label>
        </div>
      </header>

      {needsAiSetup && !showWelcome && (
        <p
          role="note"
          className="border-b border-amber-200 bg-amber-50 px-5 py-2 text-xs text-amber-900"
        >
          You can read and search your notes now. To get written answers, finish setting up
          the free local AI.{" "}
          <Link href="/" className="font-semibold underline underline-offset-2">
            Show me how
          </Link>
        </p>
      )}

      {showWelcome ? (
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto grid max-w-5xl gap-6 px-5 py-10 lg:grid-cols-[1.2fr_1fr]">
            <section aria-labelledby="welcome-heading">
              <h1
                id="welcome-heading"
                className="font-editorial text-3xl font-medium tracking-tight sm:text-4xl"
              >
                Let&apos;s add your first notes
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[#57534E]">
                StudAura only answers from files you add here, and it shows the page for every
                sentence.
              </p>

              <label className="mt-6 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#D6D0C4] bg-white px-6 py-12 text-center transition hover:border-[#14532D] focus-within:border-[#14532D]">
                <span aria-hidden="true" className="text-3xl">
                  📄
                </span>
                <span className="mt-3 text-base font-semibold">
                  {uploading ? "Reading your file…" : "Drag a file here, or click to choose"}
                </span>
                <span className="mt-1 text-xs text-[#6E685F]">
                  PDF, PowerPoint, photos of notes, Markdown, Jupyter, or lecture subtitles
                </span>
                <input
                  type="file"
                  accept={ACCEPT}
                  onChange={(e) => void handleFileUpload(e)}
                  disabled={uploading}
                  className="sr-only"
                />
              </label>

              <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
                <span className="text-[#6E685F]">No file handy?</span>
                <button
                  type="button"
                  onClick={() => void loadSample("photosynthesis")}
                  disabled={loadingSample}
                  className="rounded-lg border border-[#14532D] bg-[#14532D]/5 px-4 py-2 font-medium text-[#14532D] transition hover:bg-[#14532D] hover:text-white disabled:opacity-50"
                >
                  {loadingSample ? "Adding sample…" : "Try sample biology notes"}
                </button>
              </div>
            </section>

            <SetupGuide
              status={setup.status}
              checking={setup.checking}
              onRefresh={() => void setup.refresh()}
              compact
            />
          </div>
        </main>
      ) : (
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
      )}
    </div>
  );
}
