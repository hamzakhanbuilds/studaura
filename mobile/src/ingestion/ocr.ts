import type { DocumentChunk } from "./models";
import { joinLines } from "./passages";

export interface NativeOcrAdapter {
  readonly engineName: string;
  recognize(imageUri: string): Promise<string[]>;
}

/**
 * On-device text recognition: Apple Vision on iPhone, Google ML Kit on Android, both
 * through expo-text-extractor. Needs a real app build; Expo Go and web do not have it.
 */
export class DeviceOcrAdapter implements NativeOcrAdapter {
  readonly engineName = "expo-text-extractor";

  async recognize(imageUri: string): Promise<string[]> {
    // Loaded on demand: the module throws on import where the native code is absent.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const extractor = require("expo-text-extractor") as typeof import("expo-text-extractor");
    return extractor.extractTextFromImage(imageUri);
  }
}

/** Read the text in a photo and normalise it into DocumentChunks. */
export async function extractChunksFromImage(
  imageUri: string,
  options: {
    sourceId: string;
    fileName: string;
    pageNumber?: number;
    adapter?: NativeOcrAdapter;
  },
): Promise<DocumentChunk[]> {
  const adapter = options.adapter ?? new DeviceOcrAdapter();
  const passages = joinLines(await adapter.recognize(imageUri));
  const now = new Date().toISOString();
  const pageNumber = options.pageNumber ?? 1;

  return passages.map((text, idx) => ({
    chunk_id: `${options.sourceId}-p${pageNumber}-${idx}`,
    source_id: options.sourceId,
    file_name: options.fileName,
    file_type: "ocr",
    page_number: pageNumber,
    paragraph_index: idx,
    bbox: null,
    text,
    ocr_confidence: null,
    created_at: now,
  }));
}
