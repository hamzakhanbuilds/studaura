import type { SourceRecord } from "./models";
import { chunksFromPages, chunksFromText, kindOfFile, tooBigMessage } from "./importFiles";
import { DeviceOcrAdapter } from "./ocr";
import { openLibrary } from "@/storage/library";

export interface AddResult {
  source: SourceRecord | null;
  passages: number;
  message: string;
}

function newId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

async function save(fileName: string, fileType: string, chunks: ReturnType<typeof chunksFromText>, sourceId: string) {
  const source: SourceRecord = {
    source_id: sourceId,
    file_name: fileName,
    file_type: fileType,
    chunk_count: chunks.length,
    created_at: new Date().toISOString(),
  };
  if (chunks.length > 0) {
    const { store } = await openLibrary();
    await store.indexSourceAndChunks(source, chunks);
  }
  return source;
}

/** Read every photo in order; photo 1 is page 1, photo 2 is page 2, and so on. */
export async function addScannedPages(imageUris: string[], title: string): Promise<AddResult> {
  const ocr = new DeviceOcrAdapter();
  const pages: string[][] = [];
  for (const uri of imageUris) pages.push(await ocr.recognize(uri));
  const sourceId = newId("scan");
  const name = title.trim() || defaultTitle("Scan");
  const chunks = chunksFromPages(pages, { sourceId, fileName: name, fileType: "ocr" });
  const source = await save(name, "ocr", chunks, sourceId);
  const empty = pages.filter((p) => p.join("").trim().length === 0).length;
  if (chunks.length === 0) {
    return { source: null, passages: 0, message: "No text could be read. Try a sharper photo in good light, held flat." };
  }
  return {
    source,
    passages: chunks.length,
    message:
      `Added "${name}": ${pages.length} page${pages.length === 1 ? "" : "s"}, ${chunks.length} passages.` +
      (empty ? ` ${empty} page${empty === 1 ? " was" : "s were"} blank or too blurry to read.` : ""),
  };
}

/** Import a file picked from Files, iCloud Drive or another app. */
export async function addFile(file: {
  uri: string;
  name: string;
  mimeType?: string | null;
  size?: number | null;
}): Promise<AddResult> {
  const tooBig = tooBigMessage(file.name, file.size);
  if (tooBig) return { source: null, passages: 0, message: tooBig };
  const kind = kindOfFile(file.name, file.mimeType);
  const title = file.name.replace(/\.[a-z0-9]+$/i, "");
  if (kind === "image") return addScannedPages([file.uri], title);
  if (kind === "text") {
    const text = await readText(file.uri);
    const sourceId = newId("file");
    const chunks = chunksFromText(text, { sourceId, fileName: title, fileType: "txt" });
    if (chunks.length === 0) return { source: null, passages: 0, message: `"${file.name}" has no text in it.` };
    const source = await save(title, "txt", chunks, sourceId);
    const pages = Math.max(...chunks.map((c) => c.page_number));
    return { source, passages: chunks.length, message: `Added "${title}": ${pages} page${pages === 1 ? "" : "s"}, ${chunks.length} passages.` };
  }
  if (kind === "pdf") {
    return {
      source: null,
      passages: 0,
      message: "PDFs aren't supported yet. For now, take screenshots or photos of the pages and import those.",
    };
  }
  return { source: null, passages: 0, message: `StudAura can't read "${file.name}". Use a photo, a .txt or a .md file.` };
}

async function readText(uri: string): Promise<string> {
  if (uri.startsWith("data:") || uri.startsWith("blob:") || uri.startsWith("http")) {
    const res = await fetch(uri);
    return res.text();
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fs = require("expo-file-system") as typeof import("expo-file-system");
  return fs.readAsStringAsync(uri);
}

export function defaultTitle(prefix: string) {
  const d = new Date();
  return `${prefix} ${d.toLocaleDateString(undefined, { day: "numeric", month: "short" })}, ${d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
}
