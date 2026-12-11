export type DeviceTier = 1 | 2 | 3;

export interface DeviceCapabilityInput {
  totalMemoryBytes?: number | null;
  isOnline?: boolean;
  hasLocalModel?: boolean;
  platform?: string;
}

export interface DeviceProfile {
  totalMemoryBytes: number | null;
  totalMemoryGB: number | null;
  recommendedTier: DeviceTier;
  maxAllowedTier: DeviceTier;
  supportsLocalLLM: boolean;
  tierLabel: string;
  reason: string;
}

// "6 GB" phones report less than 6 GiB (an iPhone 15 shows about 5.6), so the line sits at 5.5.
export const TIER_3_MIN_RAM_BYTES = 5.5 * 1024 * 1024 * 1024;

/**
 * Determine the safe StudAura execution tier based on device RAM and network.
 * Devices with < 6 GB RAM (or unknown RAM) are capped at Tier 2 to prevent OOM crashes.
 */
export function selectDeviceTier(input: DeviceCapabilityInput): DeviceProfile {
  const totalMemoryBytes =
    typeof input.totalMemoryBytes === "number" && input.totalMemoryBytes > 0
      ? input.totalMemoryBytes
      : null;
  const totalMemoryGB =
    totalMemoryBytes !== null
      ? Math.round((totalMemoryBytes / (1024 * 1024 * 1024)) * 10) / 10
      : null;

  const isOnline = input.isOnline ?? true;
  const hasLocalModel = input.hasLocalModel ?? false;
  const supportsLocalLLM =
    totalMemoryBytes !== null && totalMemoryBytes >= TIER_3_MIN_RAM_BYTES;

  const maxAllowedTier: DeviceTier = supportsLocalLLM ? 3 : 2;

  let recommendedTier: DeviceTier;
  let reason: string;

  if (supportsLocalLLM && hasLocalModel) {
    recommendedTier = 3;
    reason = `${totalMemoryGB} GB RAM detected — Tier 3 offline micro-LLM unlocked.`;
  } else if (supportsLocalLLM && !isOnline) {
    recommendedTier = 1;
    reason = `${totalMemoryGB} GB RAM detected, offline without local GGUF — using Tier 1 FTS5 + OCR.`;
  } else if (isOnline) {
    recommendedTier = 2;
    reason =
      totalMemoryGB !== null
        ? `${totalMemoryGB} GB RAM (< 6 GB) — using Tier 1 on-device FTS5 + Tier 2 low-bandwidth synthesis.`
        : "Device RAM unknown — safely defaulting to Tier 2 low-bandwidth synthesis.";
  } else {
    recommendedTier = 1;
    reason =
      "Offline mode — running Tier 1 (on-device OCR, SQLite FTS5 search, and Anki export).";
  }

  const tierLabel =
    recommendedTier === 3
      ? "Tier 3 · Offline Micro-LLM"
      : recommendedTier === 2
        ? "Tier 2 · Verified Free-Cloud"
        : "Tier 1 · 100% Offline Search";

  return {
    totalMemoryBytes,
    totalMemoryGB,
    recommendedTier,
    maxAllowedTier,
    supportsLocalLLM,
    tierLabel,
    reason,
  };
}

/**
 * Detect live device capabilities using expo-device (safe on iOS, Android, and Web).
 */
export async function detectDeviceTier(
  options: { isOnline?: boolean; hasLocalModel?: boolean } = {},
): Promise<DeviceProfile> {
  let totalMemoryBytes: number | null = null;
  let platform = "web";

  try {
    const Device = await import("expo-device");
    totalMemoryBytes = Device.totalMemory ?? null;
    platform = Device.osName ?? "unknown";
  } catch {
    totalMemoryBytes = null;
  }

  return selectDeviceTier({
    totalMemoryBytes,
    isOnline: options.isOnline,
    hasLocalModel: options.hasLocalModel,
    platform,
  });
}
