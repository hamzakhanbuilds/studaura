import { describe, expect, it } from "vitest";
import { selectDeviceTier, TIER_3_MIN_RAM_BYTES } from "../src/core/deviceTier";

const GB = 1024 * 1024 * 1024;

describe("selectDeviceTier", () => {
  it("caps 2 GB budget devices at Tier 2 when online and blocks Tier 3 local LLM", () => {
    const profile = selectDeviceTier({
      totalMemoryBytes: 2 * GB,
      isOnline: true,
      hasLocalModel: true,
    });

    expect(profile.supportsLocalLLM).toBe(false);
    expect(profile.maxAllowedTier).toBe(2);
    expect(profile.recommendedTier).toBe(2);
  });

  it("selects Tier 1 when a 4 GB device is offline", () => {
    const profile = selectDeviceTier({
      totalMemoryBytes: 4 * GB,
      isOnline: false,
      hasLocalModel: false,
    });

    expect(profile.supportsLocalLLM).toBe(false);
    expect(profile.recommendedTier).toBe(1);
    expect(profile.tierLabel).toContain("Tier 1");
  });

  it("unlocks Tier 3 when RAM >= 6 GB and local GGUF model is present", () => {
    const profile = selectDeviceTier({
      totalMemoryBytes: TIER_3_MIN_RAM_BYTES,
      isOnline: false,
      hasLocalModel: true,
    });

    expect(profile.supportsLocalLLM).toBe(true);
    expect(profile.maxAllowedTier).toBe(3);
    expect(profile.recommendedTier).toBe(3);
  });

  it("defaults safely to Tier 2 when device RAM is null/unknown and online", () => {
    const profile = selectDeviceTier({
      totalMemoryBytes: null,
      isOnline: true,
    });

    expect(profile.supportsLocalLLM).toBe(false);
    expect(profile.maxAllowedTier).toBe(2);
    expect(profile.recommendedTier).toBe(2);
  });
});
