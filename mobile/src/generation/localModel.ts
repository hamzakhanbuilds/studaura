/**
 * The AI model that runs on the phone itself, downloaded once over Wi-Fi.
 * Qwen 2.5 1.5B Instruct (Apache 2.0), 4-bit, from Qwen's own Hugging Face page.
 */
export const PHONE_MODEL = {
  name: "Qwen 2.5 (1.5B)",
  fileName: "qwen2.5-1.5b-instruct-q4_k_m.gguf",
  url: "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf",
  sizeBytes: 1117320736,
} as const;

export function isModelComplete(info: { exists: boolean; size?: number }): boolean {
  return info.exists && info.size === PHONE_MODEL.sizeBytes;
}

/** Decimal units, the way phones show storage. */
export function formatBytes(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

type FileSystemModule = typeof import("expo-file-system");

function fs(): FileSystemModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("expo-file-system") as FileSystemModule;
    return mod.documentDirectory ? mod : null;
  } catch {
    return null;
  }
}

export function modelPath(): string | null {
  const f = fs();
  return f ? `${f.documentDirectory}models/${PHONE_MODEL.fileName}` : null;
}

export async function isModelDownloaded(): Promise<boolean> {
  const f = fs();
  const path = modelPath();
  if (!f || !path) return false;
  const info = await f.getInfoAsync(path);
  return isModelComplete({ exists: info.exists, size: info.exists ? info.size : undefined });
}

let active: ReturnType<FileSystemModule["createDownloadResumable"]> | null = null;

/** Download the model, reporting progress from 0 to 1. Resolves when the file is complete. */
export async function downloadModel(onProgress: (fraction: number) => void): Promise<void> {
  const f = fs();
  const path = modelPath();
  if (!f || !path) throw new Error("The on-phone AI needs the StudAura app on a phone.");
  await f.makeDirectoryAsync(`${f.documentDirectory}models`, { intermediates: true });
  active = f.createDownloadResumable(PHONE_MODEL.url, path, {}, (p) => {
    const total = p.totalBytesExpectedToWrite > 0 ? p.totalBytesExpectedToWrite : PHONE_MODEL.sizeBytes;
    onProgress(Math.min(1, p.totalBytesWritten / total));
  });
  try {
    await active.downloadAsync();
  } finally {
    active = null;
  }
  if (!(await isModelDownloaded())) {
    await f.deleteAsync(path, { idempotent: true });
    throw new Error("The download didn't finish. Check your Wi-Fi and try again.");
  }
}

export async function cancelDownload(): Promise<void> {
  await active?.cancelAsync();
  active = null;
}

export async function deleteModel(): Promise<void> {
  const f = fs();
  const path = modelPath();
  if (f && path) await f.deleteAsync(path, { idempotent: true });
}
