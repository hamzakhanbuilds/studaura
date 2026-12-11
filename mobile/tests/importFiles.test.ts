import { describe, expect, it } from "vitest";
import { chunksFromPages, chunksFromText, kindOfFile } from "../src/ingestion/importFiles";

describe("importing notes from files", () => {
  it("splits a text file into passages with page numbers and full provenance", () => {
    const text = [
      "Cells are the basic unit of life. Every living thing is made of one or more cells.",
      "",
      "The nucleus holds the cell's DNA. It controls growth and reproduction.",
      "\f",
      "Mitochondria release energy from food through respiration.",
    ].join("\n");
    const chunks = chunksFromText(text, { sourceId: "s1", fileName: "biology.txt" });
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    for (const c of chunks) {
      expect(c.source_id).toBe("s1");
      expect(c.file_name).toBe("biology.txt");
      expect(c.page_number).toBeGreaterThanOrEqual(1);
      expect(c.text.trim().length).toBeGreaterThan(0);
    }
    const mito = chunks.find((c) => /Mitochondria/.test(c.text));
    expect(mito?.page_number).toBe(2);
    expect(new Set(chunks.map((c) => c.chunk_id)).size).toBe(chunks.length);
  });

  it("numbers long files without page breaks by length", () => {
    const para = "Photosynthesis turns light into chemical energy stored in glucose. ".repeat(8);
    const text = Array.from({ length: 30 }, () => para).join("\n\n");
    const chunks = chunksFromText(text, { sourceId: "s2", fileName: "long.md" });
    expect(Math.max(...chunks.map((c) => c.page_number))).toBeGreaterThan(1);
  });

  it("keeps each scanned photo as its own page", () => {
    const chunks = chunksFromPages(
      [
        ["Page one line about atoms.", "Atoms have protons."],
        ["Page two line about molecules."],
      ],
      { sourceId: "s3", fileName: "Chemistry notes", fileType: "ocr" },
    );
    expect(chunks.map((c) => c.page_number)).toEqual([1, 2]);
    expect(chunks[1].text).toMatch(/molecules/);
  });

  it("knows which files it can read", () => {
    expect(kindOfFile("notes.txt", "text/plain")).toBe("text");
    expect(kindOfFile("ch1.md", null)).toBe("text");
    expect(kindOfFile("page.JPG", "image/jpeg")).toBe("image");
    expect(kindOfFile("book.pdf", "application/pdf")).toBe("pdf");
    expect(kindOfFile("song.mp3", "audio/mpeg")).toBe("unsupported");
  });
});
