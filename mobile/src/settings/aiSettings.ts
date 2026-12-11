import { TIER_3_MIN_RAM_BYTES } from "@/core/deviceTier";
import type { SynthesisProvider } from "@/generation/providers/base";
import { FreeCloudProvider, type FreeCloudBackend } from "@/generation/providers/freeCloudProvider";
import { LocalLlamaProvider } from "@/generation/providers/localLlamaProvider";

/** How answers are written. Every mode is checked against the notes before it is shown. */
export type AnswerMode = "offline" | "phone" | "cloud";

export interface AiSettings {
  mode: AnswerMode;
  backend: FreeCloudBackend;
  apiKey: string;
}

export const DEFAULT_SETTINGS: AiSettings = { mode: "offline", backend: "gemini", apiKey: "" };

export const BACKEND_LABELS: Record<FreeCloudBackend, { name: string; keyUrl: string }> = {
  gemini: { name: "Google Gemini", keyUrl: "https://aistudio.google.com/apikey" },
  groq: { name: "Groq", keyUrl: "https://console.groq.com/keys" },
  openrouter: { name: "OpenRouter", keyUrl: "https://openrouter.ai/keys" },
};

/** The writer for the chosen mode, or null to answer in the notes' own words. */
export function buildProvider(
  settings: AiSettings,
  device: { memoryBytes: number | null; modelReady: boolean; modelPath?: string | null },
): SynthesisProvider | null {
  if (settings.mode === "cloud") {
    if (!settings.apiKey.trim()) return null;
    return new FreeCloudProvider({ backend: settings.backend, apiKey: settings.apiKey });
  }
  if (settings.mode === "phone") {
    if (!device.modelReady || !device.modelPath) return null;
    if (device.memoryBytes === null || device.memoryBytes < TIER_3_MIN_RAM_BYTES) return null;
    return new LocalLlamaProvider({ modelPath: device.modelPath, deviceMemoryBytes: device.memoryBytes });
  }
  return null;
}

const KEY_SETTINGS = "studaura.ai.settings";
const KEY_SECRET = "studaura.ai.key";

type SecureStoreModule = typeof import("expo-secure-store");

function secureStore(): SecureStoreModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("expo-secure-store") as SecureStoreModule;
    return typeof mod.getItemAsync === "function" ? mod : null;
  } catch {
    return null;
  }
}

let memoryCopy: AiSettings = { ...DEFAULT_SETTINGS };

/** Load saved settings. The key lives in the phone's keychain; the web preview keeps it in memory. */
export async function loadSettings(): Promise<AiSettings> {
  const store = secureStore();
  if (!store) return { ...memoryCopy };
  try {
    const raw = await store.getItemAsync(KEY_SETTINGS);
    const key = (await store.getItemAsync(KEY_SECRET)) ?? "";
    const saved = raw ? (JSON.parse(raw) as Partial<AiSettings>) : {};
    return { ...DEFAULT_SETTINGS, ...saved, apiKey: key };
  } catch {
    return { ...memoryCopy };
  }
}

export async function saveSettings(settings: AiSettings): Promise<void> {
  memoryCopy = { ...settings };
  const store = secureStore();
  if (!store) return;
  try {
    await store.setItemAsync(KEY_SETTINGS, JSON.stringify({ mode: settings.mode, backend: settings.backend }));
    if (settings.apiKey.trim()) await store.setItemAsync(KEY_SECRET, settings.apiKey.trim());
    else await store.deleteItemAsync(KEY_SECRET);
  } catch {
    // Keychain unavailable (web preview): the in-memory copy above still works for this visit.
  }
}
