import type { DocumentChunk, SourceRecord } from "@/ingestion/models";

/** Same text as backend/app/samples/sample-photosynthesis-notes.md, one paragraph per chunk. */
const PAGES: string[][] = [
  [
    "Photosynthesis is the process plants, algae and some bacteria use to make their own food. They take in light energy from the Sun and store it as chemical energy in a sugar called glucose.",
    "The overall equation is: carbon dioxide plus water, with light energy, makes glucose and oxygen.",
  ],
  [
    "Photosynthesis happens inside chloroplasts, small structures found mostly in the cells of leaves. Chloroplasts contain a green pigment called chlorophyll, which absorbs red and blue light and reflects green light. That is why most leaves look green.",
    "Leaves have tiny pores called stomata on their surface. Carbon dioxide enters the leaf through the stomata, and oxygen leaves through them. Water reaches the leaf from the roots through tubes called xylem.",
  ],
  [
    "The light-dependent reactions happen in the thylakoid membranes of the chloroplast. Chlorophyll absorbs light, water molecules are split, and oxygen is released as a by-product. The energy captured is stored in two carrier molecules, ATP and NADPH.",
    "The Calvin cycle, also called the light-independent reactions, happens in the stroma, the fluid around the thylakoids. It uses the ATP and NADPH from the first stage to turn carbon dioxide into glucose.",
  ],
  [
    "Three main factors limit the rate of photosynthesis: light intensity, carbon dioxide concentration and temperature. Increasing any one of them speeds up photosynthesis until another factor becomes the limit.",
    "Temperature matters because photosynthesis depends on enzymes. Above roughly 40 °C many plant enzymes begin to lose their shape, and the rate falls quickly.",
  ],
  [
    "Photosynthesis produces almost all of the oxygen in the air we breathe. It is also the starting point of nearly every food chain, because animals eat plants or eat other animals that eat plants.",
    "Photosynthesis removes carbon dioxide from the atmosphere, which is why forests and ocean algae are important in slowing climate change.",
  ],
];

export const SAMPLE_SOURCE_ID = "sample-photosynthesis";
export const SAMPLE_FILE_NAME = "Sample: Photosynthesis notes";

export const SAMPLE_QUESTIONS = [
  "What is chlorophyll?",
  "Where does photosynthesis happen?",
  "Why does temperature matter?",
  "What are stomata?",
];

export function buildSampleNotes(now = new Date().toISOString()): {
  source: SourceRecord;
  chunks: DocumentChunk[];
} {
  const chunks: DocumentChunk[] = PAGES.flatMap((paragraphs, pageIdx) =>
    paragraphs.map((text, paraIdx) => ({
      chunk_id: `${SAMPLE_SOURCE_ID}-p${pageIdx + 1}-${paraIdx}`,
      source_id: SAMPLE_SOURCE_ID,
      file_name: SAMPLE_FILE_NAME,
      file_type: "md",
      page_number: pageIdx + 1,
      paragraph_index: paraIdx,
      bbox: null,
      text,
      ocr_confidence: null,
      created_at: now,
    })),
  );
  return {
    source: {
      source_id: SAMPLE_SOURCE_ID,
      file_name: SAMPLE_FILE_NAME,
      file_type: "md",
      chunk_count: chunks.length,
      created_at: now,
    },
    chunks,
  };
}
