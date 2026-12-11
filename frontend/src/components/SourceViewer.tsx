"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import type { ActiveHighlight, ChunkSummary, SourceSummary } from "@/lib/types";

const IMAGE_TYPES = new Set([
  "png",
  "jpg",
  "jpeg",
  "webp",
  "bmp",
  "tif",
  "tiff",
]);
// Browsers can't display TIFF in <img>, so those stay in text view.
const BROWSER_IMAGE_TYPES = new Set(["png", "jpg", "jpeg", "webp", "bmp"]);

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
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState<number>(1);
  const [scale, setScale] = useState<number>(1.15);
  const [viewMode, setViewMode] = useState<"visual" | "chunks">("visual");
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [imageSize, setImageSize] = useState<{ w: number; h: number } | null>(
    null,
  );
  const [imageError, setImageError] = useState(false);

  const sourceId = source?.source_id ?? null;
  const isPdf = source?.file_type === "pdf";
  const isImage = source ? IMAGE_TYPES.has(source.file_type) : false;
  const canShowImage =
    source !== null && BROWSER_IMAGE_TYPES.has(source.file_type) && !imageError;
  const hasVisualView = isPdf || canShowImage;
  const pageChunks = chunks.filter((c) => c.page_number === currentPage);
  const maxChunkPage = chunks.reduce(
    (max, c) => (c.page_number > max ? c.page_number : max),
    1,
  );
  const totalPages = isPdf ? numPages : maxChunkPage;

  const hasLowOcr = pageChunks.some(
    (c) => c.ocr_confidence !== null && c.ocr_confidence < 0.75,
  );

  // Load each PDF once per source (not on every page turn) and free it afterwards.
  useEffect(() => {
    setPdfDoc(null);
    setPdfError(null);
    setImageSize(null);
    setImageError(false);
    if (!sourceId || !isPdf) return;

    let cancelled = false;
    let loaded: PDFDocumentProxy | null = null;
    let destroyLoadingTask: (() => Promise<void>) | null = null;

    async function loadPdf() {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        const loadingTask = pdfjs.getDocument({
          url: `/api/sources/${encodeURIComponent(sourceId ?? "")}/file`,
        });
        destroyLoadingTask = () => loadingTask.destroy();
        const doc = await loadingTask.promise;
        if (cancelled) {
          void doc.loadingTask.destroy();
          return;
        }
        loaded = doc;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
      } catch (err) {
        if (!cancelled) {
          setPdfError(
            err instanceof Error ? err.message : "Failed to load PDF",
          );
        }
      }
    }

    void loadPdf();
    return () => {
      cancelled = true;
      if (loaded) {
        void loaded.loadingTask.destroy();
      } else if (destroyLoadingTask) {
        void destroyLoadingTask();
      }
    };
  }, [sourceId, isPdf]);

  // Render the current page; cancel an in-flight render before starting another so
  // fast page flips or zooms never hit "same canvas during multiple render()" errors.
  useEffect(() => {
    if (!pdfDoc || viewMode !== "visual") return;

    let cancelled = false;
    let renderTask: RenderTask | null = null;

    async function renderPage() {
      if (!pdfDoc) return;
      try {
        const safePage = Math.max(1, Math.min(currentPage, pdfDoc.numPages));
        const page = await pdfDoc.getPage(safePage);
        const canvas = canvasRef.current;
        if (cancelled || !canvas) return;
        const context = canvas.getContext("2d");
        if (!context) return;

        const viewport = page.getViewport({ scale });
        // Render at device resolution so text stays sharp on HiDPI/retina screens.
        const outputScale = window.devicePixelRatio || 1;
        canvas.width = Math.floor(viewport.width * outputScale);
        canvas.height = Math.floor(viewport.height * outputScale);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        renderTask = page.render({
          canvasContext: context,
          canvas,
          viewport,
          transform:
            outputScale !== 1
              ? [outputScale, 0, 0, outputScale, 0, 0]
              : undefined,
        });
        await renderTask.promise;
      } catch (err) {
        const cancelledRender =
          err instanceof Error && err.name === "RenderingCancelledException";
        if (!cancelled && !cancelledRender) {
          setPdfError(
            err instanceof Error ? err.message : "Failed to render PDF page",
          );
        }
      }
    }

    void renderPage();
    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdfDoc, viewMode, currentPage, scale]);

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
    hasVisualView &&
    viewMode === "visual" &&
    highlight &&
    highlight.source_id === source.source_id &&
    highlight.page_number === currentPage &&
    highlight.bbox !== null;

  // Image bboxes are in source pixels; scale them to the on-screen size.
  const imageZoom =
    imageSize && imageSize.w > 0
      ? Math.min(1, 640 / imageSize.w) * (scale / 1.15)
      : scale / 1.15;
  const overlayScale = isPdf ? scale : imageZoom;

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
          {hasVisualView && (
            <div className="flex rounded-md border border-[#E5E0D5] bg-white p-0.5 text-[11px]">
              <button
                type="button"
                aria-pressed={viewMode === "visual"}
                onClick={() => setViewMode("visual")}
                className={`rounded px-2 py-0.5 font-medium transition ${
                  viewMode === "visual"
                    ? "bg-[#18181B] text-white"
                    : "text-[#6E685F] hover:text-[#18181B]"
                }`}
              >
                {isPdf ? "PDF" : "Image"}
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "chunks"}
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
        {hasVisualView && viewMode === "visual" && !(isPdf && pdfError) ? (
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
              {isPdf ? (
                <canvas ref={canvasRef} />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- local, auth-free file
                <img
                  src={`/api/sources/${encodeURIComponent(source.source_id)}/file`}
                  alt={`Uploaded scan ${source.file_name}`}
                  onLoad={(e) =>
                    setImageSize({
                      w: e.currentTarget.naturalWidth,
                      h: e.currentTarget.naturalHeight,
                    })
                  }
                  onError={() => setImageError(true)}
                  style={
                    imageSize
                      ? {
                          width: `${imageSize.w * imageZoom}px`,
                          height: `${imageSize.h * imageZoom}px`,
                        }
                      : { maxWidth: "640px" }
                  }
                  className="block"
                />
              )}
              {showBboxOverlay && highlight.bbox && (
                <div
                  aria-label="Cited span highlight"
                  className="pointer-events-none absolute rounded-sm border-2 border-amber-600 bg-amber-300/35"
                  style={{
                    left: `${highlight.bbox[0] * overlayScale}px`,
                    top: `${highlight.bbox[1] * overlayScale}px`,
                    width: `${Math.max(16, (highlight.bbox[2] - highlight.bbox[0]) * overlayScale)}px`,
                    height: `${Math.max(16, (highlight.bbox[3] - highlight.bbox[1]) * overlayScale)}px`,
                  }}
                />
              )}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-2xl space-y-2.5">
            {isPdf && pdfError && (
              <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                PDF canvas unavailable ({pdfError}); showing extracted spans.
              </p>
            )}
            {isImage && !canShowImage && viewMode === "visual" && (
              <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                This image can&apos;t be displayed in the browser; showing
                extracted spans.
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
