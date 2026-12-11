import { describe, expect, it } from "vitest";
import { buildProvider, DEFAULT_SETTINGS, type AiSettings } from "../src/settings/aiSettings";
import { formatBytes, isModelComplete, PHONE_MODEL } from "../src/generation/localModel";
import { FreeCloudProvider } from "../src/generation/providers/freeCloudProvider";
import { LocalLlamaProvider } from "../src/generation/providers/localLlamaProvider";

const GiB = 1024 ** 3;

describe("choosing how answers are written", () => {
  it("defaults to notes-only answers, which need nothing", () => {
    expect(DEFAULT_SETTINGS.mode).toBe("offline");
    expect(buildProvider(DEFAULT_SETTINGS, { memoryBytes: 8 * GiB, modelReady: true })).toBeNull();
  });

  it("uses the free key in cloud mode, and nothing when the key is blank", () => {
    const s: AiSettings = { ...DEFAULT_SETTINGS, mode: "cloud", backend: "groq", apiKey: "gsk_x" };
    expect(buildProvider(s, { memoryBytes: 4 * GiB, modelReady: false })).toBeInstanceOf(FreeCloudProvider);
    expect(buildProvider({ ...s, apiKey: "  " }, { memoryBytes: 4 * GiB, modelReady: false })).toBeNull();
  });

  it("uses the on-phone model only when it is downloaded and the phone has the memory", () => {
    const s: AiSettings = { ...DEFAULT_SETTINGS, mode: "phone" };
    expect(buildProvider(s, { memoryBytes: 5.6 * GiB, modelReady: true, modelPath: "/m.gguf" })).toBeInstanceOf(
      LocalLlamaProvider,
    );
    expect(buildProvider(s, { memoryBytes: 5.6 * GiB, modelReady: false })).toBeNull();
    expect(buildProvider(s, { memoryBytes: 3 * GiB, modelReady: true, modelPath: "/m.gguf" })).toBeNull();
  });
});

describe("the on-phone model file", () => {
  it("counts as ready only when the whole file is there", () => {
    expect(isModelComplete({ exists: true, size: PHONE_MODEL.sizeBytes })).toBe(true);
    expect(isModelComplete({ exists: true, size: PHONE_MODEL.sizeBytes - 1 })).toBe(false);
    expect(isModelComplete({ exists: false })).toBe(false);
  });

  it("shows sizes in plain units", () => {
    expect(formatBytes(PHONE_MODEL.sizeBytes)).toBe("1.1 GB");
    expect(formatBytes(512 * 1024 ** 2)).toBe("537 MB");
  });
});
