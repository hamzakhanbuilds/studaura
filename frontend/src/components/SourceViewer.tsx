"use client";

import { useEffect, useRef, useState } from "react";
import type { ActiveHighlight, ChunkSummary, SourceSummary } from "@/lib/types";

interface SourceViewerProps {
  source: SourceSummary | null;
  chunks: ChunkSummary[];
  currentPage: number;
  onPageChange: (page: number) => void;
  highlight: ActiveHighlight | null;
}

export function SourceViewer({
  source,
  chunks,
  currentPage,
  onPageChange,
  highlight,
}: SourceViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [numPages, setNumPages] = useState<number>(1);
  const [scale, setScale] = useState<number>(1.15);
  const [viewMode, setViewMode] = useState<"pdf" | "chunks">("pdf");
  const [pdfError, setPdfError] = useState<string | null>(null);

  const isPdf = source?.file_type === "pdf";
  const pageChunks = chunks.filter((c) => c.page_number === currentPage);
  const maxChunkPage = chunks.reduce(
    (max, c) => (c.page_number > max ? c.page_number : max),
    1,
  );
  const totalPages = isPdf ? numPages : maxChunkPage;

  const hasLowOcr = pageChunks.some(
    (c) => c.ocr_confidence !== null && c.ocr_confidence < 0.75,
  );

  useEffect(() => {
    if (!source || !isPdf || viewMode !== "pdf") {
      return;
    }

    let cancelled = false;

    async function renderPdfPage() {
      if (!source || !canvasRef.current) return;
      setPdfError(null);

      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

        const loadingTask = pdfjs.getDocument({
          url: `/api/sources/${source.source_id}/file`,
        });
        const pdfDoc = await loadingTask.promise;
        if (cancelled) return;

        setNumPages(pdfDoc.numPages);
        const safePage = Math.max(1, Math.min(currentPage, pdfDoc.numPages));
        const page = await pdfDoc.getPage(safePage);
        if (cancelled) return;

        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas) return;

        const context = canvas.getContext("2d");
        if (!context) return;

        canvas.width = viewport.width;
        canvas.height = viewport.height;

        await page.render({
          canvasContext: context,
          viewport,
          canvas,
        }).promise;
      } catch (err) {
        if (!cancelled) {
          setPdfError(
            err instanceof Error ? err.message : "Failed to render PDF page",
          );
        }
      }
    }

    void renderPdfPage();
    return () => {
      cancelled = true;
    };
  }, [source, isPdf, viewMode, currentPage, scale]);

  if (!source) {
    return (
      <div className="flex h-full flex-col items-center justify-center rounded-lg border border-dashed border-[#D6D0C4] bg-[#F2EFE9]/60 p-10 text-center">
        <p className="font-editorial text-xl text-[#18181B]">
          No source document open
        </p>
        <p className="mt-2 max-w-xs text-xs leading-relaxed text-[#6E685F]">
          Upload a textbook PDF, lecture slide deck (.pptx), or scanned note
          using the button above to inspect pages and verify citations.
        </p>
      </div>
    );
  }

  const showBboxOverlay =
    isPdf &&
    viewMode === "pdf" &&
    highlight &&
    highlight.source_id === source.source_id &&
    highlight.page_number === currentPage &&
    highlight.bbox !== null;

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-lg border border-[#E5E0D5] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E0D5] bg-[#FAF8F5] px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-xs font-semibold text-[#18181B]">
            {source.file_name}
          </span>
          {hasLowOcr && (
            <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono-code text-[10px] font-medium text-amber-800">
              Low OCR
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isPdf && (
            <div className="flex rounded-md border border-[#E5E0D5] bg-white p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setViewMode("pdf")}
                className={`rounded px-2 py-0.5 font-medium transition ${
                  viewMode === "pdf"
                    ? "bg-[#18181B] text-white"
                    : "text-[#6E685F] hover:text-[#18181B]"
                }`}
              >
                PDF
              </button>
              <button
                type="button"
                onClick={() => setViewMode("chunks")}
                className={`rounded px-2 py-0.5 font-medium transition ${
                  viewMode === "chunks"
                    ? "bg-[#18181B] text-white"
                    : "text-[#6E685F] hover:text-[#18181B]"
                }`}
              >
                Text
              </button>
            </div>
          )}

          <div className="flex items-center gap-1 text-xs text-[#57534E]">
            <button
              type="button"
              aria-label="Previous page"
              disabled={currentPage <= 1}
              onClick={() => onPageChange(Math.max(1, currentPage - 1))}
              className="rounded border border-[#E5E0D5] bg-white px-2 py-0.5 hover:bg-[#FAF8F5] disabled:opacity-40"
            >
              ‹
            </button>
            <span className="px-1.5 font-mono-code text-[11px]">
              {currentPage} / {totalPages}
            </span>
            <button
              type="button"
              aria-label="Next page"
              disabled={currentPage >= totalPages}
              onClick={() =>
                onPageChange(Math.min(totalPages, currentPage + 1))
              }
              className="rounded border border-[#E5E0D5] bg-white px-2 py-0.5 hover:bg-[#FAF8F5] disabled:opacity-40"
            >
              ›
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-auto bg-[#F2EFE9] p-5">
        {isPdf && viewMode === "pdf" && !pdfError ? (
          <div className="flex flex-col items-center gap-3">
            <div className="flex items-center gap-2 rounded-md border border-[#E5E0D5] bg-white px-2 py-0.5 font-mono-code text-[11px] text-[#57534E]">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setScale((s) => Math.max(0.7, s - 0.15))}
                className="px-1.5 hover:text-[#18181B]"
              >
                −
              </button>
              <span>{Math.round(scale * 100)}%</span>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setScale((s) => Math.min(2.2, s + 0.15))}
                className="px-1.5 hover:text-[#18181B]"
              >
                +
              </button>
            </div>

            <div className="relative inline-block overflow-hidden rounded border border-[#D6D0C4] bg-white shadow-sm">
              <canvas ref={canvasRef} />
              {showBboxOverlay && highlight.bbox && (
                <div
                  aria-label="Cited span highlight"
                  className="pointer-events-none absolute rounded-sm border-2 border-amber-600 bg-amber-300/35"
                  style={{
                    left: `${highlight.bbox[0] * scale}px`,
                    top: `${highlight.bbox[1] * scale}px`,
                    width: `${Math.max(16, (highlight.bbox[2] - highlight.bbox[0]) * scale)}px`,
                    height: `${Math.max(16, (highlight.bbox[3] - highlight.bbox[1]) * scale)}px`,
                  }}
                />
              )}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-2xl space-y-2.5">
            {pdfError && (
              <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                PDF canvas unavailable ({pdfError}); showing extracted spans.
              </p>
            )}
            {pageChunks.length === 0 ? (
              <p className="text-sm text-[#6E685F]">
                No extracted spans on page {currentPage}.
              </p>
            ) : (
              pageChunks.map((chunk) => {
                const isHighlighted =
                  highlight !== null &&
                  highlight.source_id === chunk.source_id &&
                  highlight.page_number === chunk.page_number &&
                  highlight.paragraph_index === chunk.paragraph_index;

                return (
                  <div
                    key={chunk.chunk_id}
                    className={`rounded-md border p-3.5 text-sm leading-relaxed transition ${
                      isHighlighted
                        ? "border-amber-600 bg-amber-50/90 text-[#18181B] shadow-sm"
                        : "border-[#E5E0D5] bg-white text-[#27272A]"
                    }`}
                  >
                    <div className="mb-1.5 flex items-center justify-between font-mono-code text-[11px] text-[#78716C]">
                      <span>
                        p.{chunk.page_number} · ¶{chunk.paragraph_index}
                      </span>
                      {chunk.ocr_confidence !== null && (
                        <span
                          className={
                            chunk.ocr_confidence < 0.75
                              ? "text-amber-700"
                              : "text-emerald-800"
                          }
                        >
                          OCR {(chunk.ocr_confidence * 100).toFixed(0)}%
                        </span>
                      )}
                    </div>
                    <p>{chunk.text}</p>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {highlight && highlight.source_id === source.source_id && (
        <div className="border-t border-[#E5E0D5] bg-[#FAF8F5] px-4 py-2 text-xs text-[#57534E]">
          <span className="font-mono-code font-semibold text-amber-800">
            p.{highlight.page_number} · ¶{highlight.paragraph_index}
          </span>{" "}
          <span className="truncate">
            — &ldquo;{highlight.verbatim_quote.slice(0, 110)}
            {highlight.verbatim_quote.length > 110 ? "…" : ""}&rdquo;
          </span>
        </div>
      )}
    </div>
  );
}
