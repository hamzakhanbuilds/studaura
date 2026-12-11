import { createRequire } from "module";
import { describe, expect, it } from "vitest";
import { dueCards, saveFlashcard } from "../src/review/deck";
import { schedule } from "../src/review/schedule";
import { MemoryLibraryStore } from "../src/storage/memoryStore";
import { MobileSqliteStore } from "../src/storage/sqliteStore";

// CI runs an older Node than a developer might: skip the SQLite case where full-text search is missing.
let DatabaseSync: any = null;
try {
  const sqlite = createRequire(import.meta.url)("node:sqlite");
  new sqlite.DatabaseSync(":memory:").exec("CREATE VIRTUAL TABLE t USING fts5(x)");
  DatabaseSync = sqlite.DatabaseSync;
} catch {
  console.warn("node:sqlite with FTS5 is unavailable; SQLite card tests skipped.");
}
const NOW = new Date("2026-12-11T09:00:00Z");
const INPUT = { question: "What is chlorophyll?", answer: "A pigment.", fileName: "bio", pageNumber: 2, paragraphIndex: 0 };

async function sqliteStore() {
  const db = new DatabaseSync(":memory:");
  const store = new MobileSqliteStore();
  await store.init({
    execAsync: async (sql) => void db.exec(sql),
    runAsync: async (sql, params = []) => db.prepare(sql).run(...(params as never[])),
    getAllAsync: async <T>(sql: string, params: unknown[] = []) => db.prepare(sql).all(...(params as never[])) as T[],
  });
  return store;
}

type Opener = () => Promise<MemoryLibraryStore | MobileSqliteStore>;
const LIBRARIES: [string, Opener][] = [["memory", async () => new MemoryLibraryStore()]];
if (DatabaseSync) LIBRARIES.push(["sqlite", sqliteStore]);

describe.each(LIBRARIES)("flashcards in the %s library", (_name, open) => {
  it("saves a new card that is due at once", async () => {
    const store = await open();
    await saveFlashcard(store, INPUT, NOW);
    const cards = await store.listCards();
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ ...INPUT, memory: null, lastReview: null });
    expect(dueCards(cards, NOW)).toHaveLength(1);
  });
  it("leaves citation tags off the card", async () => {
    const store = await open();
    await saveFlashcard(store, { ...INPUT, answer: "A pigment. [c1] It is green. [c2]" }, NOW);
    expect((await store.listCards())[0].answer).toBe("A pigment. It is green.");
  });
  it("keeps the schedule when the same question is saved again", async () => {
    const store = await open();
    await saveFlashcard(store, INPUT, NOW);
    const [card] = await store.listCards();
    await store.saveCard({ ...card, ...schedule(card, 3, NOW) });
    await saveFlashcard(store, { ...INPUT, question: " what is CHLOROPHYLL? ", answer: "The green pigment." }, NOW);
    const cards = await store.listCards();
    expect(cards).toHaveLength(1);
    expect(cards[0].answer).toBe("The green pigment.");
    expect(cards[0].memory?.stability).toBeGreaterThan(0);
    expect(dueCards(cards, NOW)).toHaveLength(0);
  });
});
