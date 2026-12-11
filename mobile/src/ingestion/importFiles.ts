import type { DocumentChunk } from "./models";
import { joinLines } from "./passages";

export type FileKind = "text" | "image" | "pdf" | "unsupported";

export function kindOfFile(name: string, mimeType: string | null | undefined): FileKind {
  const lower = name.toLowerCase();
  const mime = (mimeType ?? "").toLowerCase();
  if (mime.startsWith("text/") || /\.(txt|md|markdown|csv)$/.test(lower)) return "text";
  if (mime.startsWith("image/") || /\.(jpe?g|png|heic|heif|webp)$/.test(lower)) return "image";
  if (mime === "application/pdf" || lower.endsWith(".pdf")) return "pdf";
  return "unsupported";
}

interface SourceInfo {
  sourceId: string;
  fileName: string;
  fileType?: string;
}

// A printed page holds roughly this many characters; used when a file has no page breaks.
const CHARS_PER_PAGE = 2500;

function makeChunk(info: SourceInfo, page: number, index: number, text: string, now: string): DocumentChunk {
  return {
    chunk_id: `${info.sourceId}-p${page}-${index}`,
    source_id: info.sourceId,
    file_name: info.fileName,
    file_type: info.fileType ?? "txt",
    page_number: page,
    paragraph_index: index,
    bbox: null,
    text,
    ocr_confidence: null,
    created_at: now,
  };
}

/**
 * Split a text file into passages. Form feeds mark pages; without them, pages are counted
 * by length so a citation still points near the right place.
 */
export function chunksFromText(text: string, info: SourceInfo): DocumentChunk[] {
  const now = new Date().toISOString();
  const pages = text.replace(/\r\n?/g, "\n").split("\f");
  const out: DocumentChunk[] = [];
  let page = 0;
  for (const pageText of pages) {
    const paragraphs = pageText
      .split(/\n\s*\n/)
      .map((p) => p.replace(/\s+/g, " ").trim())
      .filter(Boolean);
    if (paragraphs.length === 0) continue;
    page += 1;
    let used = 0;
    let index = 0;
    for (const passage of joinLines(paragraphs, 200, 700)) {
      if (used > 0 && used + passage.length > CHARS_PER_PAGE && pages.length === 1) {
        page += 1;
        used = 0;
        index = 0;
      }
      out.push(makeChunk(info, page, index, passage, now));
      used += passage.length;
      index += 1;
    }
  }
  return out;
}

/** One photo or scan per page: each page's recognised lines become that page's passages. */
export function chunksFromPages(pages: string[][], info: SourceInfo): DocumentChunk[] {
  const now = new Date().toISOString();
  return pages.flatMap((lines, i) =>
    joinLines(lines).map((passage, index) => makeChunk(info, i + 1, index, passage, now)),
  );
}
