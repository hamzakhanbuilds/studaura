import { Platform } from "react-native";

export interface MobileAnkiCard {
  question: string;
  answer: string;
  fileName: string;
  pageNumber: number;
  paragraphIndex?: number | null;
}

/** Anki shows cards as HTML, so text from notes must be escaped to stay text. */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const oneLine = (text: string) => text.replace(/[\t\r\n]+/g, " ").trim();

/**
 * Format verified study cards as an Anki-importable TSV deck with provenance on every back.
 */
export function buildAnkiDeckTsv(
  cards: MobileAnkiCard[],
  deckName = "StudAura Mobile Deck",
): string {
  const header = [
    "#separator:tab",
    "#html:true",
    `#deck:${oneLine(deckName)}`,
    "#columns:Front\tBack\tTags",
  ];
  const rows = cards.map((c) => {
    const cleanQ = escapeHtml(oneLine(c.question));
    const cleanA = escapeHtml(oneLine(c.answer));
    const para =
      c.paragraphIndex !== undefined && c.paragraphIndex !== null
        ? `, Para ${c.paragraphIndex}`
        : "";
    const back = `${cleanA}<br><small>Source: ${escapeHtml(oneLine(c.fileName))} — Page ${c.pageNumber}${para}</small>`;
    return `${cleanQ}\t${back}\tstudaura`;
  });
  return [...header, ...rows].join("\n");
}

/**
 * Export verified cards to a local file and open the OS Share Sheet / AnkiDroid intent.
 */
export async function exportAnkiCards(
  cards: MobileAnkiCard[],
  deckName = "StudAura Mobile Deck",
): Promise<{ fileUri: string; cardCount: number }> {
  if (cards.length === 0) {
    throw new Error("At least one verified card is required for Anki export.");
  }

  const tsv = buildAnkiDeckTsv(cards, deckName);

  if (Platform.OS === "web") {
    const blob = new Blob([tsv], { type: "text/tab-separated-values" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "studaura-anki-deck.txt";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    return { fileUri: "studaura-anki-deck.txt", cardCount: cards.length };
  }

  const FileSystem = await import("expo-file-system");
  const Sharing = await import("expo-sharing");
  const baseDir = FileSystem.cacheDirectory ?? FileSystem.documentDirectory ?? "";
  const fileUri = `${baseDir}studaura-anki-deck.txt`;

  await FileSystem.writeAsStringAsync(fileUri, tsv, {
    encoding: FileSystem.EncodingType.UTF8,
  });

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(fileUri, {
      mimeType: "text/tab-separated-values",
      dialogTitle: "Export to AnkiDroid / AnkiMobile",
      UTI: "public.tab-separated-values-text",
    });
  }

  return { fileUri, cardCount: cards.length };
}
