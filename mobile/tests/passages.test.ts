import { describe, expect, it } from "vitest";
import { extractChunksFromImage } from "../src/ingestion/ocr";
import { joinLines } from "../src/ingestion/passages";

describe("joinLines", () => {
  it("joins wrapped lines into one passage", () => {
    expect(joinLines(["Chlorophyll is the green", "pigment in leaves."])).toEqual([
      "Chlorophyll is the green pigment in leaves.",
    ]);
  });
  it("starts a new passage at a sentence end once it is long enough", () => {
    expect(joinLines(["One is here.", "Two is here."], 10)).toEqual(["One is here.", "Two is here."]);
  });
  it("rejoins a word split by a hyphen", () => {
    expect(joinLines(["Plants use photo-", "synthesis."])).toEqual(["Plants use photosynthesis."]);
  });
  it("caps a passage that never ends a sentence, and drops blank lines", () => {
    const out = joinLines(["", ...Array(40).fill("word word word word")], 200, 300);
    expect(out.length).toBeGreaterThan(1);
    expect(Math.max(...out.map((p) => p.length))).toBeLessThan(320);
  });
});

describe("extractChunksFromImage", () => {
  it("turns recognised lines into numbered passages with their source", async () => {
    const chunks = await extractChunksFromImage("file:///x.jpg", {
      sourceId: "s",
      fileName: "scan.jpg",
      adapter: { engineName: "fake", recognize: async () => ["Cells divide by", "mitosis."] },
    });
    expect(chunks.map((c) => [c.chunk_id, c.paragraph_index, c.text])).toEqual([
      ["s-p1-0", 0, "Cells divide by mitosis."],
    ]);
  });
});
