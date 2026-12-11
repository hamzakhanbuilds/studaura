import type { DeviceProfile } from "@/core/deviceTier";

/** One everyday sentence about what this phone can do, instead of "Tier 2 · FTS5". */
export function describeDevice(profile: DeviceProfile | null): string {
  if (!profile) return "Checking what your phone can do…";
  if (profile.recommendedTier === 3) {
    return "Your phone is powerful enough to write answers by itself, with no internet.";
  }
  if (profile.recommendedTier === 2) {
    return "Search works offline. For written answers, you can add a free AI key (optional).";
  }
  return "Offline mode: StudAura finds the exact passage in your notes and quotes it.";
}

/** Friendly reason for a refused answer from the on-phone citation check. */
export function explainRefusal(reason: string | null | undefined): string {
  const lower = (reason ?? "").toLowerCase();
  if (!lower || lower.includes("no chunks") || lower.includes("no matching")) {
    return "None of your notes mention this yet. Try words from your notes, or scan the page that covers it.";
  }
  if (lower.includes("score")) {
    return "Your notes only touch on this loosely, so StudAura won't guess. Ask about one specific idea.";
  }
  if (lower.includes("insufficient")) {
    return "The AI read your notes and found nothing that answers this.";
  }
  return "The answer said things your notes don't back up, so StudAura held it back. Try a narrower question.";
}
