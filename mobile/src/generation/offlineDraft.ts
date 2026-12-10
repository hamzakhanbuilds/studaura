import type { RetrievedChunk } from "@/ingestion/models";
import { splitSentences } from "@/verification/verifier";

/**
 * Tier 1 (no model, no network): quote the best-matching chunk verbatim with a
 * [c1] marker on every sentence, so the on-phone citation gate can verify it.
 */
export function buildOfflineDraft(retrieved: RetrievedChunk[]): string {
  const top = retrieved[0];
  if (!top) return "";
  return splitSentences(top.text.replace(/\s+/g, " "))
    .map((sentence) => `${sentence} [c1]`)
    .join(" ");
}
