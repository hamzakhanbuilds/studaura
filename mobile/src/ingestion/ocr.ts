import { Platform } from "react-native";
import type { DocumentChunk } from "./models";

export interface OcrLine {
  text: string;
  confidence?: number;
  bbox?: [number, number, number, number] | null;
}

export interface NativeOcrAdapter {
  readonly engineName: string;
  recognize(imageUri: string): Promise<OcrLine[]>;
}

/**
 * Android ML Kit Text Recognition adapter (dynamic import so Web/Expo Go never crash).
 */
export class MlKitOcrAdapter implements NativeOcrAdapter {
  readonly engineName = "google-ml-kit";

  async recognize(imageUri: string): Promise<OcrLine[]> {
    type MlKitModule = {
      default?: { recognize: (uri: string) => Promise<{ blocks?: Array<{ text: string; frame?: { left: number; top: number; width: number; height: number } }> }> };
    };
    // Optional native module: a require() inside try/catch is treated by Metro as an
    // optional dependency, so builds without ML Kit (web, Expo Go, iOS) still bundle.
    let mlkit: MlKitModule | null = null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      mlkit = require("@react-native-ml-kit/text-recognition") as MlKitModule;
    } catch {
      mlkit = null;
    }
    const recognizer = mlkit?.default;
    if (!recognizer) {
      throw new Error("ML Kit Text Recognition native module is not linked.");
    }
    const res = await recognizer.recognize(imageUri);
    return (res.blocks ?? [])
      .filter((b) => b.text.trim().length > 0)
      .map((b) => ({
        text: b.text.trim(),
        confidence: 0.9,
        bbox: b.frame
          ? [
              b.frame.left,
              b.frame.top,
              b.frame.left + b.frame.width,
              b.frame.top + b.frame.height,
            ]
          : null,
      }));
  }
}

/**
 * Apple Vision Text Recognition adapter for iOS.
 */
export class AppleVisionOcrAdapter implements NativeOcrAdapter {
  readonly engineName = "apple-vision";

  async recognize(imageUri: string): Promise<OcrLine[]> {
    type TextExtractorModule = {
      extractTextFromImage?: (uri: string) => Promise<string[]>;
    };
    let extractor: TextExtractorModule | null = null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      extractor = require("expo-text-extractor") as TextExtractorModule;
    } catch {
      extractor = null;
    }
    if (!extractor?.extractTextFromImage) {
      throw new Error("Apple Vision text extractor native module is not linked.");
    }
    const lines = await extractor.extractTextFromImage(imageUri);
    return lines
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .map((line) => ({ text: line, confidence: 0.92, bbox: null }));
  }
}

/**
 * Run platform-appropriate native OCR and normalize lines into DocumentChunks.
 */
export async function extractChunksFromImage(
  imageUri: string,
  options: {
    sourceId: string;
    fileName: string;
    pageNumber?: number;
    adapter?: NativeOcrAdapter;
  },
): Promise<DocumentChunk[]> {
  const adapter =
    options.adapter ??
    (Platform.OS === "android"
      ? new MlKitOcrAdapter()
      : Platform.OS === "ios"
        ? new AppleVisionOcrAdapter()
        : null);

  if (!adapter) {
    throw new Error(
      "Native camera OCR requires Android (ML Kit) or iOS (Apple Vision).",
    );
  }

  const lines = await adapter.recognize(imageUri);
  const now = new Date().toISOString();
  const pageNumber = options.pageNumber ?? 1;

  return lines
    .filter((line) => line.text.trim().length > 0)
    .map((line, idx) => ({
      chunk_id: `${options.sourceId}-p${pageNumber}-${idx}`,
      source_id: options.sourceId,
      file_name: options.fileName,
      file_type: "ocr",
      page_number: pageNumber,
      paragraph_index: idx,
      bbox: line.bbox ?? null,
      text: line.text.trim(),
      ocr_confidence: line.confidence ?? null,
      created_at: now,
    }));
}
